-- Calendar feed: a private, revocable iCal subscription link per user (web and any device).
-- The link carries a random secret; only its SHA-256 hash is stored, so a database leak
-- does not expose working links. The Edge Function `calendar-feed` resolves the hash and
-- serves that user's own released shifts. Creating a new link replaces the old one.
create table public.calendar_feeds (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

alter table public.calendar_feeds enable row level security;

-- Clients may only see that their own link exists (never the hash: column grant below).
create policy "calendar_feeds: users can see their own"
  on public.calendar_feeds for select to authenticated
  using (user_id = (select auth.uid()));

grant select (user_id, created_at, last_used_at) on public.calendar_feeds to authenticated;

-- Creates (or replaces) the caller's feed and returns the secret once.
create or replace function public.create_calendar_feed()
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_token text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.calendar_feeds (user_id, token_hash)
  values (v_uid, encode(extensions.digest(convert_to(v_token, 'UTF8'), 'sha256'), 'hex'))
  on conflict (user_id) do update
    set token_hash = excluded.token_hash, created_at = now(), last_used_at = null;
  return v_token;
end;
$$;

revoke all on function public.create_calendar_feed() from public, anon;
grant execute on function public.create_calendar_feed() to authenticated;

-- Turns the caller's feed off; the old link stops working immediately.
create or replace function public.revoke_calendar_feed()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  delete from public.calendar_feeds where user_id = v_uid;
end;
$$;

revoke all on function public.revoke_calendar_feed() from public, anon;
grant execute on function public.revoke_calendar_feed() to authenticated;
