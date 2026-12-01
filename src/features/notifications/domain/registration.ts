/**
 * Decides when this installation must (re)register its push token with the server.
 *
 * The last successful registration is remembered in secure storage. We register again when
 * the user or token changed, or after a week (so `last_registered_at` stays fresh and the
 * server's 270-day cleanup never removes an active device).
 */
export interface RegistrationRecord {
  userId: string;
  token: string;
  /** Epoch milliseconds of the last successful registration. */
  at: number;
}

export const REFRESH_AFTER_MS = 7 * 24 * 3600 * 1000;

export function needsRegistration(
  last: RegistrationRecord | null,
  current: { userId: string; token: string },
  now: number,
): boolean {
  if (!last) return true;
  if (last.userId !== current.userId || last.token !== current.token) return true;
  return now - last.at >= REFRESH_AFTER_MS || now < last.at;
}

export function parseRecord(raw: string | null): RegistrationRecord | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<RegistrationRecord>;
    if (
      typeof value.userId === 'string' &&
      typeof value.token === 'string' &&
      typeof value.at === 'number'
    ) {
      return { userId: value.userId, token: value.token, at: value.at };
    }
  } catch {
    // fall through
  }
  return null;
}

const EXPO_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$/;

/** Same rule as the database check constraint. */
export const isExpoPushToken = (token: string) => EXPO_TOKEN.test(token);
