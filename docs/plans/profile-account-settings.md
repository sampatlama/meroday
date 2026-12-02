# Plan — Role-based Profile & Account Settings

Status (2026-12-02): **implemented and applied to the LOCAL stack only.** Cloud migration push and
Edge Function deploy are waiting for approval. Decisions: D1 self-service deletion for all roles
(kept, extended), D2 language is a personal setting for everyone, D3 MVP sessions (this device /
other devices / everywhere, no per-device list).

## 1. What exists today (inspected 2026-12-02)

| Area                                                        | Current state                                                                                                | Gap vs. requirements                                                                                                     |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `profiles` (`id`, `email`, `full_name`, `preferred_locale`) | Global per auth user, created by `private.handle_new_user()` from sign-up metadata `full_name`               | —                                                                                                                        |
| Profile write access                                        | `grant update (full_name, preferred_locale)` + policy "users update their own profile"                       | **Any employee can rename themselves today via a direct API call** (`profiles.update({full_name})`). Main hole to close. |
| Profile read access                                         | `private.can_view_profile`: self; owners/managers see all members; employees see owners/managers             | Reused as-is for avatar visibility                                                                                       |
| Name in UI                                                  | Chosen on sign-up (`SignUpScreen` → `full_name` metadata). No edit field anywhere in the app                 | Need: Owner/Manager self-edit, admin edit on Team screen, read-only for employees                                        |
| Invitation acceptance                                       | `accept_invitation(p_token)` (latest version in `20261207090000`)                                            | No name step; employee who signed up earlier has no chance to fix name at acceptance                                     |
| Team management                                             | `EmployeesScreen` + `MemberAssignmentSheet` (department / default position), `makeOwner`                     | No Edit Name action                                                                                                      |
| Scope helper                                                | `private.can_manage_membership`: owner → any member; manager → employees in location scope                   | Owner may also hit other **owners** → new helper needed for names                                                        |
| `employee_details`                                          | Owner / manager-in-scope write; employee read own (incl. `phone`)                                            | Already correct; employees can't write phone                                                                             |
| `memberships`                                               | Only owners update role/status/location; nobody changes own role; last-owner guard                           | Already correct                                                                                                          |
| Audit                                                       | `audit_logs` written by `private.audit_row()` triggers; owners read                                          | No trigger on `profiles` (not business-scoped) → explicit audit insert in the rename RPC                                 |
| Storage                                                     | Only private bucket `roster-imports`                                                                         | No avatar bucket, no `avatar_path` column; `Avatar` component is initials-only                                           |
| Image picking                                               | No `expo-image-picker` / `expo-image-manipulator` installed                                                  | Two new native modules → **new EAS/dev builds required**                                                                 |
| Account security                                            | `updatePassword`, `requestPasswordReset`, sign out (`scope: 'local'`), `delete_my_account`, `export_my_data` | No change-email UI, no "sign out other devices", no session list                                                         |
| Auth config (local)                                         | `double_confirm_changes: true`, `secure_password_change: false`                                              | Cloud values live in the dashboard — must be checked there                                                               |

## 2. Permission model (target)

| Action                                                      |          Owner           |         Manager         |                         Employee                         |
| ----------------------------------------------------------- | :----------------------: | :---------------------: | :------------------------------------------------------: |
| Own avatar upload / replace / remove                        |            ✅            |           ✅            |                            ✅                            |
| Own display name                                            |            ✅            |           ✅            | ❌ after joining as employee (✅ before / at acceptance) |
| Own language                                                |            ✅            |           ✅            |    ✅ (existing product behaviour — see decision D2)     |
| Manager's / employee's name                                 |     ✅ own business      | employees in scope only |                            ❌                            |
| Another owner's name                                        | ❌ (they edit their own) |           ❌            |                            ❌                            |
| Employment info (dept, position, location, contract, phone) |            ✅            |   employees in scope    |              read-only + correction request              |
| Role / status                                               |   ✅ (existing guards)   |           ❌            |                            ❌                            |
| Change login email (verified) / password / sign out devices |            ✅            |           ✅            |                            ✅                            |

"Employee" for the name lock = the user's **active** membership has role `employee` (memberships
are one-active-per-user, enforced since `20261207090000`). A user with no active membership
(just signed up, invitation not yet accepted) can still set their name.

## 3. Proposed database changes — migration `20261208090000_profile_account_settings.sql`

Timestamp is after the latest applied migration (`20261207090000`). Purely additive: no data
deleted, no UUIDs or relationships changed, no existing function dropped except the
`accept_invitation` signature change below (same body + one optional argument).

### 3.1 Profiles: avatar column + name lock

```sql
alter table public.profiles
  add column avatar_path text
    check (avatar_path is null or avatar_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$');
comment on column public.profiles.avatar_path is
  'Object name in the private `avatars` bucket: <user_id>/<random uuid>.<ext>. Never binary data.';

-- Clients may no longer write full_name directly; avatar_path only through set_my_avatar().
revoke update on public.profiles from authenticated;
grant update (preferred_locale) on public.profiles to authenticated;

-- True when the caller's active membership is an employee one (name locked).
create function private.is_name_locked(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = p_user_id and m.status = 'active' and m.role = 'employee'
  ) and not exists (
    select 1 from public.memberships m
    where m.user_id = p_user_id and m.status = 'active' and m.role in ('owner', 'manager')
  );
$$;
```

