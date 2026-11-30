import { Redirect, type Href } from 'expo-router';

import { useAppAccess } from '@/features/auth/hooks/useAppAccess';
import { useSignOut } from '@/features/auth/hooks/useSignOut';
import { usePendingInviteStore } from '@/features/invitations/store/pendingInviteStore';
import { Button, ErrorState, LoadingState, Screen } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';

const HOME: Record<'manager' | 'employee', Href> = {
  manager: '/manager/dashboard',
  employee: '/employee/home',
};

/** Entry point: routes to sign-in, onboarding, a pending invitation or the role's home. */
export default function IndexScreen() {
  const { t } = useTranslation();
  const access = useAppAccess();
  const pendingToken = usePendingInviteStore((s) => s.token);
  const pendingHydrated = usePendingInviteStore((s) => s.hydrated);
  const signOut = useSignOut();

  if (access.kind === 'loading' || access.kind === 'config' || !pendingHydrated) {
    return <LoadingState fill />;
  }

  if (access.kind === 'error') {
    return (
      <Screen centered edges={['top', 'bottom']} testID="screen-access-error">
        <ErrorState message={t(errorKey(access.error))} onRetry={access.retry} />
        <Button label={t('profile.signOut')} variant="ghost" onPress={() => signOut.mutate()} />
      </Screen>
    );
  }

  // A signed-in user with a pending invitation link continues with it first.
  if (access.kind !== 'signedOut' && pendingToken) {
    return <Redirect href={{ pathname: '/invite', params: { token: pendingToken } }} />;
  }

  switch (access.kind) {
    case 'signedOut':
      return <Redirect href="/sign-in" />;
    case 'noBusiness':
      return <Redirect href="/onboarding" />;
    case 'needsLocation':
      return <Redirect href="/onboarding/location" />;
    case 'ready':
      return <Redirect href={HOME[access.experience]} />;
  }
}
