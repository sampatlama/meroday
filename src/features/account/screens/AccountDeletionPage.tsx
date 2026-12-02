import { router } from 'expo-router';
import { useState } from 'react';

import { AuthLayout } from '@/features/auth/components/AuthLayout';
import { useSessionStore } from '@/features/auth/store/sessionStore';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  LoadingState,
  SupportContact,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';

import { DeleteAccountPanel } from '../components/DeleteAccountPanel';

/**
 * Public page at `/delete-account` (web app), the URL given to Google Play. Signed-in users
 * delete their account right here; everyone else sees how to sign in and delete, or whom to
 * contact when they cannot sign in any more.
 */
export function AccountDeletionPage() {
  const { t } = useTranslation();
  const status = useSessionStore((s) => s.status);
  const email = useSessionStore((s) => s.session?.user.email ?? '');
  const [deleted, setDeleted] = useState(false);

  if (deleted) {
    return (
      <AuthLayout title={t('account.deletedTitle')} testID="screen-account-deleted">
        <EmptyState
          icon="checkmark-circle-outline"
          title={t('account.deletedTitle')}
          message={t('account.deletedMessage')}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t('account.webTitle')} testID="screen-delete-account">
      <AppText tone="secondary">{t('account.webIntro')}</AppText>
      {status === 'initializing' ? (
        <LoadingState />
      ) : status === 'signedIn' ? (
        <DeleteAccountPanel email={email} onDeleted={() => setDeleted(true)} />
      ) : (
        <Card padding="lg">
          <AppText tone="secondary">{t('account.webSteps')}</AppText>
          <AppText variant="caption" tone="secondary">
            {t('account.deletedList')}
          </AppText>
          <AppText variant="caption" tone="secondary">
            {t('account.keptList')}
          </AppText>
          <Button
            testID="delete-account-sign-in"
            label={t('account.webSignIn')}
            fullWidth
            onPress={() => router.push('/sign-in')}
          />
          <SupportContact
            testID="delete-account-support"
            message={t('account.webContact')}
            subject={t('support.subjectDeletion')}
          />
        </Card>
      )}
    </AuthLayout>
  );
}