### 3.2 RPCs for names

```sql
-- Self-service rename: owners, managers, and users not yet in a business.
create function public.update_my_display_name(p_full_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_name text := btrim(coalesce(p_full_name, ''));
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if char_length(v_name) not between 1 and 200 then
    raise exception 'invalid name' using errcode = '22023'; end if;
  if private.is_name_locked(v_uid) then
    raise exception 'your name can only be changed by your manager' using errcode = '42501'; end if;
  update public.profiles set full_name = v_name where id = v_uid;
  update auth.users set raw_user_meta_data =
    coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('full_name', v_name)
  where id = v_uid;
end; $$;

-- Who may rename a member: owner → managers + employees of their business;
-- manager → employees in their location scope. Never owners, never across businesses.
create function private.can_rename_membership(p_membership_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships target
    join public.memberships me on me.business_id = target.business_id
     and me.user_id = (select auth.uid()) and me.status = 'active'
    where target.id = p_membership_id and target.status = 'active'
      and target.user_id <> me.user_id
      and ( (me.role = 'owner' and target.role in ('manager', 'employee'))
         or (me.role = 'manager' and target.role = 'employee'
             and (me.location_id is null or me.location_id = target.location_id)) )
  );
$$;

create function public.set_member_display_name(p_membership_id uuid, p_full_name text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_name text := btrim(coalesce(p_full_name, '')); v_m public.memberships%rowtype; v_old text;
begin
  if not private.can_rename_membership(p_membership_id) then
    raise exception 'not allowed to change this member' using errcode = '42501'; end if;
  if char_length(v_name) not between 1 and 200 then
    raise exception 'invalid name' using errcode = '22023'; end if;
  select * into v_m from public.memberships where id = p_membership_id;
  select full_name into v_old from public.profiles where id = v_m.user_id for update;
  if v_old = v_name then return; end if;
  update public.profiles set full_name = v_name where id = v_m.user_id;
  update auth.users set raw_user_meta_data =
    coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('full_name', v_name)
  where id = v_m.user_id;
  insert into public.audit_logs (business_id, actor_id, action, table_name, record_id, old_data, new_data)
  values (v_m.business_id, (select auth.uid()), 'UPDATE', 'profiles', v_m.user_id::text,
          jsonb_build_object('full_name', v_old, 'membership_id', v_m.id),
          jsonb_build_object('full_name', v_name, 'membership_id', v_m.id));
end; $$;
```

`profiles` stays the source of truth. `auth.users.raw_user_meta_data.full_name` is kept in sync
by these RPCs; a user can still write their own auth metadata through the Auth API, so the app
never reads the name from metadata (it already reads `profiles`).

### 3.3 Name at invitation acceptance

`accept_invitation(p_token text, p_full_name text default null)` — same body as today, plus: if
`p_full_name` is given it is validated and written to `profiles` (+ metadata) **before** the
membership is created, i.e. while the name is still unlocked. Implemented as
`drop function public.accept_invitation(text); create function public.accept_invitation(text, text default null)`
in one transaction; existing calls `rpc('accept_invitation', { p_token })` keep working.

### 3.4 Avatars: bucket, policies, RPC

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- '<user_id>/<uuid>.<ext>' with user_id = caller. Rejects '..' and malformed names.
create function private.is_own_avatar_object(p_name text) returns boolean ...;
-- Owner of the folder is visible to the caller (self, or colleague per can_view_profile).
create function private.can_view_avatar_object(p_name text) returns boolean ...;

create policy "avatars: own folder upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and private.is_own_avatar_object(name));
create policy "avatars: own folder delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and private.is_own_avatar_object(name));
create policy "avatars: visible to self and colleagues" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and private.can_view_avatar_object(name));
-- No UPDATE policy: a new picture is a new object (no cache poisoning, no overwrite of others).

-- Points the profile at an uploaded object (or null to remove). Returns the previous path so
-- the client deletes the old object through the Storage API (Supabase blocks direct SQL
-- deletes from storage.objects).
create function public.set_my_avatar(p_path text) returns text ...;
  -- checks: p_path null OR (own folder AND object exists in storage.objects for bucket 'avatars')
```

Images are displayed through short-lived **signed URLs** (`createSignedUrls`, batched for team
lists), never public URLs. Orphan cleanup: `purge_expired_data` gets an extra step listing
`avatars` objects not referenced by any profile and older than 1 day; the `pdf-retention`-style
Edge Function deletes them through the Storage API (service role stays server-side).

### 3.5 Correction requests

```sql
create type public.change_request_status as enum ('pending', 'approved', 'rejected', 'cancelled');

