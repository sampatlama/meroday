# Plan: QR / link employee invitations

Status: **implemented locally (2026-12-02), not pushed to Supabase Cloud.** Migration
`supabase/migrations/20261209090000_link_invitations.sql` is applied to the local stack only.

Differences from the draft below, found while building:

- **No `account_needs_password` RPC.** Supabase Auth stores a random password hash for accounts
  created by `signInWithOtp`, so the database can't tell whether a person chose a password.
  Instead `signInWithOtp` sets `password_pending: true` in user metadata (applied only when the
  call creates the account) and the first password clears it. UX only; it grants nothing.
- **Clear errors for every invitation kind.** Email invitations now also report expired / revoked /
  used separately; unknown tokens and email mismatches keep the generic message.
- `accept_invitation` returns the generic `invalid display name` (22023) when a QR joiner sends
  no name, matching the existing name validation.
- The QR screen keeps a single column at every width so the code stays large (about 300 px).
- `amr` was verified against local GoTrue: an email-code session carries `otp` (kept after token
  refresh), a password session carries `password`.

## 1. What exists today (reused)

| Piece                                                                                                                   | Where                                                | Reused how                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `invitations` table (hashed 256-bit token, `pending/accepted/revoked`, single use, location FK, audit trigger)          | `20261130120100_core_tables.sql`                     | Extended with a `kind` column. No new table.                                                                |
| `private.can_manage_invitation(business, role, location)`: owners do anything, managers do employees in their locations | `20261130120300_functions_and_triggers.sql`          | Used unchanged for creating, listing and revoking QR invitations.                                           |
| `create_invitation`, `revoke_invitation`                                                                                | same                                                 | `revoke_invitation` is used as is. A new sibling RPC creates link invitations.                              |
| `get_invitation(token)`: public preview, returns nothing for unknown, used, revoked or expired tokens                   | `20261201090000_onboarding.sql`                      | Kept for compatibility. A new `preview_invitation` also returns the **reason** an invitation can't be used. |
| `accept_invitation(token, full_name)`: confirmed-email match, one active business, name chosen while joining            | `20261208090000_profile_account_settings.sql`        | Replaced (`create or replace`, same signature) with a version that understands link invitations.            |
| `memberships_one_active_per_user` unique index                                                                          | `20261207090000_tenancy_retention_usage.sql`         | Already enforces one active business per account in the database.                                           |
| `private.notify_invitation()` trigger                                                                                   | `20261204090100_push_notifications.sql`              | Guarded so link invitations, which have no email, are skipped.                                              |
| `/invite` route, `AcceptInvitationScreen`, `pendingInviteStore`, `InviteMemberScreen`, `inviteLink.ts`                  | `src/features/invitations`                           | Extended. The email path stays exactly as it is.                                                            |
| `toqr` (tiny pure-JS QR encoder)                                                                                        | already in `node_modules` as a transitive dependency | Added as a direct dependency. It needs no native module, so no new dev build.                               |

Note: the existing "email invitation" doesn't actually send an email. It creates an invitation
bound to an email address and shares the link through the share sheet. This plan leaves that as is.

## 2. Key design decisions

1. **One table, one new column `kind`** (`email` | `link`). For `link` invitations, `email` is null,
   `role` is forced to `employee` by a CHECK constraint, and expiry defaults to 24 h.
   "Expired" stays derived (`pending` and `expires_at <= now()`), so the status enum doesn't change.
2. **Single use only.** A QR code is consumed by the first person who completes registration.
   Multi-use codes are out of scope. They would need a `max_uses` counter and a separate
   redemptions table.
3. **The token is shown only once.** Only the SHA-256 hash is stored, so the QR screen can show the
   code only right after creating it. While the app stays open the token is kept in memory. After
   that, the manager taps "New QR code", which revokes the old one and creates a fresh one. With
   24 h single-use codes this costs nothing and keeps tokens out of the database.
4. **Email ownership is proven with a 6-digit email code (OTP)** before the employee gets a session:
   - The employee enters an email and the app calls `auth.signInWithOtp({ email, shouldCreateUser: true })`.
     Supabase sends a code for new **and** existing accounts, so the page never reveals whether
     an account exists before the email is verified (no account enumeration).
   - After `verifyOtp` the employee holds a session with a verified email. Only then does the page say
     "this account already belongs to another business" or "you're already a member".
   - New accounts set their display name and password (`auth.updateUser({ password })`).
     Existing accounts with no business keep their password and only choose a name.
   - Nobody gets a duplicate account. The same email always resolves to the same auth user.
