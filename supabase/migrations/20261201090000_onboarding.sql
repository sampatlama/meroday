-- Onboarding: business profile fields, a richer create_business RPC and a safe
-- invitation preview for invite links.

-- ---------------------------------------------------------------------------
-- Business profile
-- ---------------------------------------------------------------------------
create type public.business_industry as enum (
  'hospitality',
  'retail',
  'healthcare',
  'cleaning',
  'logistics',
  'manufacturing',
  'services',
  'other'
);

alter table public.businesses
  add column industry public.business_industry,
  add column street_address text check (char_length(btrim(street_address)) between 1 and 200),
  add column postal_code text check (postal_code ~ '^[A-Za-z0-9][A-Za-z0-9 -]{2,9}$'),
  add column city text check (char_length(btrim(city)) between 1 and 100);

comment on column public.businesses.postal_code is 'Austrian postal codes have 4 digits; other formats allowed for other countries.';

grant update (industry, street_address, postal_code, city) on public.businesses to authenticated;

-- ---------------------------------------------------------------------------
-- create_business with profile fields (replaces the 3-argument version)
-- ---------------------------------------------------------------------------
drop function public.create_business(text, text, text);

create function public.create_business(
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

revoke all on function public.create_business(text, public.business_industry, text, text, text, text, text) from public, anon;
grant execute on function public.create_business(text, public.business_industry, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Invitation preview
-- ---------------------------------------------------------------------------
-- Lets the holder of an invite link see what they were invited to BEFORE signing in or
-- registering (to prefill the email and show the business name). Returns nothing for
-- unknown, used, revoked or expired tokens. The 256-bit token is the credential, so the
-- holder learns only what the invitation itself says. It never grants access.
create function public.get_invitation(p_token text)
returns table (
  business_name text,
  location_name text,
  role public.membership_role,
  email text,
  expires_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select b.name, l.name, i.role, i.email, i.expires_at
  from public.invitations i
  join public.businesses b on b.id = i.business_id
  left join public.locations l on l.id = i.location_id
  where i.token_hash = private.hash_invitation_token(coalesce(p_token, ''))
    and i.status = 'pending'
    and i.expires_at > now();
$$;

revoke all on function public.get_invitation(text) from public;
grant execute on function public.get_invitation(text) to anon, authenticated;
