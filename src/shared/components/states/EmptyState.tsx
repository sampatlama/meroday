import { StyleSheet, View } from 'react-native';

import { colors, radius, shadows, spacing } from '@/shared/theme';

import { AppText } from '../AppText';
import { Button } from '../Button';
import { Icon, type IconName } from '../Icon';

export interface EmptyStateProps {
  title: string;
  message?: string;
  icon?: IconName;
  action?: { label: string; onPress: () => void };
  /** Smaller variant for use inside a card or list section. */
  compact?: boolean;
  testID?: string;
}

export function EmptyState({
  title,
  message,
  icon = 'calendar-clear-outline',
  action,
  compact = false,
  testID,
}: EmptyStateProps) {
  return (
    <View testID={testID} style={[styles.container, compact && styles.compact]}>
      <View style={[styles.iconWrap, compact && styles.iconWrapCompact]}>
        <Icon name={icon} size={compact ? 20 : 24} color={colors.textSecondary} />
      </View>
      <View style={styles.text}>
        <AppText variant={compact ? 'bodyStrong' : 'subheading'} align="center">
          {title}
        </AppText>
        {message ? (
          <AppText variant={compact ? 'caption' : 'body'} tone="muted" align="center">
            {message}
          </AppText>
        ) : null}
      </View>
      {action ? (
        <Button
          label={action.label}
          onPress={action.onPress}
          variant="secondary"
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
  compact: {
    gap: spacing.md,
    paddingVertical: spacing.xl,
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
  iconWrapCompact: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
  },
  text: {
    gap: spacing.xs,
    maxWidth: 360,
  },
});
