-- SaaS hardening for many businesses in one project:
--   1. One active business membership per user account (database-enforced).
--   2. Configurable retention for notifications and audit logs, purged daily by pg_cron.
--   3. Per-business usage reporting (rows and storage) for owners and operators.
--
-- Additive only. Requires that no user currently holds two active memberships; the unique
-- index below fails loudly otherwise (by design: duplicates must be resolved by a person).

-- ===========================================================================
-- 1. One active membership per user
-- ===========================================================================
create unique index memberships_one_active_per_user
  on public.memberships (user_id)
  where status = 'active';
comment on index public.memberships_one_active_per_user is
  'A user account belongs to at most one business at a time. Inactive memberships are kept for history.';

-- create_business: refuse when the caller already belongs to a business.
create or replace function public.create_business(
  p_name text,
  p_industry public.business_industry,
  p_street_address text,
  p_postal_code text,
  p_city text,
  p_country_code text default 'AT',
  p_timezone text default 'Europe/Vienna'
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_business_id uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if exists (select 1 from public.memberships m where m.user_id = v_uid and m.status = 'active') then
    raise exception 'this account already belongs to a business' using errcode = '23505';
  end if;

  insert into public.businesses (
    name, industry, street_address, postal_code, city, country_code, timezone, created_by
  )
  values (
    btrim(p_name), p_industry, nullif(btrim(p_street_address), ''), nullif(btrim(p_postal_code), ''),
    nullif(btrim(p_city), ''), upper(p_country_code), p_timezone, v_uid
  )
  returning id into v_business_id;

  insert into public.memberships (business_id, user_id, role, status)
  values (v_business_id, v_uid, 'owner', 'active');

  return v_business_id;
end;
$$;

-- accept_invitation: refuse when the caller is active in ANOTHER business.
create or replace function public.accept_invitation(p_token text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_invitation public.invitations%rowtype;
  v_membership public.memberships%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select lower(u.email) into v_email
  from auth.users u
  where u.id = v_uid and u.email_confirmed_at is not null;

  select * into v_invitation
  from public.invitations i
  where i.token_hash = private.hash_invitation_token(coalesce(p_token, ''))
  for update;

  -- One generic message for every failure, so tokens cannot be probed.
  if not found
     or v_invitation.status <> 'pending'
     or v_invitation.expires_at <= now()
     or v_email is null
     or v_email <> v_invitation.email then
    raise exception 'invitation is invalid or has expired' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.memberships m
    where m.user_id = v_uid and m.status = 'active' and m.business_id <> v_invitation.business_id
  ) then
    raise exception 'this account already belongs to another business' using errcode = '23505';
  end if;

  select * into v_membership
  from public.memberships m
  where m.business_id = v_invitation.business_id and m.user_id = v_uid
  for update;

  if found and v_membership.status = 'active' then
    raise exception 'you are already a member of this business' using errcode = '23505';
  elsif found then
    update public.memberships
       set status = 'active', role = v_invitation.role, location_id = v_invitation.location_id
     where id = v_membership.id;
  else
    insert into public.memberships (business_id, user_id, location_id, role, status)
    values (v_invitation.business_id, v_uid, v_invitation.location_id, v_invitation.role, 'active')
    returning * into v_membership;
  end if;

  update public.invitations
     set status = 'accepted', accepted_by = v_uid, accepted_at = now()
   where id = v_invitation.id;

  return v_membership.id;
end;
$$;

-- ===========================================================================
-- 2. Retention
-- ===========================================================================
alter table public.businesses
  add column notification_retention_days integer not null default 180
    check (notification_retention_days between 30 and 3650),
  add column audit_log_retention_days integer not null default 730
    check (audit_log_retention_days between 365 and 3650);
comment on column public.businesses.notification_retention_days is
  'Notifications (and their push delivery records) older than this are purged daily.';
comment on column public.businesses.audit_log_retention_days is
  'Audit log entries older than this are purged daily. Minimum one year.';
grant update (notification_retention_days, audit_log_retention_days) on public.businesses to authenticated;

create index notifications_business_created_idx on public.notifications (business_id, created_at);

-- Deletes expired rows in batches so one large tenant never holds long locks.
-- Returns the number of deleted rows per table. Run by pg_cron; callable by service_role.
create function private.purge_expired_data(p_batch_size integer default 5000)
returns table (table_name text, deleted bigint)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_n bigint;
  v_notifications bigint := 0;
  v_audit bigint := 0;
  v_orphan_audit bigint := 0;
begin
  loop
    delete from public.notifications n
     where n.id in (
       select n2.id
       from public.notifications n2
       join public.businesses b on b.id = n2.business_id
       where n2.created_at < now() - make_interval(days => b.notification_retention_days)
       limit p_batch_size
     );
    get diagnostics v_n = row_count;
    v_notifications := v_notifications + v_n;
    exit when v_n < p_batch_size;
  end loop;

  loop
    delete from public.audit_logs a
     where a.id in (
       select a2.id
       from public.audit_logs a2
       join public.businesses b on b.id = a2.business_id
       where a2.created_at < now() - make_interval(days => b.audit_log_retention_days)
       limit p_batch_size
     );
    get diagnostics v_n = row_count;
    v_audit := v_audit + v_n;
    exit when v_n < p_batch_size;
  end loop;

  -- Audit rows of deleted businesses (or with no business) follow the default of 730 days.
  loop
    delete from public.audit_logs a
     where a.id in (
       select a2.id
       from public.audit_logs a2
       where a2.created_at < now() - interval '730 days'
         and (a2.business_id is null
              or not exists (select 1 from public.businesses b where b.id = a2.business_id))
       limit p_batch_size
     );
    get diagnostics v_n = row_count;
    v_orphan_audit := v_orphan_audit + v_n;
    exit when v_n < p_batch_size;
  end loop;

  return query values
    ('notifications'::text, v_notifications),
    ('audit_logs', v_audit),
    ('audit_logs_orphaned', v_orphan_audit);
end;
$$;
revoke all on function private.purge_expired_data(integer) from public, anon, authenticated;
grant execute on function private.purge_expired_data(integer) to service_role;

-- Daily at 03:17 UTC. cron.schedule upserts by job name, so re-running is safe.
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
select cron.schedule('meroday-purge-expired-data', '17 3 * * *', $$select private.purge_expired_data()$$);

-- ===========================================================================
-- 3. Usage reporting
-- ===========================================================================

-- Usage of one business. Owners only (raises for everyone else).
create function public.get_business_usage(p_business_id uuid)
returns table (
  members bigint,
  locations bigint,
  schedules bigint,
  shifts bigint,
  notifications bigint,
  audit_logs bigint,
  pdf_imports bigint,
  storage_objects bigint,
  storage_bytes bigint
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not private.is_owner(p_business_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query select * from private.business_usage(p_business_id);
end;
$$;

create function private.business_usage(p_business_id uuid)
returns table (
  members bigint,
  locations bigint,
  schedules bigint,
  shifts bigint,
  notifications bigint,
  audit_logs bigint,
  pdf_imports bigint,
  storage_objects bigint,
  storage_bytes bigint
)
language sql stable security definer
set search_path = ''
as $$
  select
    (select count(*) from public.memberships where business_id = p_business_id and status = 'active'),
    (select count(*) from public.locations where business_id = p_business_id),
    (select count(*) from public.schedules where business_id = p_business_id),
    (select count(*) from public.shifts where business_id = p_business_id),
    (select count(*) from public.notifications where business_id = p_business_id),
    (select count(*) from public.audit_logs where business_id = p_business_id),
    (select count(*) from public.pdf_imports where business_id = p_business_id),
    s.objects,
    s.bytes
  from (
    -- Every bucket uses '<business_id>/...' as its first folder.
    select count(*) as objects, coalesce(sum((o.metadata ->> 'size')::bigint), 0)::bigint as bytes
    from storage.objects o
    where o.name like p_business_id::text || '/%'
  ) s;
$$;

-- Operator overview: every business with its usage, largest storage first.
-- Not exposed through the API (private schema); run in the SQL editor or with service_role.
create function private.all_business_usage()
returns table (
  business_id uuid,
  business_name text,
  created_at timestamptz,
  members bigint,
  locations bigint,
  schedules bigint,
  shifts bigint,
  notifications bigint,
  audit_logs bigint,
  pdf_imports bigint,
  storage_objects bigint,
  storage_bytes bigint
)
language sql stable security definer
set search_path = ''
as $$
  select b.id, b.name, b.created_at, u.*
  from public.businesses b
  cross join lateral private.business_usage(b.id) u
  order by u.storage_bytes desc, u.shifts desc;
$$;

-- Project-wide totals to compare against plan limits (Free: 500 MB DB, 1 GB storage).
create function private.project_usage()
returns table (
  database_bytes bigint,
  storage_bytes bigint,
  storage_objects bigint,
  businesses bigint,
  active_users bigint
)
language sql stable security definer
set search_path = ''
as $$
  select
    pg_catalog.pg_database_size(pg_catalog.current_database()),
    (select coalesce(sum((o.metadata ->> 'size')::bigint), 0)::bigint from storage.objects o),
    (select count(*) from storage.objects),
    (select count(*) from public.businesses),
    (select count(*) from public.memberships where status = 'active');
$$;

revoke all on function
  private.business_usage(uuid),
  private.all_business_usage(),
  private.project_usage()
from public, anon, authenticated;
grant execute on function
  private.business_usage(uuid),
  private.all_business_usage(),
  private.project_usage()
to service_role;

revoke all on function public.get_business_usage(uuid) from public, anon;
grant execute on function public.get_business_usage(uuid) to authenticated;