create table public.profile_change_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  membership_id uuid not null,
  field text not null check (field in ('full_name', 'phone', 'department', 'position',
                                       'location', 'employment_type', 'start_date', 'other')),
  requested_value text not null check (char_length(requested_value) between 1 and 500),
  reason text check (char_length(reason) <= 1000),
  status public.change_request_status not null default 'pending',
  requested_by uuid references public.profiles (id) on delete set null,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (char_length(review_note) <= 1000),
  created_at timestamptz not null default now(),
  constraint pcr_membership_fkey foreign key (business_id, membership_id)
    references public.memberships (business_id, id) on delete cascade
);
alter table public.profile_change_requests enable row level security;
grant select on public.profile_change_requests to authenticated;   -- writes only via RPCs
-- read: own requests (is_own_membership) or reviewers (can_manage_membership)
-- RPCs: submit_change_request(field, value, reason)        -- caller's own active membership
--       cancel_change_request(id)                         -- requester, while pending
--       review_change_request(id, approve bool, note)     -- can_manage_membership; for
--         field = 'full_name' approval applies the name via set_member_display_name logic
--         (so managers can't approve a manager's/owner's name); other fields are marked
--         approved and the reviewer edits them in the existing screens.
-- audit trigger private.audit_row(); notification type 'change_request' to reviewers.
```

### 3.6 Sessions (optional, decision D3)

`list_my_sessions()` returns `id, created_at, refreshed_at, user_agent` from `auth.sessions`
for `auth.uid()` only (no IP); `revoke_my_session(p_session_id)` deletes one of the caller's own
sessions. Without these the app still offers "Sign out" and "Sign out all other devices"
(`signOut({ scope: 'others' })`).

## 4. App changes (reusing existing architecture)

- `features/profile`: `ProfileView` split into three sections — **Personal profile** (avatar with
  upload/crop/replace/remove, name: editable for owner/manager, read-only with a "managed by your
  business" note for employees, email, language), **Employment information** (business, role,
  location, department, position, contract fields — read-only for employees with a
  "Request a correction" sheet), **Account security** (change email, change password, sign out
  other devices / sessions, sign out, link to existing Account & privacy screen).
- `shared/components/Avatar`: optional `uri` prop, falls back to initials (unchanged API).
- New `features/profile/api/profileApi.ts` + `hooks/` (`useUpdateMyName`, `useAvatarUpload`,
  `useAvatarUrls` with batched signed URLs), `domain/avatar.ts` (format/size validation, tests).
- Image pipeline: `expo-image-picker` (square crop on iOS/Android via the native editor) →
  `expo-image-manipulator` (centre square crop on web, resize to 512×512, re-encode JPEG/WebP,
  reject > 2 MB before upload). Versions via `npx expo install`, API checked against Expo SDK 58
  docs before coding. **Requires a new dev/EAS build** (native modules).
- `EmployeesScreen` / `MemberAssignmentSheet`: "Edit name" action shown only when the caller
  may rename (owner → manager/employee, manager → employees in scope); avatars in the list; a
  "Change requests" section for reviewers.
- `AcceptInvitationScreen`: name field pre-filled from the profile, sent as `p_full_name`.
- `authApi`: `requestEmailChange` (`updateUser({ email }, { emailRedirectTo })`), password change
  with current-password re-auth (`signInWithPassword` then `updateUser`, same as delete flow),
  `signOutOtherDevices`.
- i18n de/en for everything; `database.types.ts` regenerated against **local**.

## 5. Tests

- **pgTAP** `170_profile_account_settings.test.sql`: employee name locked (direct `update profiles`
  → permission denied; `update_my_display_name` → 42501); employee sets name in
  `accept_invitation`; owner renames manager + employee; owner can't rename co-owner; manager
  renames in-scope employee, not out-of-scope employee / manager / owner; other business →
  denied; audit row written; UUIDs and memberships unchanged after rename; avatar policies (own
  upload/delete OK, other user's folder denied, colleague read OK, other business denied,
  bad names / `..` denied, 2 MB + MIME enforced by bucket); `set_my_avatar` rejects foreign
  paths and missing objects; change-request RLS and review rules; existing suites still pass.
- **Integration** (`tests/integration/profile.test.ts`, local stack): direct REST bypass attempts,
  upload/replace/remove avatar, email change leaves `profiles.email` unchanged until confirmed
  (Mailpit), sessions sign-out.
- **Jest**: avatar validation, permission helpers (`canRenameMember`), screen tests for the
  three roles (employee sees no name input).

## 6. Rollout

1. Write migration + tests; apply to **local only** with `supabase migration up` (no reset).
2. Implement app phases: (a) name lock + RPCs + UI, (b) avatars, (c) account security,
   (d) correction requests. `npm run validate`, pgTAP via `supabase test db`, integration tests.
3. Show you the final SQL diff → on your approval `supabase db push` to cloud.
4. Ship the app as a new build (native modules). Until the new build is installed, old builds
   keep working: they never wrote `full_name` and the old `accept_invitation(p_token)` call
   still resolves. Check cloud Auth settings ("Secure email change" on) in the dashboard.
