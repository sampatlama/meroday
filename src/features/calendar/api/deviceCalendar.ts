import * as Calendar from 'expo-calendar';
import { Linking, Platform } from 'react-native';

import type {
  DeviceCalendarPort,
  DeviceEvent,
  EventContent,
  WritableCalendar,
} from '../domain/types';

/**
 * The only module that talks to expo-calendar. Device calendars are native-only (no web,
 * no Expo Go); every call is wrapped so an unavailable module shows a message instead of
 * crashing.
 *
 * Full (read/write) access is requested because Meroday must read back its own events to
 * notice edits made by the user and to avoid duplicates. Personal events are never changed.
 */

export type CalendarAccess =
  | { status: 'granted' }
  /** Not asked yet. */
  | { status: 'undetermined' }
  /** Denied; `canAskAgain` false means only the system settings can change it. */
  | { status: 'denied'; canAskAgain: boolean }
  /** No device calendar on this platform/build (web, Expo Go). */
  | { status: 'unavailable' };

const available = () => Platform.OS === 'ios' || Platform.OS === 'android';

function toAccess(response: Calendar.PermissionResponse): CalendarAccess {
  if (response.granted) return { status: 'granted' };
  if (response.status === 'undetermined') return { status: 'undetermined' };
  return { status: 'denied', canAskAgain: response.canAskAgain };
}

export async function getCalendarAccess(): Promise<CalendarAccess> {
  if (!available()) return { status: 'unavailable' };
  try {
    return toAccess(await Calendar.getCalendarPermissions());
  } catch {
    return { status: 'unavailable' };
  }
}

export async function requestCalendarAccess(): Promise<CalendarAccess> {
  if (!available()) return { status: 'unavailable' };
  try {
    return toAccess(await Calendar.requestCalendarPermissions());
  } catch {
    return { status: 'unavailable' };
  }
}

export function openSystemSettings(): Promise<void> {
  return Linking.openSettings();
}

/** Event calendars the user can write to, primary/default first. */
export async function listWritableCalendars(): Promise<WritableCalendar[]> {
  const calendars = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
  let defaultId: string | null = null;
  if (Platform.OS === 'ios') {
    try {
      defaultId = Calendar.getDefaultCalendarSync().id;
    } catch {
      defaultId = null;
    }
  }
  return calendars
    .filter((c) => c.allowsModifications)
    .map((c) => ({
      id: c.id,
      title: c.title,
      sourceName: c.source?.name ?? '',
      color: c.color ?? null,
      isPrimary: Boolean(c.isPrimary) || c.id === defaultId,
    }))
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.title.localeCompare(b.title));
}

function toDeviceEvent(event: Calendar.ExpoCalendarEvent): DeviceEvent {
  return {
    id: event.id,
    calendarId: event.calendarId,
    title: event.title,
    startDate: event.startDate,
    endDate: event.endDate,
    location: event.location,
    notes: event.notes ?? null,
  };
}

function eventDetails(content: EventContent) {
  return {
    title: content.title,
    startDate: new Date(content.startDate),
    endDate: new Date(content.endDate),
    timeZone: content.timeZone,
    location: content.location,
    notes: content.notes,
    allDay: false,
  };
}

export const expoCalendarPort: DeviceCalendarPort = {
  async getEvent(eventId) {
    try {
      return toDeviceEvent(await Calendar.ExpoCalendarEvent.get(eventId));
    } catch {
      // expo-calendar throws when the id does not exist (deleted in the calendar app).
      return null;
    }
  },
  async createEvent(calendarId, content) {
    const calendar = await Calendar.ExpoCalendar.get(calendarId);
    const event = await calendar.createEvent(eventDetails(content));
    return event.id;
  },
  async updateEvent(eventId, content) {
    const event = await Calendar.ExpoCalendarEvent.get(eventId);
    await event.update(eventDetails(content));
  },
  async deleteEvent(eventId) {
    const event = await Calendar.ExpoCalendarEvent.get(eventId);
    await event.delete();
  },
  async findEvents(calendarId, from, to) {
    const events = await Calendar.listEvents([calendarId], from, to);
    return events.map(toDeviceEvent);
  },
};