5. **Server-side proof, independent of dashboard settings.** Today local Supabase has
   `enable_confirmations: false`, so a password sign-up is auto-confirmed and `email_confirmed_at`
   alone doesn't prove anything. For link invitations, `accept_invitation` therefore also requires
   that the **current session** was established by an email code (`auth.jwt() -> 'amr'` contains
   `otp`). I'll verify the exact `amr` value against local GoTrue before relying on it. Email
   invitations keep their current check (confirmed email equals invited email).
6. **Clear error states.** The token is a 256-bit secret, so telling its holder _why_ it doesn't work
   is safe. `preview_invitation` and `accept_invitation` return or raise distinct reasons:
   `not_found`, `expired`, `revoked`, `used`, `other_business`, `already_member`, `email_unverified`.
7. **Concurrency.** `accept_invitation` locks the invitation row (`for update`). The second
   concurrent caller waits, then sees `used`. Membership inserts are additionally protected by
   `memberships_one_active_per_user`, and a `unique_violation` there becomes `other_business`.
8. **The QR code encodes an https URL**, e.g. `https://<web-domain>/invite?token=…`, because a phone
   camera can't open `meroday://` without the app installed. It needs a new public env var,
   `EXPO_PUBLIC_WEB_URL`. Native share and copy use the same https link.
9. **Abuse limit.** At most 20 open link invitations per business (rejected with a clear error),
   so a compromised manager account can't mint thousands of codes.

## 3. Proposed database migration (draft, NOT in `supabase/migrations/` yet)

File name when approved: `supabase/migrations/20261209090000_link_invitations.sql`.
It is additive only: it adds a column, a constraint, functions and a trigger guard, deletes no data,
and existing rows become `kind = 'email'` through the column default.

