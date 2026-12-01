# Notifications and planned working time

## Push notifications

### What is sent

| Event                        | Type (`notification_type`) | Created by                                            | Opens on tap          |
| ---------------------------- | -------------------------- | ----------------------------------------------------- | --------------------- |
| Schedule published           | `schedule_published`       | trigger `schedules_notify_published`                  | My shifts             |
| Shift created / changed      | `shift_updated`            | trigger `shifts_notify_change` (published schedules)  | Shift detail          |
| Shift cancelled / taken away | `shift_cancelled`          | trigger `shifts_notify_change`                        | Home (recent changes) |
| Upcoming shift reminder      | `shift_reminder`           | `enqueue_shift_reminders()` (run by `send-push`)      | Shift detail          |
| Invitation received          | `invitation`               | trigger `invitations_notify` (existing accounts only) | App start             |

People without a Meroday account learn about an invitation from the link they were sent; the
push is only for existing accounts with the invited email address.

### Flow

```
trigger / reminder job ──► public.notifications (inbox, RLS: recipient only, full details)
                                   │ push_status = pending
                                   ▼
              send-push Edge Function (service role, every minute)
                 claim_push_batch ─► Expo push API ─► complete_push_batch
                 pending_push_receipts ─► Expo receipts ─► record_push_receipts
                                   │
                                   ▼
                device shows a GENERIC message; tap ─► app loads the inbox row ─► screen
```

### Privacy: what is in a push payload

Push payloads pass through Expo, Apple and Google and are shown on lock screens. They contain
**no employee data**: no names, shift times, places, business names or notes. Each message has a
fixed, localized title/body per type (`supabase/functions/_shared/push/messages.ts`) and
`data = { notificationId, type }`. After a tap the app reads the inbox row over the authenticated
connection (RLS limits it to the recipient) and routes from there. A unit test asserts that no
digits (times/dates) ever appear in the visible text.

### Tokens and devices

- `push_devices` stores one row per **installation** (a random UUID kept in secure storage) with
  the Expo push token, platform and app version. A user can have up to 10 devices.
- Clients have **no table privileges** on `push_devices` or `push_deliveries`. They can only call
  `register_push_device` and `unregister_push_device` (security definer, own rows only). Only the
  service role (Edge Function) reads tokens.
- A token belongs to exactly one installation and one user (`unique`). Signing in with another
  account on the same phone moves the installation to the new user, so the previous account no
  longer receives pushes there. Sign-out unregisters the installation before the session ends.
- Invalid tokens are removed when Expo reports `DeviceNotRegistered` on a ticket or a receipt.
  Devices that have not re-registered for 270 days are pruned. The app re-registers when the
  token rotates, on sign-in, and at most weekly otherwise.
- Recommended: enable **Enhanced push security** for the Expo project and set
  `EXPO_ACCESS_TOKEN`, so a leaked token alone cannot be used to send messages.

### Duplicates

- `push_deliveries` has `unique (notification_id, device_id)`: a notification is never sent twice
  to the same device, even when a crashed run is retried.
- Claims use `FOR UPDATE SKIP LOCKED`; overlapping runs never send the same notification.
- Reminders use `notifications.dedupe_key` (`shift_reminder:<shift>:<start>`): one reminder per
  shift start; a moved shift gets a new one.
- Several quick edits of the same shift are collapsed: only the newest pending change is pushed
  (the inbox still lists every change).
- Pending notifications older than 24 hours and reminders for shifts that already started are
  skipped, so a backlog is never flushed onto devices.
- Expo delivery is at-least-once; a rare duplicate from the push service itself is possible.

### Preferences

`notification_preferences` (one optional row per user; missing row = defaults, everything on,
reminder 60 minutes before). Users can turn push off globally or per type and choose the reminder
lead time (15 min – 24 h). Preferences are checked **on the server at send time**, so they apply to
all devices immediately. Turning a type off stops only the push; the inbox still records changes.

