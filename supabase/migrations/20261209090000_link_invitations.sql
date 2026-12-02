-- QR / shareable-link employee invitations, alongside the existing email invitations.
--
--   * invitations.kind: 'email' (existing, bound to an address) or 'link' (QR code / link,
--     no address known in advance; the employee enters and verifies their own email).
--   * Link invitations are employee-only (CHECK), single use, 24 h, revocable, hashed token.
--   * create_link_invitation: new RPC, role hard-coded to employee, capped per business.
--   * preview_invitation: public preview that also says WHY a token cannot be used.
--   * accept_invitation: same signature; distinct expired/revoked/used errors for every kind;
--     link invitations additionally require a session established by an email code (OTP),
--     so email ownership is proven even where sign-ups are auto-confirmed.
--   * Push "invitation received" notice only for email invitations (link ones have no address).
--
-- Additive only: existing rows become kind = 'email' through the column default; no data
-- is deleted or rewritten.

-- ===========================================================================
-- 1. Table
-- ===========================================================================
create type public.invitation_kind as enum ('email', 'link');

alter table public.invitations
  add column kind public.invitation_kind not null default 'email';

-- Link invitations carry no email (NULL, never ''). The existing CHECK on email still
-- validates every non-null address; NULL passes a CHECK, so the shape rule below decides.
alter table public.invitations
  alter column email drop not null;

alter table public.invitations
  add constraint invitations_kind_shape check (
    (kind = 'email' and email is not null)
    or (kind = 'link' and email is null and role = 'employee')
  );
comment on column public.invitations.kind is
  'email: bound to one address. link: QR / shareable link, employee-only, email chosen and verified by the invitee.';

create index invitations_business_kind_status_idx
  on public.invitations (business_id, kind, status);

grant select (kind) on public.invitations to authenticated;

-- ===========================================================================
-- 2. Create a QR / link invitation
-- ===========================================================================
create function public.create_link_invitation(
  p_business_id uuid,
  p_location_id uuid default null
)
returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_token text;
  v_id uuid;
  v_expires timestamptz;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  -- The role is fixed: a QR invitation can never create a manager or an owner.
  if not private.can_manage_invitation(p_business_id, 'employee', p_location_id) then
    raise exception 'not allowed to create this invitation' using errcode = '42501';
  end if;

  -- Serialise creation per business so the cap below cannot be raced.
  perform 1 from public.businesses b where b.id = p_business_id for update;
  if (
    select count(*) from public.invitations i
    where i.business_id = p_business_id
      and i.kind = 'link'
      and i.status = 'pending'
      and i.expires_at > now()
  ) >= 20 then
    raise exception 'too many open QR invitations; revoke some first' using errcode = '54000';
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.invitations
    (business_id, location_id, email, role, kind, token_hash, invited_by, expires_at)
  values
    (p_business_id, p_location_id, null, 'employee', 'link',
     private.hash_invitation_token(v_token), v_uid, now() + interval '24 hours')
  returning id, invitations.expires_at into v_id, v_expires;

  return query select v_id, v_token, v_expires;
end;
$$;

revoke all on function public.create_link_invitation(uuid, uuid) from public, anon;
grant execute on function public.create_link_invitation(uuid, uuid) to authenticated;