```sql
-- 1. Table changes ----------------------------------------------------------
create type public.invitation_kind as enum ('email', 'link');

alter table public.invitations
  add column kind public.invitation_kind not null default 'email',
  alter column email drop not null;

alter table public.invitations
  add constraint invitations_kind_shape check (
    (kind = 'email' and email is not null)
    or (kind = 'link' and email is null and role = 'employee')
  );

create index invitations_business_kind_status_idx
  on public.invitations (business_id, kind, status);

grant select (kind) on public.invitations to authenticated;   -- RLS policy unchanged

-- 2. Create a QR / link invitation (employees only, 24 h, single use) ------
create function public.create_link_invitation(
  p_business_id uuid,
  p_location_id uuid default null
)
returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql security definer set search_path = ''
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
  -- Role is hard-coded: QR invitations can never create managers or owners.
  if not private.can_manage_invitation(p_business_id, 'employee', p_location_id) then
    raise exception 'not allowed to create this invitation' using errcode = '42501';
  end if;
  if (select count(*) from public.invitations i
       where i.business_id = p_business_id and i.kind = 'link'
         and i.status = 'pending' and i.expires_at > now()) >= 20 then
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

-- 3. Public preview with a reason ------------------------------------------
-- state: valid | expired | revoked | used | not_found.
-- Business details are returned only for valid invitations.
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
language sql stable security definer set search_path = ''
as $$
  with i as (
    select * from public.invitations
    where token_hash = private.hash_invitation_token(coalesce(p_token, ''))
  )
  select
    case
      when i.status = 'accepted' then 'used'
      when i.status = 'revoked' then 'revoked'
      when i.expires_at <= now() then 'expired'
      else 'valid'
    end,
    i.kind,
    case when i.status = 'pending' and i.expires_at > now() then b.name end,
    case when i.status = 'pending' and i.expires_at > now() then l.name end,
    i.role,
    i.email,
    i.expires_at
  from i
  join public.businesses b on b.id = i.business_id
  left join public.locations l on l.id = i.location_id
  union all
  select 'not_found', null, null, null, null, null, null
  where not exists (select 1 from i);
$$;
revoke all on function public.preview_invitation(text) from public;
grant execute on function public.preview_invitation(text) to anon, authenticated;

-- 4. accept_invitation: same signature, now handles kind = 'link' -----------
-- Changes compared with 20261208090000:
--   * distinct errors: invitation_expired / invitation_revoked / invitation_used
--     (unknown token stays generic 'invitation is invalid or has expired')
--   * kind = 'email': unchanged (confirmed email must equal the invited email)
--   * kind = 'link' : requires a confirmed email AND an OTP-established session (amr),
--                     and requires p_full_name (the name is chosen at registration)
--   * unique_violation on memberships_one_active_per_user -> 'other business' error
create or replace function public.accept_invitation(p_token text, p_full_name text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_name text;
  v_inv public.invitations%rowtype;
  v_membership public.memberships%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select lower(u.email) into v_email
  from auth.users u where u.id = v_uid and u.email_confirmed_at is not null;

  select * into v_inv from public.invitations i
  where i.token_hash = private.hash_invitation_token(coalesce(p_token, ''))
  for update;

  if not found then
    raise exception 'invitation is invalid or has expired' using errcode = '42501';
  elsif v_inv.status = 'accepted' then
    raise exception 'invitation_used' using errcode = '42501';
  elsif v_inv.status = 'revoked' then
    raise exception 'invitation_revoked' using errcode = '42501';
  elsif v_inv.expires_at <= now() then
    raise exception 'invitation_expired' using errcode = '42501';
  end if;

  if v_email is null then
    raise exception 'email_unverified' using errcode = '42501';
  end if;

  if v_inv.kind = 'email' then
    if v_email <> v_inv.email then
      raise exception 'invitation is invalid or has expired' using errcode = '42501';
    end if;
  else
    -- Link invitations: email ownership must be proven in THIS session by an email code.
    if not coalesce((
      select bool_or(a ->> 'method' = 'otp')
      from jsonb_array_elements(coalesce((select auth.jwt()) -> 'amr', '[]'::jsonb)) a
    ), false) then
      raise exception 'email_unverified' using errcode = '42501';
    end if;
    if p_full_name is null then
      raise exception 'name required' using errcode = '22023';
    end if;
  end if;

  if exists (select 1 from public.memberships m
             where m.user_id = v_uid and m.status = 'active'
               and m.business_id <> v_inv.business_id) then
    raise exception 'this account already belongs to another business' using errcode = '23505';
  end if;

  select * into v_membership from public.memberships m
  where m.business_id = v_inv.business_id and m.user_id = v_uid for update;
  if found and v_membership.status = 'active' then
    raise exception 'you are already a member of this business' using errcode = '23505';
  end if;

  if p_full_name is not null then
    v_name := private.clean_display_name(p_full_name);
    perform private.write_display_name(v_uid, v_name);
  end if;

  begin
    if v_membership.id is not null then
      update public.memberships
         set status = 'active', role = v_inv.role, location_id = v_inv.location_id
       where id = v_membership.id;
    else
      insert into public.memberships (business_id, user_id, location_id, role, status)
      values (v_inv.business_id, v_uid, v_inv.location_id, v_inv.role, 'active')
      returning * into v_membership;
    end if;
  exception when unique_violation then
    raise exception 'this account already belongs to another business' using errcode = '23505';
  end;

  update public.invitations
     set status = 'accepted', accepted_by = v_uid, accepted_at = now()
   where id = v_inv.id;

  return v_membership.id;
end;
$$;

-- 5. Push notice only for email invitations --------------------------------
drop trigger invitations_notify on public.invitations;
create trigger invitations_notify
  after insert on public.invitations
  for each row
  when (new.status = 'pending' and new.kind = 'email')
  execute function private.notify_invitation();

-- 6. Grants ----------------------------------------------------------------
revoke all on function public.create_link_invitation(uuid, uuid) from public, anon;
grant execute on function public.create_link_invitation(uuid, uuid) to authenticated;
-- accept_invitation keeps its existing grants (create or replace preserves them).
```

Points I'll still check while implementing: that `private.write_display_name` / `clean_display_name`
behave as expected for a brand-new OTP user (their profile row comes from `handle_new_user`), and
that the account-deletion function in `20261208090000` tolerates `email is null` rows (it filters
by `email = v_email`, so link rows are simply untouched).

## 4. App changes

**Manager / owner: Team → Invite** (`InviteMemberScreen`, now with two tabs)

- _By email_: the current form, unchanged (owner: manager or employee; manager: employee).
- _QR code_: location picker (managers only see their own location), then **Generate QR code**.
  This opens the new `QrInvitationScreen`: business name, large QR code, status badge, the
  "Expires in 23 h 59 m" countdown and absolute time (Europe/Vienna), **Copy link**,
  **Share**, **Download PNG** and **Print** (web), **New QR code**, **Revoke**.
  Responsive: centred card up to 480 px on desktop, full width on mobile, print stylesheet on web
  that shows only the QR code, business name and expiry.
- **Invitations list** (`InvitationsScreen`): filter tabs Pending, Accepted, Expired, Revoked.
  Each row shows the type (email or QR), email or "QR code", location, created by, expiry, and a
  Revoke button on pending rows. Data comes from the RLS-filtered `invitations` select. The
  `expired` state is derived in `domain/invitationStatus.ts`, which is unit tested.

**Employee: public `/invite?token=…`** (`AcceptInvitationScreen` gains a link branch)

1. `preview_invitation`: an invalid state shows a dedicated message (expired, revoked,
   already used, not found).
