import { z } from 'zod';

/**
 * Where a tapped notification leads. The push payload only carries
 * `{ notificationId, type }`; the details (shift id etc.) are loaded from the inbox row,
 * which RLS only returns to its recipient.
 */
export const pushDataSchema = z.object({
  notificationId: z.string().uuid(),
  type: z.string().min(1).max(50),
});
export type PushData = z.infer<typeof pushDataSchema>;

/** Validates untrusted notification data; returns null when it is not ours or malformed. */
export function parsePushData(data: unknown): PushData | null {
  const result = pushDataSchema.safeParse(data);
  return result.success ? result.data : null;
}

export type NotificationTarget =
  | { pathname: '/shift/[id]'; params: { id: string } }
  | { pathname: '/employee/shifts' }
  | { pathname: '/employee/home' }
  | { pathname: '/' };

const uuid = z.string().uuid();

/** The screen for an inbox row (`type` + `data` as stored in public.notifications). */
export function targetFor(type: string, data: unknown): NotificationTarget {
  const record = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const shiftId = uuid.safeParse(record.shift_id);
  switch (type) {
    case 'shift_updated':
    case 'shift_reminder':
      return shiftId.success
        ? { pathname: '/shift/[id]', params: { id: shiftId.data } }
        : { pathname: '/employee/shifts' };
    case 'shift_cancelled':
      // The shift may no longer be visible to the employee (reassigned); the home screen
      // lists the change.
      return { pathname: '/employee/home' };
    case 'schedule_published':
      return { pathname: '/employee/shifts' };
    default:
      return { pathname: '/' };
  }
}
