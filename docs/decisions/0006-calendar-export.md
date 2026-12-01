# 0006 — Employee calendar export

- **Status:** Accepted
- **Date:** 2026-12-01

## Decisions

1. **Expo Calendar object API** (`ExpoCalendar`, `ExpoCalendarEvent`) from SDK 58; the legacy
   `*Async` functions throw at runtime. All calls are wrapped in one adapter
   (`features/calendar/api/deviceCalendar.ts`) behind a `DeviceCalendarPort` so the sync logic is
   unit-tested with an in-memory calendar.
2. **Full calendar access, not write-only.** Write-only access cannot read events back, which is
   needed to detect user edits (no silent overwrites) and to avoid duplicates.
3. **Plan, preview, apply.** A pure planner computes create/update/remove actions; the user
   confirms them. Automatic updates only touch events Meroday created and the user did not edit.
4. **Device-local mapping of shift ids to event ids** in secure storage, per membership. Not
   stored on the server: event ids are device-specific and the mapping has no value elsewhere.
5. **Recent schedule changes come from `notifications`** (written by existing triggers) instead
   of a new table, mapped to typed change kinds so the app phrases them in either language.
6. **Planned hours only.** Statistics are derived from published shifts (elapsed time minus
   unpaid breaks, attributed to the start day) and labelled as planned. No payroll logic.
