import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Linking, Platform } from 'react-native';

import { persistedValue } from '@/shared/lib/persistedValue';

import { toPushPermission, type PushPermission } from '../domain/permission';
import { isExpoPushToken, parseRecord, type RegistrationRecord } from '../domain/registration';

/**
 * The only module that talks to expo-notifications. Push needs a development or production
 * build on a real device (not web, not the iOS simulator without push, not Expo Go on
 * Android); everything here degrades to "unavailable" instead of throwing.
 */

const isNative = () => Platform.OS === 'ios' || Platform.OS === 'android';

/** Android channels; ids must match CHANNEL in supabase/functions/_shared/push/messages.ts. */
export const ANDROID_CHANNELS = {
  schedule: { name: 'Dienstplan / Schedule', importance: AndroidImportance.DEFAULT },
  reminders: { name: 'Erinnerungen / Reminders', importance: AndroidImportance.HIGH },
  general: { name: 'Allgemein / General', importance: AndroidImportance.DEFAULT },
} as const;

let channelsReady: Promise<void> | null = null;

/** Android 13+ only shows the permission dialog once a channel exists. Idempotent. */
export function ensureAndroidChannels(): Promise<void> {
  if (Platform.OS !== 'android') return Promise.resolve();
  channelsReady ??= Promise.all(
    Object.entries(ANDROID_CHANNELS).map(([id, c]) =>
      Notifications.setNotificationChannelAsync(id, { name: c.name, importance: c.importance }),
    ),
  )
    .then(() => undefined)
    .catch(() => {
      channelsReady = null;
    });
  return channelsReady;
}

/** Foreground presentation: show banners and list entries for our generic messages. */
export function configureForegroundHandling(): void {
  if (!isNative()) return;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // Module unavailable (e.g. tests or Expo Go limitations).
  }
}

export async function getPushPermission(): Promise<PushPermission> {
  if (!isNative() || !Device.isDevice) return { status: 'unavailable' };
  try {
    return toPushPermission(await Notifications.getPermissionsAsync());
  } catch {
    return { status: 'unavailable' };
  }
}

/** Shows the system dialog. Only call from an explicit user action. */
export async function requestPushPermission(): Promise<PushPermission> {
  if (!isNative() || !Device.isDevice) return { status: 'unavailable' };
  try {
    await ensureAndroidChannels();
    return toPushPermission(
      await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: false, allowSound: true },
      }),
    );
  } catch {
    return { status: 'unavailable' };
  }
}

export function openSystemSettings(): Promise<void> {
  return Linking.openSettings();
}

function projectId(): string | null {
  const id =
    (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
    Constants.easConfig?.projectId;
  return typeof id === 'string' && id.length > 0 ? id : null;
}

/** The Expo push token of this device, or null when push is not possible right now. */
export async function getExpoPushToken(): Promise<string | null> {
  const id = projectId();
  if (!isNative() || !Device.isDevice || !id) return null;
  try {
    await ensureAndroidChannels();
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    return isExpoPushToken(data) ? data : null;
  } catch {
    // Network failure or missing push credentials: try again on the next app start.
    return null;
  }
}

/** Calls `onChange` when the OS rotates the device token (the Expo token must be refreshed). */
export function onPushTokenChange(onChange: () => void): () => void {
  if (!isNative()) return () => {};
  try {
    const sub = Notifications.addPushTokenListener(() => onChange());
    return () => sub.remove();
  } catch {
    return () => {};
  }
}

/** `data` of tapped notifications (including the one that launched the app). */
export function onNotificationTapped(onTap: (data: unknown) => void): () => void {
  if (!isNative()) return () => {};
  try {
    const last = Notifications.getLastNotificationResponse();
    if (last) {
      onTap(last.notification.request.content.data);
      Notifications.clearLastNotificationResponse();
    }
    const sub = Notifications.addNotificationResponseReceivedListener((response) =>
      onTap(response.notification.request.content.data),
    );
    return () => sub.remove();
  } catch {
    return () => {};
  }
}

// ---------------------------------------------------------------------------
// Installation id and last registration (secure storage)
// ---------------------------------------------------------------------------

const installationStore = persistedValue('meroday.push.installationId');
const registrationStore = persistedValue('meroday.push.registration');

/** A random id for this app installation, created once and kept in secure storage. */
export async function getInstallationId(): Promise<string> {
  const existing = await installationStore.load();
  if (existing) return existing;
  const id = Crypto.randomUUID();
  await installationStore.save(id);
  return id;
}

export async function loadRegistration(): Promise<RegistrationRecord | null> {
  return parseRecord(await registrationStore.load());
}

export function saveRegistration(record: RegistrationRecord | null): Promise<void> {
  return registrationStore.save(record ? JSON.stringify(record) : null);
}

export const platformName = (): 'ios' | 'android' | null =>
  Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : null;

export const appVersion = (): string | null => Constants.expoConfig?.version ?? null;
