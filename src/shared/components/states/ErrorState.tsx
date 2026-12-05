import { StyleSheet, View } from 'react-native';

import { useTranslation } from '@/shared/i18n';
import { colors, radius, shadows, spacing } from '@/shared/theme';

import { AppText } from '../AppText';
import { Button } from '../Button';
import { Icon } from '../Icon';

export interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  retrying?: boolean;
  testID?: string;
}

/** Shown when loading fails. Defaults to a generic, translated message. */
export function ErrorState({ title, message, onRetry, retrying = false, testID }: ErrorStateProps) {
  const { t } = useTranslation();
  return (
    <View testID={testID} style={styles.container} accessibilityRole="alert">
      <View style={styles.iconWrap}>
        <Icon name="alert-circle-outline" size={24} color={colors.danger} />
      </View>
      <View style={styles.text}>
        <AppText variant="subheading" align="center">
          {title ?? t('states.errorTitle')}
        </AppText>
        <AppText tone="muted" align="center">
          {message ?? t('states.errorMessage')}
        </AppText>
      </View>
      {onRetry ? (
        <Button
          label={t('common.retry')}
          icon="refresh"
          variant="secondary"
          onPress={onRetry}
          loading={retrying}
          style={styles.action}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Buttons default to alignSelf: flex-start; states center their action.
  action: {
    alignSelf: 'center',
  },
  container: {
    alignItems: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.lg,
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    gap: spacing.xs,
    maxWidth: 360,
  },
});
