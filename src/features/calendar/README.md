# Calendar

Employee export of published shifts to a device calendar (Expo Calendar, native only).

- `domain/` – event content, fingerprints, `planSync` / `executeSync` (pure, fully tested)
- `api/deviceCalendar.ts` – the only module that calls expo-calendar
- `store/` – device-local shift → event id records, chosen calendar, auto-update setting
- `hooks/` – `useCalendarSync` (screen state) and `useCalendarAutoSync` (mounted in the employee tabs)
- `screens/CalendarSyncScreen.tsx` – permission, calendar choice, selection, preview, conflicts

See [docs/CALENDAR.md](../../../docs/CALENDAR.md).
