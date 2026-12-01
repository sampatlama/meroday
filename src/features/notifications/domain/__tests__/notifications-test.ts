import {
  permissionAction,
  shouldShowPermissionCard,
  toPushPermission,
  type PushPermission,
} from '../permission';
import {
  DEFAULT_PREFERENCES,
  fromRow,
  isPushAllowed,
  NOTIFICATION_TYPES,
  toRow,
} from '../preferences';
import { isExpoPushToken, needsRegistration, parseRecord, REFRESH_AFTER_MS } from '../registration';
import { parsePushData, targetFor } from '../routing';

const SHIFT = '6f1c2f0e-2f62-4a59-9c0e-6d2d3c0a1b22';
const NOTIF = '0b0f6c1e-7c1f-4d55-9a55-2a1f4f8f0a11';

describe('toPushPermission', () => {
  it('maps Android responses', () => {
    expect(toPushPermission({ status: 'granted', granted: true, canAskAgain: true })).toEqual({
      status: 'granted',
      provisional: false,
    });
    expect(toPushPermission({ status: 'undetermined', granted: false, canAskAgain: true })).toEqual(
      { status: 'undetermined' },
    );
    expect(toPushPermission({ status: 'denied', granted: false, canAskAgain: false })).toEqual({
      status: 'denied',
      canAskAgain: false,
    });
  });

  it('prefers the iOS status, including provisional authorization', () => {
    const base = { status: 'granted' as const, granted: true, canAskAgain: true };
    expect(toPushPermission({ ...base, ios: { status: 3 } })).toEqual({
      status: 'granted',
      provisional: true,
    });
    expect(toPushPermission({ ...base, ios: { status: 2 } })).toEqual({
      status: 'granted',
      provisional: false,
    });
    expect(
      toPushPermission({
        status: 'denied',
        granted: false,
        canAskAgain: false,
        ios: { status: 1 },
      }),
    ).toEqual({ status: 'denied', canAskAgain: false });
    expect(
      toPushPermission({
        status: 'undetermined',
        granted: false,
        canAskAgain: true,
        ios: { status: 0 },
      }),
    ).toEqual({ status: 'undetermined' });
  });
});

describe('permission prompting', () => {
  const cases: [PushPermission, string][] = [
    [{ status: 'granted', provisional: false }, 'none'],
    [{ status: 'unavailable' }, 'none'],
    [{ status: 'undetermined' }, 'request'],
    [{ status: 'denied', canAskAgain: true }, 'request'],
    [{ status: 'denied', canAskAgain: false }, 'openSettings'],
  ];
  it.each(cases)('%j → %s', (permission, action) => {
    expect(permissionAction(permission)).toBe(action);
  });

  it('shows the explainer card only when it can help and was not dismissed', () => {
    expect(shouldShowPermissionCard({ status: 'undetermined' }, false)).toBe(true);
    expect(shouldShowPermissionCard({ status: 'undetermined' }, true)).toBe(false);
    expect(shouldShowPermissionCard({ status: 'granted', provisional: false }, false)).toBe(false);
    expect(shouldShowPermissionCard({ status: 'unavailable' }, false)).toBe(false);
  });
});

describe('preferences', () => {
  it('uses defaults when the user has no row yet', () => {
    expect(fromRow(null)).toEqual(DEFAULT_PREFERENCES);
  });

  it('round-trips through the database row', () => {
    const p = {
      ...DEFAULT_PREFERENCES,
      types: { ...DEFAULT_PREFERENCES.types, shift_updated: false },
      reminderMinutesBefore: 120 as const,
    };
    expect(fromRow(toRow(p))).toEqual(p);
  });

  it('rejects malformed rows and unsupported lead times', () => {
    expect(() => fromRow({ push_enabled: 'yes' })).toThrow();
    expect(() => fromRow({ ...toRow(DEFAULT_PREFERENCES), reminder_minutes_before: 7 })).toThrow();
  });

  it('mirrors the server rule for which pushes are sent', () => {
    for (const type of NOTIFICATION_TYPES)
      expect(isPushAllowed(DEFAULT_PREFERENCES, type)).toBe(true);
    expect(isPushAllowed({ ...DEFAULT_PREFERENCES, pushEnabled: false }, 'shift_reminder')).toBe(
      false,
    );
    expect(
      isPushAllowed(
        { ...DEFAULT_PREFERENCES, types: { ...DEFAULT_PREFERENCES.types, invitation: false } },
        'invitation',
      ),
    ).toBe(false);
    expect(isPushAllowed(DEFAULT_PREFERENCES, 'import_completed')).toBe(false);
  });
});

describe('registration', () => {
  const now = 1_800_000_000_000;
  const current = { userId: 'u1', token: 'ExponentPushToken[abcdefgh]' };

  it('registers when nothing was registered, or user/token changed', () => {
    expect(needsRegistration(null, current, now)).toBe(true);
    expect(needsRegistration({ ...current, userId: 'u2', at: now }, current, now)).toBe(true);
    expect(
      needsRegistration(
        { ...current, token: 'ExponentPushToken[zzzzzzzz]', at: now },
        current,
        now,
      ),
    ).toBe(true);
  });

  it('skips fresh identical registrations and refreshes weekly', () => {
    expect(needsRegistration({ ...current, at: now - 1000 }, current, now)).toBe(false);
    expect(needsRegistration({ ...current, at: now - REFRESH_AFTER_MS }, current, now)).toBe(true);
    // Clock moved backwards: register to be safe.
    expect(needsRegistration({ ...current, at: now + 60_000 }, current, now)).toBe(true);
  });

  it('parses stored records defensively', () => {
    expect(parseRecord(JSON.stringify({ ...current, at: now }))).toEqual({ ...current, at: now });
    expect(parseRecord('{"userId":1}')).toBeNull();
    expect(parseRecord('not json')).toBeNull();
    expect(parseRecord(null)).toBeNull();
  });

  it('validates Expo push tokens like the database does', () => {
    expect(isExpoPushToken('ExponentPushToken[abcdefgh]')).toBe(true);
    expect(isExpoPushToken('ExpoPushToken[abc_def-123]')).toBe(true);
    expect(isExpoPushToken('ExponentPushToken[short]')).toBe(false);
    expect(isExpoPushToken('fcm-device-token')).toBe(false);
  });
});

describe('routing', () => {
  it('accepts only well-formed push data', () => {
    expect(parsePushData({ notificationId: NOTIF, type: 'shift_updated' })).toEqual({
      notificationId: NOTIF,
      type: 'shift_updated',
    });
    expect(parsePushData({ notificationId: 'x', type: 'shift_updated' })).toBeNull();
    expect(parsePushData(null)).toBeNull();
  });

  it('opens the shift for updates and reminders', () => {
    expect(targetFor('shift_updated', { shift_id: SHIFT })).toEqual({
      pathname: '/shift/[id]',
      params: { id: SHIFT },
    });
    expect(targetFor('shift_reminder', { shift_id: SHIFT })).toEqual({
      pathname: '/shift/[id]',
      params: { id: SHIFT },
    });
  });

  it('falls back safely for missing or unexpected data', () => {
    expect(targetFor('shift_updated', { shift_id: '../evil' })).toEqual({
      pathname: '/employee/shifts',
    });
    expect(targetFor('shift_cancelled', { shift_id: SHIFT })).toEqual({
      pathname: '/employee/home',
    });
    expect(targetFor('schedule_published', {})).toEqual({ pathname: '/employee/shifts' });
    expect(targetFor('invitation', null)).toEqual({ pathname: '/' });
  });
});
