-- Timeline ("Balkenplan") PDF rosters: row metadata, editable break position, and
-- per-location roster name aliases (nicknames and ignored labels).
--
-- Nothing here creates shifts. Shifts are still created only by confirm_pdf_import.

-- ---------------------------------------------------------------------------
-- pdf_import_rows: how a row was read (bar colour, bar position, printed hours, …)
-- ---------------------------------------------------------------------------
alter table public.pdf_import_rows
  add column metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 8192);

comment on column public.pdf_import_rows.metadata is
  'Extraction facts kept for the reviewer (importer, colour, bar geometry, printed hours, break '
  'source, extra labels, autoMatchedMembershipId). Written by the server only; colours carry no meaning.';

-- Managers may also correct the break position (not only its length).
grant update (break_start, break_end) on public.pdf_import_rows to authenticated;

-- A break must lie inside its shift. Runs after pdf_import_rows_validate (trigger order is
-- alphabetical) and recomputes only its own code, so stale results never stick.
create function private.validate_import_row_break()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_start integer;
  v_end integer;
  v_break integer;
begin
  -- Keep break_end consistent with the (possibly edited) start and length.
  if new.break_start is not null and new.break_minutes is not null then
    new.break_end := new.break_start + make_interval(mins => new.break_minutes);
  elsif new.break_start is null then
    new.break_end := null;
  end if;

  new.validation_errors := (
    select coalesce(jsonb_agg(e), '[]'::jsonb)
    from jsonb_array_elements(new.validation_errors) e
    where e ->> 'code' <> 'breakOutsideShift'
  );

  if new.break_start is not null and new.start_time is not null and new.end_time is not null
     and coalesce(new.break_minutes, 0) > 0 then
    v_start := extract(epoch from new.start_time)::integer / 60;
    v_end := extract(epoch from new.end_time)::integer / 60;
    if v_end <= v_start then
      v_end := v_end + 24 * 60; -- overnight
    end if;
    v_break := extract(epoch from new.break_start)::integer / 60;
    if v_break < v_start then
      v_break := v_break + 24 * 60;
    end if;
    if v_break < v_start or v_break + new.break_minutes > v_end then
      new.validation_errors := new.validation_errors
        || '[{"code": "breakOutsideShift", "severity": "error"}]';
    end if;
  end if;
  return new;
end;
$$;

create trigger pdf_import_rows_validate_break
  before insert or update on public.pdf_import_rows
  for each row execute function private.validate_import_row_break();

-- ---------------------------------------------------------------------------
-- roster_name_aliases: names printed in rosters → members, or labels to ignore
-- ---------------------------------------------------------------------------
create table public.roster_name_aliases (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  location_id uuid not null,
  alias text not null check (char_length(btrim(alias)) between 1 and 100),
  -- NULL with ignored = true: the label never names a working employee (e.g. a visiting boss).
  membership_id uuid,
  ignored boolean not null default false,
  source text not null default 'manual' check (source in ('manual', 'learned')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint roster_name_aliases_target check ((membership_id is null) = ignored),
  constraint roster_name_aliases_location_fkey foreign key (business_id, location_id)
    references public.locations (business_id, id) on delete cascade,
  constraint roster_name_aliases_membership_fkey foreign key (business_id, membership_id)
    references public.memberships (business_id, id) on delete cascade
);

comment on table public.roster_name_aliases is
  'Per-location names used in printed rosters: nicknames of members ("Sam" → Sampat Lama) or '
  'labels to ignore. Learned when a manager corrects a match during PDF import review.';

create unique index roster_name_aliases_unique
  on public.roster_name_aliases (location_id, lower(btrim(alias)));
create index roster_name_aliases_membership_idx on public.roster_name_aliases (membership_id);
create index roster_name_aliases_business_idx on public.roster_name_aliases (business_id);

alter table public.roster_name_aliases enable row level security;
revoke all on public.roster_name_aliases from anon, authenticated;
grant select, insert, delete on public.roster_name_aliases to authenticated;

create policy "roster_name_aliases: managers in scope can read"
  on public.roster_name_aliases for select to authenticated
  using (private.can_manage_location(business_id, location_id));
create policy "roster_name_aliases: managers in scope can add"
  on public.roster_name_aliases for insert to authenticated
  with check (
    private.can_manage_location(business_id, location_id)
    and source = 'manual'
    and created_by = (select auth.uid())
  );
create policy "roster_name_aliases: managers in scope can remove"
  on public.roster_name_aliases for delete to authenticated
  using (private.can_manage_location(business_id, location_id));

create trigger roster_name_aliases_audit after insert or update or delete on public.roster_name_aliases
  for each row execute function private.audit_row();

-- Learning: when a row is imported with an employee the manager chose (not the automatic
-- match), remember the printed name for that location. Never overwrites an existing alias.
create function private.learn_roster_alias()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_auto text := new.metadata ->> 'autoMatchedMembershipId';
begin
  if new.review_status = 'imported' and old.review_status is distinct from 'imported'
     and new.extracted_name is not null and btrim(new.extracted_name) <> ''
     and new.matched_membership_id is not null
     and (v_auto is null or v_auto::uuid is distinct from new.matched_membership_id) then
    insert into public.roster_name_aliases
      (business_id, location_id, alias, membership_id, ignored, source, created_by)
    values
      (new.business_id, new.location_id, btrim(new.extracted_name), new.matched_membership_id,
       false, 'learned', new.edited_by)
    on conflict (location_id, lower(btrim(alias))) do nothing;
  end if;
  return new;
end;
$$;

create trigger pdf_import_rows_learn_alias
  after update of review_status on public.pdf_import_rows
  for each row execute function private.learn_roster_alias();