### Permission

The app never asks on start. The employee home shows an explainer card; the system dialog is
shown only after the user taps "Turn on". If the system can no longer ask, the button opens the
system settings. iOS provisional authorization is recognized and explained. Android channels
(`schedule`, `reminders`, `general`) are created before asking (required on Android 13+).
Settings: Profile → Notifications (`/notification-settings`).

### Operating `send-push`

Secrets (Edge Function secrets, never in the app):

| Secret                 | Purpose                                                           |
| ---------------------- | ----------------------------------------------------------------- |
| `PUSH_DISPATCH_SECRET` | Required header `x-push-secret` for every call                    |
| `EXPO_ACCESS_TOKEN`    | Optional; required once Enhanced push security is enabled in Expo |

Schedule it every minute, e.g. with `pg_cron` + `pg_net` (store the URL and secret in Vault):

```sql
select cron.schedule('send-push', '* * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'send_push_url'),
    headers := jsonb_build_object(
      'x-push-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'push_dispatch_secret')
    )
  );
$$);
```

The app also needs an EAS project id (`extra.eas.projectId` in `app.json`, set by
`eas init`) and push credentials (APNs key / FCM v1) uploaded with `eas credentials`. Push does
not work in Expo Go on Android, on web or on the iOS simulator without push support; the app then
shows "not available" instead of failing.

## Planned working time

Implemented in `src/features/scheduling/domain/workingTime.ts` (pure, unit-tested).

| Term                     | Meaning                                                                 |
| ------------------------ | ----------------------------------------------------------------------- |
| Scheduled (elapsed) time | Real time from shift start to end, from UTC instants                    |
| Wall-clock time          | What the clock shows; differs from elapsed on DST nights (display only) |
| Paid break               | Counts as working time                                                  |
| Unpaid break             | Does not count as working time                                          |
| **Planned paid time**    | Elapsed − unpaid breaks. This is what "planned hours" means in Meroday  |
| Planned time w/o breaks  | Elapsed − all breaks                                                    |

Rules:

- **Planned, not actual.** Meroday has no clock-in/out. Every figure is labelled as planned and
  the statistics screen says it is neither time worked nor a payroll calculation. Nothing here
  claims legal or payroll compliance.
- **Breaks are never assumed unpaid.** Every break carries `is_paid`; a missing flag is an error
  in the calculation and is rejected by `save_shift`. (The PDF import marks imported breaks as
  unpaid by default and shows them for review; managers can change that in the shift editor.)
- **Overnight shifts** count fully towards the Vienna day, ISO week (Mon–Sun) and month in which
  they **start** (31 Mar 22:00 – 1 Apr 06:00 counts for March).
- **DST.** Elapsed time is used: 22:00–06:00 is 7 h in the spring and 9 h in the autumn
  (Europe/Vienna). The dashboard flags shifts that span a clock change. Results do not depend on
  the device timezone (tests run under several `TZ` values).
- **Invalid data is not guessed.** Shifts with end ≤ start, overlapping breaks, breaks outside the
  shift or unpaid breaks ≥ shift length are excluded from totals and counted separately; the
  dashboard shows a warning.
- Cancelled shifts are ignored.

Functions: `shiftWorkingTime`, `plannedTotals`, `dailyTotals`, `weeklyTotals`, `monthlyTotals`,
`dailySeries`, `weeklySeries`, `monthlySeries`, `monthWeekSegments`. The older
`plannedMinutes` delegates to `shiftWorkingTime`.

### Employee statistics dashboard

Statistics tab: week/month switch with previous/next navigation; tiles for planned paid time,
shift count, average per shift and scheduled time; a breakdown card (scheduled − unpaid breaks =
planned paid time, paid breaks and time without breaks shown separately, stacked bar with a text
legend); notes for overnight, DST and invalid shifts; per-day (week) or per-week (month) bars; and
the previous six periods, each tappable.
