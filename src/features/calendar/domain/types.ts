/**
 * Calendar export types. Meroday only ever touches device events it created itself and
 * remembers by id; personal events are never read for editing, changed or deleted.
 */

/** What Meroday writes into a device calendar event. Dates are UTC ISO strings. */
export interface EventContent {
  title: string;
  startDate: string;
  endDate: string;
  location: string;
  notes: string;
  timeZone: string;
}

/** A device event as read back from the calendar (only the fields we compare). */
export interface DeviceEvent {
  id: string;
  calendarId: string;
  title: string;
  startDate: string | Date;
  endDate: string | Date;
  location: string | null;
  notes: string | null;
}

/** Local record of one exported shift (stored on the device only). */
export interface ExportRecord {
  shiftId: string;
  eventId: string;
  calendarId: string;
  /** Shift start when last written; used to decide which records a sync window covers. */
  shiftStartsAt: string;
  /** Fingerprint of the content Meroday last wrote; detects edits made in the calendar app. */
  fingerprint: string;
  exportedAt: string;
}

/** Minimal device-calendar operations, implemented with expo-calendar (and fakes in tests). */
export interface DeviceCalendarPort {
  /** Null when the event no longer exists (e.g. deleted by the user). */
  getEvent(eventId: string): Promise<DeviceEvent | null>;
  createEvent(calendarId: string, content: EventContent): Promise<string>;
  updateEvent(eventId: string, content: EventContent): Promise<void>;
  deleteEvent(eventId: string): Promise<void>;
  /** Events in a calendar overlapping [from, to); used to avoid duplicates. */
  findEvents(calendarId: string, from: Date, to: Date): Promise<DeviceEvent[]>;
}

export interface WritableCalendar {
  id: string;
  title: string;
  sourceName: string;
  color: string | null;
  isPrimary: boolean;
}
