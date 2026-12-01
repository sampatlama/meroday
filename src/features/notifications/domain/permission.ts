/**
 * Notification permission, normalized across iOS and Android.
 *
 * When to ask: never on app start. The app first explains the value in its own UI (the
 * card on the employee home or the notification settings screen) and only shows the system
 * dialog when the user taps "Turn on". Once the system says it cannot ask again, the only
 * path is the system settings.
 */
export type PushPermission =
  | { status: 'granted'; provisional: boolean }
  /** Not asked yet. */
  | { status: 'undetermined' }
  /** Denied; `canAskAgain` false means only the system settings can change it. */
  | { status: 'denied'; canAskAgain: boolean }
  /** No push on this platform/build (web, simulator without push, Expo Go on Android). */
  | { status: 'unavailable' };

/** Shape of `NotificationPermissionsStatus` that we rely on. */
export interface RawPermissionResponse {
  status: 'granted' | 'denied' | 'undetermined';
  granted: boolean;
  canAskAgain: boolean;
  ios?: { status?: number } | null;
}

/** iOS authorization status values (expo-notifications IosAuthorizationStatus). */
const IOS = { NOT_DETERMINED: 0, DENIED: 1, AUTHORIZED: 2, PROVISIONAL: 3, EPHEMERAL: 4 } as const;

export function toPushPermission(response: RawPermissionResponse): PushPermission {
  // On iOS the docs recommend the iOS-specific status over the root one.
  const ios = response.ios?.status;
  if (ios !== undefined && ios !== null) {
    if (ios === IOS.AUTHORIZED || ios === IOS.EPHEMERAL)
      return { status: 'granted', provisional: false };
    if (ios === IOS.PROVISIONAL) return { status: 'granted', provisional: true };
    if (ios === IOS.NOT_DETERMINED) return { status: 'undetermined' };
    return { status: 'denied', canAskAgain: response.canAskAgain };
  }
  if (response.granted || response.status === 'granted') {
    return { status: 'granted', provisional: false };
  }
  if (response.status === 'undetermined') return { status: 'undetermined' };
  return { status: 'denied', canAskAgain: response.canAskAgain };
}

export type PermissionAction = 'none' | 'request' | 'openSettings';

/** What the "Turn on notifications" button should do. */
export function permissionAction(permission: PushPermission): PermissionAction {
  switch (permission.status) {
    case 'granted':
    case 'unavailable':
      return 'none';
    case 'undetermined':
      return 'request';
    case 'denied':
      return permission.canAskAgain ? 'request' : 'openSettings';
  }
}

/**
 * Whether to show the in-app explainer card (the soft prompt) on the home screen.
 * Shown while notifications are off and could be turned on, unless dismissed.
 */
export function shouldShowPermissionCard(permission: PushPermission, dismissed: boolean): boolean {
  if (dismissed) return false;
  return permissionAction(permission) !== 'none';
}
