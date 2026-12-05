# Authentication and onboarding

Supabase Auth (email + password) with the role model from [PERMISSIONS.md](PERMISSIONS.md).
**The app never trusts client-side role information.** The session only identifies the user.
The experience (manager or employee) is chosen from memberships the server returns under Row
Level Security, and every action is authorised again by the database.

## Client setup

| Concern        | Implementation                                                                                                                                                                     |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client         | `src/shared/lib/supabase.ts`: one client, public URL and publishable key only (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`). A `sb_secret_…` key is refused at start-up |
| Session store  | Expo SecureStore (iOS Keychain / Android Keystore), split into chunks by `chunkedStorage.ts` because sessions exceed SecureStore's ~2 KB limit. Web preview uses `localStorage`    |
| Persistence    | `persistSession: true`; restored on start by `initializeAuth()` (`features/auth/store/sessionStore.ts`)                                                                            |
| Refresh        | `autoRefreshToken: true`, started and stopped with the app's foreground state                                                                                                      |
| Link flow      | PKCE: email links carry a one-time `code`, never tokens                                                                                                                            |
| Missing config | The app shows a "not configured" error screen instead of crashing                                                                                                                  |

## Flows

### Owner registration and onboarding

1. **Register** (`/sign-up`): full name, email, password (8+ characters, enforced by the server too).
   Only `full_name` and `preferred_locale` are sent as metadata, never a role.
   With email confirmation on, the user sees "Confirm your email" and the link opens `/auth-callback`.
2. A signed-in user with **no membership** sees `/onboarding`: create a business or join with an invitation link.
3. **Business** (`/onboarding/business`, steps 1–3):
   - name and industry;
   - address (Austrian 4-digit postal code);
   - confirm **Austria** and **Europe/Vienna**.

   `create_business` creates the business and the caller's **owner** membership in one transaction.

4. **First location** (`/onboarding/location`, step 4): the address is pre-filled from the business.
   An owner whose business has no location is always returned to this step (resumable).

### Sign in, sign out, password reset

- **Sign in** (`/sign-in`): errors are mapped to friendly, translated messages (`shared/lib/errors.ts`).
- **Sign out** (Profile): ends the session on this device and revokes its refresh token, clears
  stored tokens and drops all cached server data.
- **Forgot password** (`/forgot-password`): always shows "check your inbox" (no account
  enumeration). The hosted "Reset password" email links to
  `<site URL>/reset-password?token_hash=…&type=recovery` (template in RELEASE.md), where the
  token hash is verified and a new password is set. The link works on any device and opens the
  web app. The default template (local stack) sends a PKCE `?code=` link instead, which only
  works on the device that requested it; the screen supports both.

### Invitations

1. An owner (manager or employee role) or a manager (employee role, own location) opens
   **Team → Invite**. `create_invitation` validates role, business and location **on the server**
   and returns a 256-bit token once. Only its hash is stored.
2. The app builds `meroday://invite?token=…` and shares it with the native share sheet.
3. The invitee opens the link (`/invite`). `get_invitation` shows the business, role and email.
   It returns nothing for unknown, used, revoked or expired tokens.
4. **Signed out:** "Create account" (email pre-filled) or "Sign in". The token is remembered in
   secure storage and resumed automatically after authentication.
5. **Signed in:** "Accept" calls `accept_invitation`. The server checks the token, expiry (7 days),
   single use, and that the account's **confirmed** email equals the invited email.
   A different account sees "signed in as X, invitation is for Y" and can switch accounts.
6. Pending invitations are listed in Team and can be revoked. **Team → All invitations** lists
   pending, accepted, expired and revoked invitations of both kinds.

### QR / link invitations (employees only)

For hiring without knowing the person's email in advance.

1. **Team → Invite → QR code**: an owner (any location) or a manager (own locations) picks a
   location. `create_link_invitation` creates an **employee-only**, single-use invitation valid
   for **24 hours** and returns the token once (only its hash is stored). At most 20 open QR
   invitations per business.
2. The QR screen (`/invite-qr`) shows the business, the code, its status, a countdown and
   validity, and offers copy link, share, download PNG/SVG and print (web), "New QR code"
   (revokes the old one first) and revoke. The token lives only in memory on that device, so
   after a reload the manager creates a new code. Status is polled, so the manager sees when
   someone joined.
3. The code encodes `<EXPO_PUBLIC_WEB_URL>/invite?token=…` (https, opens in any phone browser
   without the app). On web the current origin is the fallback.
4. The employee opens the public `/invite` page. `preview_invitation` shows the business,
   location and expiry, or a clear reason: expired, revoked, already used, not found.
5. The employee enters **their own email**, and `signInWithOtp` sends the project's six-digit
   code. It is sent for new and existing addresses alike, so the page never reveals whether an
   address has an account before it is verified.
6. `verifyOtp` signs them in. That session's `amr` claim is `otp`, which proves they own the address.
7. Then the page branches:
   - the account is already active in another business: explained, no way to join with it;
   - it is already a member of this business: link to the dashboard;
   - a new account (created by the code): choose display name and password;
   - an existing account without a business: choose display name.
8. `accept_invitation(token, name)` requires, for link invitations, a confirmed email **and** an
   `otp` session (a password sign-up is not enough, even where sign-ups are auto-confirmed),
   and a name. It creates the employee membership and consumes the invitation. The app then
   opens the employee dashboard.

`signInWithOtp` with `shouldCreateUser` creates an **unconfirmed** auth user when the code is
requested; it can't sign in or access anything until the code is verified, and it has no
membership until `accept_invitation` succeeds.

Employees can't invite anyone, and nobody can add themselves to a business. There is no
client INSERT on memberships.

### Multiple businesses

A user can hold memberships in several businesses. The active business is a stored
preference (validated against the server memberships on every start) and can be switched in
**Profile → Switch business**. Each business can give a different role and therefore a different
experience.

## Navigation and access states

`useAppAccess()` (`features/auth/hooks/useAppAccess.ts`) combines the session with the
memberships and locations from the server:

| State           | Where the user goes                                       |
| --------------- | --------------------------------------------------------- |
| `loading`       | Loading state (session restore, membership query)         |
| `error`         | Error state with retry and sign out                       |
| `signedOut`     | `/sign-in` (also `/sign-up`, `/forgot-password`, `/join`) |
| `noBusiness`    | `/onboarding`                                             |
| `needsLocation` | `/onboarding/location`                                    |
| `ready`         | `/manager/*` (owner, manager) or `/employee/*`            |

The root layout turns these into `Stack.Protected` guards. `/invite`, `/reset-password` and
`/auth-callback` are reachable in every state because they are opened from links.

## Configuration

Local (`supabase/config.jsonc`):

- `site_url`: `meroday://`
- `additional_redirect_urls`: `meroday://**`, `exp://**`, `http://localhost:8081/**`
- `minimum_password_length`: 8
- email confirmations: off (local only)

Hosted projects must:

- **turn email confirmation on**;
- add the same redirect URLs (plus the production scheme and any universal-link domain);
- configure SMTP.

## Tests

| Layer       | Where                                                      | Covers                                                                                                                                                                                                                   |
| ----------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unit        | `src/**/__tests__`                                         | Validation, error mapping, chunked storage, env guard, redirect parsing, session restore, access decisions, link parsing                                                                                                 |
| Component   | `src/features/auth/screens/__tests__/authScreens-test.tsx` | Sign-in, sign-up, invitation screens and their states                                                                                                                                                                    |
| Navigation  | `src/__tests__/navigation-test.tsx`                        | Guards and redirects for every access state                                                                                                                                                                              |
| Integration | `tests/integration/*.test.ts` (`npm run test:integration`) | Real Supabase Auth: registration, login, logout and token revocation, session restore, password reset via email (Mailpit), onboarding, invitation acceptance, single use, revocation, wrong account, multiple businesses |
| Database    | `supabase/tests/database/*.test.sql` (`npm run db:test`)   | RLS and RPC rules                                                                                                                                                                                                        |
