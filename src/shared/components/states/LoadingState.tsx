import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useTranslation } from '@/shared/i18n';
import { colors, spacing } from '@/shared/theme';

import { AppText } from '../AppText';

export interface LoadingStateProps {
  message?: string;
  /** Fill the available space and center (for full-screen loads). */
  fill?: boolean;
}

/** Spinner with a short message. Prefer `Skeleton` when the layout of the content is known. */
export function LoadingState({ message, fill = false }: LoadingStateProps) {
  const { t } = useTranslation();
  const text = message ?? t('common.loading');
  return (
    <View
      style={[styles.container, fill && styles.fill]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={text}
      accessibilityState={{ busy: true }}
    >
      <ActivityIndicator size="large" color={colors.accent} />
      <AppText variant="label" tone="secondary" align="center">
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xxl,
  },
  fill: {
    flex: 1,
  },
});
