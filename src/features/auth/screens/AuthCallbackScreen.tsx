import { Redirect, router } from 'expo-router';

import { Button, ErrorState, LoadingState } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';

import { AuthLayout } from '../components/AuthLayout';
import { useAuthRedirect } from '../hooks/useAuthRedirect';

/** Opened from the sign-up confirmation email. */
export function AuthCallbackScreen() {
  const { t } = useTranslation();
  const redirect = useAuthRedirect();

  if (redirect.isSuccess) return <Redirect href="/" />;

  if (redirect.isError) {
    return (
      <AuthLayout title={t('auth.linkInvalidTitle')}>
        <ErrorState title={t('auth.linkInvalidTitle')} message={t(errorKey(redirect.error))} />
        <Button
          label={t('auth.backToSignIn')}
          variant="secondary"
          fullWidth
          onPress={() => router.replace('/sign-in')}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t('auth.signingIn')}>
      <LoadingState message={t('auth.signingIn')} />
    </AuthLayout>
  );
}