-- ===========================================================================
-- 3. Public preview with the reason a token cannot be used
-- ===========================================================================
-- state: valid | expired | revoked | used | not_found. The 256-bit token is the credential,
-- so telling its holder why it is dead reveals nothing new. Business details only for valid.
create function public.preview_invitation(p_token text)
returns table (
  state text,
  kind public.invitation_kind,
  business_name text,
  location_name text,
  role public.membership_role,
  email text,
  expires_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  with inv as (
    select i.*, (i.status = 'pending' and i.expires_at > now()) as usable
    from public.invitations i
    where i.token_hash = private.hash_invitation_token(coalesce(p_token, ''))
  )
  select
    case
      when inv.status = 'accepted' then 'used'
      when inv.status = 'revoked' then 'revoked'
      when inv.expires_at <= now() then 'expired'
      else 'valid'
    end,
    inv.kind,
    case when inv.usable then b.name end,
    case when inv.usable then l.name end,
    case when inv.usable then inv.role end,
    case when inv.usable then inv.email end,
    inv.expires_at
  from inv
  join public.businesses b on b.id = inv.business_id
  left join public.locations l on l.id = inv.location_id
  union all
  select 'not_found', null, null, null, null, null, null
  where not exists (select 1 from inv);
$$;

revoke all on function public.preview_invitation(text) from public;
grant execute on function public.preview_invitation(text) to anon, authenticated;

-- ===========================================================================
-- 4. accept_invitation (same signature as 20261208090000)
-- ===========================================================================
create or replace function public.accept_invitation(p_token text, p_full_name text default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_name text;
  v_invitation public.invitations%rowtype;
  v_membership public.memberships%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select lower(u.email) into v_email
  from auth.users u
  where u.id = v_uid and u.email_confirmed_at is not null;

  -- The row lock serialises concurrent acceptances of the same token: the second caller
  -- waits here and then sees status = 'accepted'.
  select * into v_invitation
  from public.invitations i
  where i.token_hash = private.hash_invitation_token(coalesce(p_token, ''))
  for update;

  if not found then
    raise exception 'invitation is invalid or has expired' using errcode = '42501';
  elsif v_invitation.status = 'accepted' then
    raise exception 'invitation has already been used' using errcode = '42501';
  elsif v_invitation.status = 'revoked' then
    raise exception 'invitation has been revoked' using errcode = '42501';
  elsif v_invitation.expires_at <= now() then
    raise exception 'invitation has expired' using errcode = '42501';
  end if;

  if v_invitation.kind = 'email' then
    -- Unchanged rule: the account's confirmed email must be the invited one.
    if v_email is null or v_email <> v_invitation.email then
      raise exception 'invitation is invalid or has expired' using errcode = '42501';
    end if;
  else
    -- Link invitations: the email must be confirmed AND ownership proven in this very
    -- session by an email code. A password sign-up (auto-confirmed where confirmations
    -- are off) does not qualify.
    if v_email is null or not coalesce((
      select bool_or(a ->> 'method' = 'otp')
      from jsonb_array_elements(
        case jsonb_typeof((select auth.jwt()) -> 'amr')
          when 'array' then (select auth.jwt()) -> 'amr'
          else '[]'::jsonb
        end
      ) a
    ), false) then
      raise exception 'email address not verified' using errcode = '42501';
    end if;
    if p_full_name is null then
      raise exception 'invalid display name' using errcode = '22023';
    end if;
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
  end if;

  -- Name chosen during registration / acceptance (validated before anything is written).
  if p_full_name is not null then
    v_name := private.clean_display_name(p_full_name);
    perform private.write_display_name(v_uid, v_name);
  end if;

  -- memberships_one_active_per_user is the final guard when the same account accepts two
  -- invitations from different businesses at the same moment.
  begin
    if v_membership.id is not null then
      update public.memberships
         set status = 'active', role = v_invitation.role, location_id = v_invitation.location_id
       where id = v_membership.id;
    else
      insert into public.memberships (business_id, user_id, location_id, role, status)
      values (v_invitation.business_id, v_uid, v_invitation.location_id, v_invitation.role, 'active')
      returning * into v_membership;
    end if;
  exception when unique_violation then
    raise exception 'this account already belongs to another business' using errcode = '23505';
  end;

  update public.invitations
     set status = 'accepted', accepted_by = v_uid, accepted_at = now()
   where id = v_invitation.id;

  return v_membership.id;
end;
$$;

-- ===========================================================================
-- 5. "Invitation received" push notice: email invitations only
-- ===========================================================================
drop trigger invitations_notify on public.invitations;
create trigger invitations_notify
  after insert on public.invitations
  for each row
  when (new.status = 'pending' and new.kind = 'email')
  execute function private.notify_invitation();
