import { StyleSheet, View } from 'react-native';

import { useTranslation } from '@/shared/i18n';
import { colors, radius, spacing } from '@/shared/theme';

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
        <Icon name="alert-circle-outline" size={28} color={colors.danger} />
      </View>
      <View style={styles.text}>
        <AppText variant="subheading" align="center">
          {title ?? t('states.errorTitle')}
        </AppText>
        <AppText tone="secondary" align="center">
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
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: colors.dangerSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    gap: spacing.xs,
    maxWidth: 360,
  },
});
