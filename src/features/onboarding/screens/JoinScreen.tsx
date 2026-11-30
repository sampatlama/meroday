import { router } from 'expo-router';

import { AuthLayout } from '@/features/auth/components/AuthLayout';
import { InviteLinkForm } from '@/features/invitations/components/InviteLinkForm';
import { Button } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';

/** Public: open an invitation by pasting its link (for users who received it elsewhere). */
export function JoinScreen() {
  const { t } = useTranslation();
  return (
    <AuthLayout
      testID="screen-join"
      title={t('onboarding.joinTitle')}
      subtitle={t('onboarding.joinBody')}
      footer={<Button label={t('onboarding.back')} variant="ghost" onPress={() => router.back()} />}
    >
      <InviteLinkForm />
    </AuthLayout>
  );
}
