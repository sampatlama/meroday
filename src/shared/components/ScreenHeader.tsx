import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/shared/theme';

import { AppText } from './AppText';

export interface ScreenHeaderProps {
  title: string;
  /** Small line above the title, e.g. today's date. */
  overline?: string;
  subtitle?: string;
  /** Larger title, used for the greeting on the home screens. */
  large?: boolean;
  /** Right-aligned actions (e.g. an IconButton). */
  actions?: ReactNode;
}

export function ScreenHeader({ title, overline, subtitle, large, actions }: ScreenHeaderProps) {
  return (
    <View style={styles.row}>
      <View style={[styles.text, overline ? styles.withOverline : null]}>
        {overline ? (
          <AppText variant="overline" tone="muted">
            {overline}
          </AppText>
        ) : null}
        <AppText variant={large ? 'display' : 'title'} accessibilityRole="header">
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="body" tone="secondary">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {actions ? <View style={styles.actions}>{actions}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  text: {
    flex: 1,
    gap: spacing.xs,
  },
  withOverline: { paddingTop: spacing.sm },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
});
