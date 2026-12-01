import { z } from 'zod';

/**
 * Push notification preferences. Stored per user on the server
 * (public.notification_preferences) and enforced there at send time, so they apply to every
 * device. A user without a row gets the defaults below (everything on, reminder 1 h before).
 * Turning a type off only stops the push message; the in-app inbox still records changes.
 */
export const NOTIFICATION_TYPES = [
  'schedule_published',
  'shift_updated',
  'shift_cancelled',
  'shift_reminder',
  'invitation',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const REMINDER_OPTIONS = [15, 30, 60, 120, 240, 720, 1440] as const;
export type ReminderMinutes = (typeof REMINDER_OPTIONS)[number];

export interface NotificationPreferences {
  pushEnabled: boolean;
  types: Record<NotificationType, boolean>;
  reminderMinutesBefore: ReminderMinutes;
}

export const DEFAULT_PREFERENCES: NotificationPreferences = {
  pushEnabled: true,
  types: {
    schedule_published: true,
    shift_updated: true,
    shift_cancelled: true,
    shift_reminder: true,
    invitation: true,
  },
  reminderMinutesBefore: 60,
};

export const preferencesRowSchema = z.object({
  push_enabled: z.boolean(),
  schedule_published: z.boolean(),
  shift_updated: z.boolean(),
  shift_cancelled: z.boolean(),
  shift_reminder: z.boolean(),
  invitation: z.boolean(),
  reminder_minutes_before: z
    .number()
    .refine((v): v is ReminderMinutes => (REMINDER_OPTIONS as readonly number[]).includes(v)),
});
export type PreferencesRow = z.infer<typeof preferencesRowSchema>;

export function fromRow(row: unknown): NotificationPreferences {
  if (row === null || row === undefined) return DEFAULT_PREFERENCES;
  const r = preferencesRowSchema.parse(row);
  return {
    pushEnabled: r.push_enabled,
    types: {
      schedule_published: r.schedule_published,
      shift_updated: r.shift_updated,
      shift_cancelled: r.shift_cancelled,
      shift_reminder: r.shift_reminder,
      invitation: r.invitation,
    },
    reminderMinutesBefore: r.reminder_minutes_before as ReminderMinutes,
  };
}

export function toRow(p: NotificationPreferences): PreferencesRow {
  return {
    push_enabled: p.pushEnabled,
    ...p.types,
    reminder_minutes_before: p.reminderMinutesBefore,
  };
}

/** Whether a push of this type would be delivered (mirrors private.push_allowed). */
export function isPushAllowed(p: NotificationPreferences, type: string): boolean {
  if (!p.pushEnabled) return false;
  return (NOTIFICATION_TYPES as readonly string[]).includes(type)
    ? p.types[type as NotificationType]
    : false;
}
