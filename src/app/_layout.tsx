import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useAppAccess } from '@/features/auth/hooks/useAppAccess';
import { initializeAuth, useSessionStore } from '@/features/auth/store/sessionStore';
import { useActiveBusinessStore } from '@/features/businesses/store/activeBusinessStore';
import { usePendingInviteStore } from '@/features/invitations/store/pendingInviteStore';
import { usePushNotificationsBridge } from '@/features/notifications';
import { useProfileLocaleSync } from '@/features/profile';
import { ErrorState, Screen } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { initMonitoring, setMonitoringUser, wrapRoot } from '@/shared/lib/monitoring';
import { createQueryClient } from '@/shared/lib/queryClient';
import { supabase } from '@/shared/lib/supabase';
import { colors, injectWebStyles, typography } from '@/shared/theme';

// Must run before the first render so startup crashes are reported.
initMonitoring();
// Browser-only polish (focus ring, transitions); a no-op on iOS and Android.
injectWebStyles();

function RootLayout() {
  const [queryClient] = useState(createQueryClient);
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });

  useEffect(
    () => useSessionStore.subscribe((state) => setMonitoringUser(state.session?.user.id ?? null)),
    [],
  );

  useEffect(() => {
    void useActiveBusinessStore.getState().hydrate();
    void usePendingInviteStore.getState().hydrate();
    if (!supabase) return;
    // Restores the persisted session and keeps the store in sync with Supabase Auth.
    return initializeAuth(supabase);
  }, []);

  // Wait for the fonts so text never flashes in the system font; fall through on a load error.
  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <RootNavigator />
      </QueryClientProvider>
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}

export default wrapRoot(RootLayout);

/**
 * Which areas are reachable is derived from `useAppAccess`, i.e. from the session and the
 * memberships returned by the server under RLS. When a guard turns false, Expo Router
 * leaves the area and the entry route (`index`) redirects to the right place.
 * These guards only choose UI; every data access is authorized again by the database.
 */
function RootNavigator() {
  const { t } = useTranslation();
  const access = useAppAccess();
  // Push registration for the signed-in user, token rotation and notification taps.
  usePushNotificationsBridge();
  // The language stored on the profile follows the user across devices.
  useProfileLocaleSync();

  if (access.kind === 'config') {
    return (
      <Screen centered edges={['top', 'bottom']}>
        <ErrorState title={t('errors.configTitle')} message={t('errors.configMessage')} />
      </Screen>
    );
  }

  const signedOut = access.kind === 'signedOut';
  const onboarding = access.kind === 'noBusiness' || access.kind === 'needsLocation';
  const manager = access.kind === 'ready' && access.experience === 'manager';
  const employee = access.kind === 'ready' && access.experience === 'employee';

  const modalHeader = (title: string) => ({
    headerShown: true,
    title,
    headerTintColor: colors.textSecondary,
    headerTitleStyle: {
      color: colors.textPrimary,
      fontFamily: typography.subheading.fontFamily,
      fontSize: typography.subheading.fontSize,
    },
    headerStyle: { backgroundColor: colors.background },
    headerShadowVisible: false,
  });

  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
    >
      <Stack.Screen name="index" />

      <Stack.Protected guard={signedOut}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="join" />
      </Stack.Protected>

      <Stack.Protected guard={onboarding}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>

      <Stack.Protected guard={manager}>
        <Stack.Screen name="manager" />
        <Stack.Screen
          name="invite-member"
          options={{ ...modalHeader(t('invitations.inviteTitle')), presentation: 'modal' }}
        />
        <Stack.Screen name="invite-qr" options={modalHeader(t('invitations.qrTitle'))} />
        <Stack.Screen name="invitations" options={modalHeader(t('invitations.allTitle'))} />
        <Stack.Screen name="locations" options={modalHeader(t('locations.title'))} />
        <Stack.Screen name="catalog" options={modalHeader(t('catalog.title'))} />
        <Stack.Screen name="pdf-import/index" options={modalHeader(t('pdfImport.title'))} />
        <Stack.Screen name="pdf-import/[id]" options={modalHeader(t('pdfImport.reviewTitle'))} />
      </Stack.Protected>

      <Stack.Protected guard={manager || employee}>
        <Stack.Screen name="account" options={modalHeader(t('profile.account'))} />
        <Stack.Screen name="security" options={modalHeader(t('profile.security'))} />
        <Stack.Screen
          name="notification-settings"
          options={modalHeader(t('notifications.title'))}
        />
        <Stack.Screen name="live-team" options={modalHeader(t('liveTeam.title'))} />
      </Stack.Protected>

      <Stack.Protected guard={employee}>
        <Stack.Screen name="employee" />
        <Stack.Screen name="shift/[id]" options={modalHeader(t('shiftDetail.title'))} />
        <Stack.Screen name="calendar-sync" options={modalHeader(t('calendarSync.title'))} />
      </Stack.Protected>

      {/* Reachable in any state: opened from links. */}
      <Stack.Screen name="invite" />
      <Stack.Screen name="reset-password" />
      <Stack.Screen name="auth-callback" />
      <Stack.Screen name="delete-account" />

      <Stack.Protected guard={__DEV__}>
        <Stack.Screen name="dev/components" options={modalHeader('Components')} />
      </Stack.Protected>
    </Stack>
  );
}
