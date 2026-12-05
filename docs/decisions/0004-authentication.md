# 0004 — Authentication and onboarding

- **Status:** Accepted
- **Date:** 2026-12-01

## Decisions

1. **Supabase Auth, email and password**, with the session stored in **Expo SecureStore**
   (Keychain/Keystore) through a chunking adapter. AsyncStorage would keep tokens
   unencrypted on the device.
2. **PKCE flow** for email links (confirmation, password reset), so tokens never appear in URLs.
   Consequence: a link must be opened on the device that requested it. Exception: the hosted
   password-reset email carries a single-use, expiring `token_hash` so it works on any device.
3. **Roles come only from server data.** `useAppAccess` derives the experience from memberships
   returned under RLS. Nothing from the JWT, user metadata or local state is trusted. The
   temporary dev preview-role switcher was removed.
4. **Owner onboarding through `create_business`** (atomic owner membership), then a first
   location. An owner whose business has no location resumes at that step.
5. **Invitations as deep links** (`meroday://invite?token=…`) shared with the native share sheet.
   Email delivery from the backend is a later step. A signed-out preview RPC (`get_invitation`)
   enables the "you are invited" screen; acceptance stays server-side with email binding.
6. **Multiple businesses:** the active business is a validated local preference with an
   in-app switcher.
7. **TanStack Query** for server state and **Zod** for form validation. Errors are mapped to
   translation keys; raw server messages are never shown.
8. **Integration tests run against the real local Supabase stack**, using only the publishable
   key, as ordinary users.

## Consequences

- Hosted projects must enable email confirmation, configure SMTP and allow the app's redirect URLs.
- Cold-start deep links into protected screens currently land on the role's home.
