import { z } from 'zod';
import { create } from 'zustand';

import { persistedValue } from '@/shared/lib/persistedValue';

import type { ExportRecord } from '../domain/types';

/**
 * Device-only memory of the calendar export: the chosen calendar and, for every exported
 * shift, the id of the device event Meroday created. Stored per membership (user + business)
 * and never uploaded. Without it Meroday cannot update or remove its own events, so it is
 * written after every sync.
 */

const recordSchema = z.object({
  shiftId: z.string(),
  eventId: z.string(),
  calendarId: z.string(),
  shiftStartsAt: z.string(),
  fingerprint: z.string(),
  exportedAt: z.string(),
});

const stateSchema = z.object({
  version: z.literal(1),
  calendarId: z.string().nullable(),
  autoUpdate: z.boolean().default(true),
  records: z.record(z.string(), recordSchema),
});

type Persisted = z.infer<typeof stateSchema>;

const storageKey = (scope: string) => `meroday.calendarSync.${scope}`;

export function parsePersisted(raw: string | null): Persisted {
  const empty: Persisted = { version: 1, calendarId: null, autoUpdate: true, records: {} };
  if (!raw) return empty;
  try {
    const parsed = stateSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : empty;
  } catch {
    return empty;
  }
}

interface CalendarSyncState {
  /** Membership id the state belongs to; null until hydrated. */
  scope: string | null;
  calendarId: string | null;
  /** Update/remove exported events automatically when the schedule changes. */
  autoUpdate: boolean;
  records: Record<string, ExportRecord>;
  /** Shifts whose events the user edited in the calendar app (from the last sync; not persisted). */
  conflictShiftIds: string[];
  setConflicts: (shiftIds: string[]) => void;
  hydrate: (scope: string) => Promise<void>;
  setCalendar: (calendarId: string | null) => Promise<void>;
  setRecords: (records: Record<string, ExportRecord>) => Promise<void>;
  setAutoUpdate: (autoUpdate: boolean) => Promise<void>;
  /** Forgets the calendar choice and records. Exported events stay in the calendar. */
  forget: () => Promise<void>;
}

export const useCalendarSyncStore = create<CalendarSyncState>((set, get) => {
  const save = async () => {
    const { scope, calendarId, autoUpdate, records } = get();
    if (!scope) return;
    const value: Persisted = { version: 1, calendarId, autoUpdate, records };
    await persistedValue(storageKey(scope)).save(JSON.stringify(value));
  };

  return {
    scope: null,
    calendarId: null,
    autoUpdate: true,
    records: {},
    conflictShiftIds: [],
    setConflicts: (conflictShiftIds) => set({ conflictShiftIds }),
    hydrate: async (scope) => {
      if (get().scope === scope) return;
      const stored = parsePersisted(await persistedValue(storageKey(scope)).load());
      set({
        scope,
        calendarId: stored.calendarId,
        autoUpdate: stored.autoUpdate,
        records: stored.records,
        conflictShiftIds: [],
      });
    },
    setCalendar: async (calendarId) => {
      set({ calendarId });
      await save();
    },
    setRecords: async (records) => {
      set({ records });
      await save();
    },
    setAutoUpdate: async (autoUpdate) => {
      set({ autoUpdate });
      await save();
    },
    forget: async () => {
      set({ calendarId: null, records: {}, conflictShiftIds: [] });
      await save();
    },
  };
});
