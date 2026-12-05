import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '@/shared/theme';

import { AppText } from './AppText';
import { Icon } from './Icon';
import type { InteractionState } from './interaction';

export interface ListItemProps {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  /** Draws a divider below the row (for rows inside a card). */
  divider?: boolean;
  testID?: string;
}

/** A row in a list or settings group. Minimum height 56 keeps rows comfortably tappable. */
export function ListItem({
  title,
  subtitle,
  leading,
  trailing,
  onPress,
  disabled = false,
  divider = false,
  testID,
}: ListItemProps) {
  const content = (
    <>
      {leading}
      <View style={styles.text}>
        <AppText variant="bodyStrong" tone={disabled ? 'muted' : 'primary'}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="muted">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {trailing}
      {onPress && !disabled && !trailing ? (
        <Icon name="chevron-forward" size={16} color={colors.textDisabled} />
      ) : null}
    </>
  );

  const rowStyle = [styles.row, divider && styles.divider];

  if (!onPress) {
    return (
      <View testID={testID} style={rowStyle} accessible accessibilityState={{ disabled }}>
        {content}
      </View>
    );
  }

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed, hovered }: InteractionState) => [
        rowStyle,
        hovered && styles.hovered,
        pressed && styles.pressed,
      ]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: spacing.md,
    borderRadius: radius.sm,
  },
  divider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    borderRadius: 0,
  },
  text: {
    flex: 1,
    gap: spacing.xxs,
  },
  hovered: {
    opacity: 0.85,
  },
  pressed: {
    opacity: 0.6,
  },
});
