# Calendar export (employees)

Employees can copy their published shifts into a calendar on their phone with
[Expo Calendar](https://docs.expo.dev/versions/v58.0.0/sdk/calendar/). Native builds only:
web and Expo Go show an explanation instead.

## Flow

1. **Permission.** The screen explains why access is needed before asking. If access is denied,
   it says how to enable it and offers _Open settings_ (and _Ask again_ while the OS allows it).
   Full access is requested because Meroday must read back its own events (see below).
2. **Calendar choice.** Only calendars with `allowsModifications` are offered; the default
   calendar is listed first. Nothing is chosen automatically.
3. **Selection.** Upcoming shifts (next 12 weeks) are listed; the user ticks shifts to add or
   un-ticks exported ones to remove them.
4. **Preview, then apply.** Every pending create/update/remove is listed. Nothing is written until
   _Apply changes_.

## Safety rules (`features/calendar/domain/sync.ts`)

- Meroday only updates or deletes events whose device ids it stored when creating them.
  Personal events are never modified.
- Each stored record keeps a fingerprint of what Meroday wrote. Before an update or delete the
  event is read back; if the user edited it in their calendar app it is a **conflict** and is
  left alone. The user can explicitly choose _Overwrite with schedule_ for those shifts.
- An event the user deleted is not re-created automatically.
- Before creating, an existing event in the same calendar with the same title and times is
  adopted instead of creating a duplicate (e.g. after reinstalling the app).
- Exporting the same shift twice is a no-op.

## Keeping events up to date

With _Keep exported shifts up to date_ on (default), `useCalendarAutoSync` runs while the employee
area is open: changed shifts are updated, cancelled shifts and shifts no longer assigned to the
employee (within the sync window) are removed. It never creates events and never touches
conflicts; those are shown on Home and on the calendar screen. With the setting off, pending
updates are shown on Home and applied manually.

## Storage

Per membership in secure storage (`meroday.calendarSync.<membershipId>`): chosen calendar,
setting and `{shiftId → eventId, calendarId, fingerprint}`. Device-only, never uploaded. Records
of shifts older than ~5 weeks are pruned; their events stay in the calendar.
_Stop tracking exported events_ clears the records without deleting events.

## Time zones

Events use the exact stored UTC instants and `timeZone: Europe/Vienna`, so overnight shifts and
shifts across DST changes keep their real length on devices in any time zone.

## Configuration

`app.json` registers the `expo-calendar` config plugin (iOS usage text) and Android
`READ_CALENDAR`/`WRITE_CALENDAR`. A new development build is required after adding the module.

## Calendar feed (web and any calendar app)

The browser cannot write to a device calendar, so employees can subscribe to a private iCal
feed instead.

- Table `calendar_feeds` holds one row per user with the SHA-256 hash of a random secret.
  The secret is returned once by `create_calendar_feed()` and cannot be read again; creating
  a new link replaces the old one, `revoke_calendar_feed()` turns it off.
- Edge Function `calendar-feed` (`GET ?t=<secret>`) is deployed **without** the JWT check
  (`--no-verify-jwt`, and `functions.calendar-feed.verify_jwt: false` in `supabase/config.jsonc`)
  because calendar apps cannot send a login. It serves the user's own released shifts from
  14 days back to 120 days ahead, cancelled shifts as `STATUS:CANCELLED`, never cached.
- UI: `CalendarFeedCard` on the calendar screen when device calendars are unavailable (web).
- Tests: `supabase/functions/_shared/calendar/deno-tests/ics.deno.ts`.
