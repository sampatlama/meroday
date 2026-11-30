import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Screen } from '@/shared/components';
import { colors, radius, spacing } from '@/shared/theme';

export interface AuthLayoutProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  testID?: string;
}

/** Shared frame for signed-out screens: brand mark, title, form, footer links. */
export function AuthLayout({ title, subtitle, children, footer, testID }: AuthLayoutProps) {
  return (
    <Screen edges={['top', 'bottom']} testID={testID}>
      <View
        style={styles.brand}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View style={styles.mark}>
          <AppText variant="heading" tone="inverse">
            M
          </AppText>
        </View>
        <AppText variant="subheading" tone="accent">
          Meroday
        </AppText>
      </View>
      <View style={styles.header}>
        <AppText variant="title" accessibilityRole="header">
          {title}
        </AppText>
        {subtitle ? <AppText tone="secondary">{subtitle}</AppText> : null}
      </View>
      <View style={styles.body}>{children}</View>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  mark: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    gap: spacing.sm,
  },
  body: {
    gap: spacing.lg,
  },
  footer: {
    gap: spacing.sm,
    alignItems: 'center',
  },
});
