import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useSignOut } from '@/features/auth/hooks/useSignOut';
import { InviteLinkForm } from '@/features/invitations/components/InviteLinkForm';
import { AppText, Button, Card, Icon, Screen, ScreenHeader } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { colors, spacing } from '@/shared/theme';

/** Signed in, but not a member of any business yet. */
export function OnboardingWelcomeScreen() {
  const { t } = useTranslation();
  const signOut = useSignOut();

  return (
    <Screen edges={['top', 'bottom']} testID="screen-onboarding-welcome">
      <ScreenHeader
        title={t('onboarding.welcomeTitle')}
        subtitle={t('onboarding.welcomeSubtitle')}
      />

      <Card
        onPress={() => router.push('/onboarding/business')}
        accessibilityLabel={t('onboarding.createTitle')}
        testID="onboarding-create"
      >
        <View style={styles.option}>
          <Icon name="storefront-outline" size={28} color={colors.accent} />
          <View style={styles.text}>
            <AppText variant="subheading">{t('onboarding.createTitle')}</AppText>
            <AppText tone="secondary">{t('onboarding.createBody')}</AppText>
          </View>
          <Icon name="chevron-forward" size={20} color={colors.textMuted} />
        </View>
      </Card>

      <Card>
        <View style={styles.join}>
          <AppText variant="subheading">{t('onboarding.joinTitle')}</AppText>
          <AppText tone="secondary">{t('onboarding.joinBody')}</AppText>
          <InviteLinkForm />
        </View>
      </Card>

      <Button
        label={t('profile.signOut')}
        variant="ghost"
        icon="log-out-outline"
        onPress={() => signOut.mutate()}
        loading={signOut.isPending}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  text: {
    flex: 1,
    gap: spacing.xs,
  },
  join: {
    gap: spacing.md,
  },
});