2. A valid invitation shows the business name, location, "Employee" and the expiry.
3. Email field, **Send code**, then a 6-digit code field. Resend has a cooldown.
4. After verification the page branches:
   - the account belongs to another business: explain that they can't join with this account,
     and offer to sign out or use a different email;
   - they are already a member of this business: link to the dashboard;
   - a new account: display name + password (+ confirm);
   - an existing account with no business: display name only.
5. **Join**, which calls `accept_invitation(token, name)`, then sets the active business and
   redirects to `/` (the Employee dashboard).

- The token stays in `pendingInviteStore`, so a refresh or app switch while waiting for the
  code resumes the flow.
- Text in German and English (`en.ts` / `de.ts`). `errors.ts` maps the new error codes.

**Files (new / changed)**

- new: `src/features/invitations/screens/QrInvitationScreen.tsx`, `InvitationsScreen.tsx`,
  `components/QrCode.tsx` (toqr matrix rendered as react-native-web SVG on web and as a View grid
  on native, so no new native dependency), `components/LinkInviteOnboarding.tsx`,
  `domain/invitationStatus.ts`, `domain/qrExport.ts` (web PNG/SVG download and print),
  `src/app/invite-qr.tsx`, `src/app/invitations.tsx`
- changed: `invitationApi.ts` (createLinkInvitation, previewInvitation v2, listInvitations),
  `inviteLink.ts` (`buildPublicInviteLink(webUrl, token)`), `AcceptInvitationScreen.tsx`,
  `InviteMemberScreen.tsx`, `authApi.ts` (sendEmailCode, verifyEmailCode, setPassword),
  `errors.ts`, i18n, `_layout.tsx` (two routes), `.env.example` (`EXPO_PUBLIC_WEB_URL`),
  `database.types.ts` (regenerated from local), `docs/AUTHENTICATION.md`,
  `docs/PERMISSIONS.md`, `docs/DATABASE.md`

## 5. Tests

**pgTAP: `supabase/tests/database/180_link_invitations.test.sql`**

- valid QR invitation: an employee joins the right business and location with role `employee`
- expired (`expires_at` moved into the past): preview `expired`, accept raises `invitation_expired`
- revoked: preview `revoked`, accept raises `invitation_revoked`
- reused: a second account raises `invitation_used`
- incorrect business association: a manager of business B can't create, see or revoke business A's
  link invitations, and the joiner lands only in business A
- existing account active in another business: rejected and no membership created
- unverified email: no confirmed email, or a session without `amr=otp`, gives `email_unverified`
- unauthorized QR generation: employees, managers outside their location, anon all get 42501
- unauthorized role assignment: inserting `kind='link', role='manager'` violates the CHECK, and
  `create_link_invitation` has no role parameter
- the open-invitation cap (21st code rejected), and no push notification for link invitations
- the existing `060_invitations` and `170_profile_account_settings` tests still pass

**Integration: `tests/integration/link-invitations.test.ts`** (local stack, real GoTrue + Mailpit)

- end-to-end: create code, read the OTP from Mailpit, verify, set password and name, accept,
  membership is active
- **concurrent acceptance:** two verified accounts call `accept_invitation` with the same token via
  `Promise.all`. Exactly one succeeds and the other gets `invitation_used`.
- an existing account with no business joins without a duplicate auth user

**Jest unit / screen tests:** status derivation, public link building and parsing, the error-key
mapping, and `AcceptInvitationScreen` states (invalid reasons, code step, other-business message).

## 6. Rollout order (incremental)

1. Write the migration and apply it to the **local** stack only, with `supabase migration up`
   (no reset). Run the pgTAP tests and regenerate types.
2. API + domain + unit tests.
3. Manager QR screen + invitations list (web preview check on desktop and mobile widths).
4. Public employee onboarding + integration tests.
5. Docs, `npm run validate`.
6. **Stop.** You review, then the cloud `db push` happens only after you approve the exact SQL.

## 7. Needs your input / outside the code

- **Public web domain** for QR links (`EXPO_PUBLIC_WEB_URL`), i.e. the Cloudflare Workers URL or a
  custom domain.
- **Email delivery in production:** Supabase's built-in mailer allows only a few emails per hour.
  Real onboarding needs custom SMTP (Resend, Postmark, SES…) configured in the dashboard, plus the
  "Magic Link" email template showing `{{ .Token }}` so it contains the 6-digit code.
- **Recommended:** turn on _Confirm email_ in the cloud dashboard. This plan doesn't depend on it
  (see decision 5), but it closes the same gap for the email flow.
- **Email-invite expiry:** QR invitations use 24 h. Email invitations currently last 7 days. This
  plan leaves them at 7 days unless you want 24 h there too.
