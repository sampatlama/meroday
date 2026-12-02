# Invitations

Create, share, preview, accept and revoke invitations. Two kinds:

- **Email** (`create_invitation`): bound to one address; owners invite managers or employees,
  managers invite employees to their locations. Valid 7 days.
- **QR code / link** (`create_link_invitation`): employee only, single use, valid 24 hours. The
  employee enters and verifies their own email with a six-digit code on the public `/invite`
  page, chooses a name (and a password for a new account) and joins.

All rules are enforced by the database functions `create_invitation`, `create_link_invitation`,
`get_invitation`, `preview_invitation`, `accept_invitation` and `revoke_invitation`.

| Path                                  | What                                                           |
| ------------------------------------- | -------------------------------------------------------------- |
| `screens/InviteMemberScreen.tsx`      | Invite form with the two methods                               |
| `screens/QrInvitationScreen.tsx`      | QR code, status, countdown, copy/share/download/print, revoke  |
| `screens/InvitationsScreen.tsx`       | All invitations by state (pending, accepted, expired, revoked) |
| `screens/AcceptInvitationScreen.tsx`  | Public `/invite` page (both kinds, clear dead-token messages)  |
| `components/LinkInviteOnboarding.tsx` | Email → code → name/password → join                            |
| `components/QrCode.tsx`               | QR renderer (plain views, no native dependency)                |
| `domain/`                             | Link building, status derivation, QR geometry/SVG, print page  |
| `hooks/useQrExport.ts`                | Web download (PNG/SVG), print, copy                            |
| `store/qrInvitationStore.ts`          | The just-created QR token, in memory only                      |

See [docs/AUTHENTICATION.md](../../../docs/AUTHENTICATION.md) and
[docs/PERMISSIONS.md](../../../docs/PERMISSIONS.md).
