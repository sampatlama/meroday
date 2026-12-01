# 0007 — Push notifications and planned working time

- **Status:** Accepted
- **Date:** 2026-12-01

## Decisions

1. **The inbox is the outbox.** Triggers keep writing `public.notifications`; a service-role Edge
   Function (`send-push`) delivers pending rows. No push logic in triggers (no HTTP from the
   database transaction), and every push has an inbox entry the app can show.
2. **Generic payloads.** Push text is fixed per type and language; `data` holds only the
   notification id and type. Details are loaded after the tap over the authenticated API. Lock
   screens and third-party push infrastructure never see names, times, places or businesses.
3. **Expo push service** instead of direct APNs/FCM: one API for both platforms, works with EAS
   credentials. Enhanced push security (access token) is recommended.
4. **Installation-scoped tokens.** A random installation id in secure storage is the device key.
   Tokens have no client grants; registration is via security-definer RPCs. Account switches move
   the installation; sign-out unregisters it.
5. **Dedupe in the database**: unique `(notification_id, device_id)` deliveries, `SKIP LOCKED`
   claims, reminder `dedupe_key`, collapsing of quick successive shift edits, 24 h cut-off.
6. **Preferences enforced on the server at send time**, so they apply to every device.
7. **Reminders generated server-side** from published shifts, so they follow schedule changes and
   work on every device (instead of device-local scheduled notifications that go stale).
8. **Invitation pushes only for existing accounts.** The notification FK now points to profiles;
   a trigger still requires membership for all other types.
9. **Planned working time** is one pure module (`workingTime.ts`): elapsed time minus unpaid
   breaks; paid breaks included; a missing paid flag is an error, never "unpaid"; attribution to
   the Vienna start day/week/month. Figures are always labelled planned; no payroll or compliance
   claims.
