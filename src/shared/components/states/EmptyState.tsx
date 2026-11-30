import { StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '@/shared/theme';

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
        <Icon name={icon} size={compact ? 22 : 28} color={colors.accent} />
      </View>
      <View style={styles.text}>
        <AppText variant={compact ? 'bodyStrong' : 'subheading'} align="center">
          {title}
        </AppText>
        {message ? (
          <AppText variant={compact ? 'caption' : 'body'} tone="secondary" align="center">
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
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapCompact: {
    width: 48,
    height: 48,
  },
  text: {
    gap: spacing.xs,
    maxWidth: 360,
  },
});
