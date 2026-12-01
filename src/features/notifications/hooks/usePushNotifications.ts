import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { useSessionStore } from '@/features/auth/store/sessionStore';
import { useActiveBusinessStore } from '@/features/businesses/store/activeBusinessStore';
import { persistedValue } from '@/shared/lib/persistedValue';
import { requireSupabase, supabase, type AppSupabaseClient } from '@/shared/lib/supabase';

import {
  appVersion,
  configureForegroundHandling,
  getExpoPushToken,
  getInstallationId,
  getPushPermission,
  loadRegistration,
  onNotificationTapped,
  onPushTokenChange,
  openSystemSettings,
  platformName,
  requestPushPermission,
  saveRegistration,
} from '../api/devicePush';
import {
  fetchInboxEntry,
  fetchPreferences,
  markRead,
  registerDevice,
  savePreferences,
  unregisterDevice,
} from '../api/notificationApi';
import { permissionAction, shouldShowPermissionCard } from '../domain/permission';
import type { NotificationPreferences } from '../domain/preferences';
import { needsRegistration } from '../domain/registration';
import { parsePushData, targetFor } from '../domain/routing';

const permissionKey = ['pushPermission'] as const;
const preferencesKey = (userId: string | null) => ['notificationPreferences', userId] as const;

// ---------------------------------------------------------------------------
// Permission
// ---------------------------------------------------------------------------

export function usePushPermission() {
  const queryClient = useQueryClient();
  const permission = useQuery({
    queryKey: permissionKey,
    queryFn: getPushPermission,
    staleTime: 0,
  });

  // The user may change the permission in the system settings while we are in background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void queryClient.invalidateQueries({ queryKey: permissionKey });
    });
    return () => sub.remove();
  }, [queryClient]);

  const request = useMutation({
    mutationFn: requestPushPermission,
    onSuccess: (result) => {
      queryClient.setQueryData(permissionKey, result);
      if (result.status === 'granted') void registerThisDevice();
    },
  });

  const current = permission.data ?? { status: 'unavailable' as const };
  const action = permissionAction(current);

  /** Explicit user action: show the system dialog, or open settings if it cannot be shown. */
  const enable = useCallback(() => {
    if (action === 'request') request.mutate();
    else if (action === 'openSettings') void openSystemSettings();
  }, [action, request]);

  return {
    permission: current,
    isLoading: permission.isPending,
    action,
    enable,
    requesting: request.isPending,
  };
}

// ---------------------------------------------------------------------------
// Soft-prompt card (dismissal is remembered on this device)
// ---------------------------------------------------------------------------

const dismissedStore = persistedValue('meroday.push.cardDismissed');

const usePromptCardStore = create<{
  /** null until loaded from storage (the card stays hidden until then). */
  dismissed: boolean | null;
  hydrate: () => void;
  dismiss: () => void;
}>((set, get) => ({
  dismissed: null,
  hydrate: () => {
    if (get().dismissed !== null) return;
    void dismissedStore.load().then((v) => {
      if (get().dismissed === null) set({ dismissed: v === '1' });
    });
  },
  dismiss: () => {
    set({ dismissed: true });
    void dismissedStore.save('1');
  },
}));

export function usePermissionCard() {
  const { permission, enable, action, requesting } = usePushPermission();
  const dismissed = usePromptCardStore((s) => s.dismissed);
  const dismiss = usePromptCardStore((s) => s.dismiss);
  const hydrate = usePromptCardStore((s) => s.hydrate);
  useEffect(hydrate, [hydrate]);
  return {
    visible: dismissed !== null && shouldShowPermissionCard(permission, dismissed),
    action,
    enable,
    dismiss,
    requesting,
  };
}

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

let registering: Promise<void> | null = null;

/**
 * Registers this installation's token for the signed-in user when needed. Safe to call
 * often: it skips the network unless the user/token changed or a week has passed.
 */
export function registerThisDevice(options: { force?: boolean } = {}): Promise<void> {
  registering ??= (async () => {
    try {
      const client = supabase;
      const userId = useSessionStore.getState().session?.user.id;
      const platform = platformName();
      if (!client || !userId || !platform) return;
      if ((await getPushPermission()).status !== 'granted') return;
      const token = await getExpoPushToken();
      if (!token) return;
      const last = await loadRegistration();
      if (!options.force && !needsRegistration(last, { userId, token }, Date.now())) return;
      const installationId = await getInstallationId();
      await registerDevice(client, { installationId, token, platform, appVersion: appVersion() });
      await saveRegistration({ userId, token, at: Date.now() });
    } catch {
      // Best effort; retried on the next start or foreground.
    } finally {
      registering = null;
    }
  })();
  return registering;
}

/**
 * Removes this installation from the signed-in user's devices. Call BEFORE signing out
 * (the RPC needs the session). Never throws: sign-out must always succeed.
 */
export async function unregisterThisDevice(client: AppSupabaseClient): Promise<void> {
  try {
    const last = await loadRegistration();
    if (!last) return;
    await unregisterDevice(client, await getInstallationId());
  } catch {
    // If this fails the server moves the installation on the next sign-in, and tokens that
    // stop working are removed via Expo receipts.
  } finally {
    await saveRegistration(null);
  }
}

// ---------------------------------------------------------------------------
// App-wide bridge: registration, token rotation, taps
// ---------------------------------------------------------------------------

async function openFromPush(data: unknown): Promise<void> {
  const push = parsePushData(data);
  if (!push || !supabase) return;
  try {
    const entry = await fetchInboxEntry(supabase, push.notificationId);
    if (!entry) {
      router.navigate('/');
      return;
    }
    void markRead(supabase, entry.id).catch(() => {});
    const preferred = useActiveBusinessStore.getState();
    if (entry.type !== 'invitation' && preferred.preferredBusinessId !== entry.businessId) {
      preferred.setPreferredBusiness(entry.businessId);
    }
    const target = targetFor(entry.type, entry.data);
    if (target.pathname === '/shift/[id]')
      router.navigate({ pathname: '/shift/[id]', params: target.params });
    else router.navigate(target.pathname);
  } catch {
    router.navigate('/');
  }
}

/** Mount once in the root layout. */
export function usePushNotificationsBridge(): void {
  const userId = useSessionStore((s) => s.session?.user.id ?? null);

  useEffect(() => {
    configureForegroundHandling();
  }, []);

  useEffect(() => {
    if (!userId) return;
    void registerThisDevice();
    const offRotate = onPushTokenChange(() => void registerThisDevice({ force: true }));
    const offTap = onNotificationTapped((data) => void openFromPush(data));
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void registerThisDevice();
    });
    return () => {
      offRotate();
      offTap();
      sub.remove();
    };
  }, [userId]);
}

// ---------------------------------------------------------------------------
// Preferences
// ---------------------------------------------------------------------------

export function useNotificationPreferences() {
  const queryClient = useQueryClient();
  const userId = useSessionStore((s) => s.session?.user.id ?? null);
  const key = preferencesKey(userId);

  const query = useQuery({
    queryKey: key,
    queryFn: () => fetchPreferences(requireSupabase()),
    enabled: userId !== null,
  });

  const save = useMutation({
    mutationFn: (next: NotificationPreferences) =>
      savePreferences(requireSupabase(), userId!, next),
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<NotificationPreferences>(key);
      queryClient.setQueryData(key, next);
      return { previous };
    },
    onError: (_error, _next, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSuccess: (saved) => queryClient.setQueryData(key, saved),
  });

  return { preferences: query, save };
}
