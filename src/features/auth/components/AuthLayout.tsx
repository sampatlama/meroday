import type { ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { AppText, Screen } from '@/shared/components';
import { colors, radius, shadows, spacing, useIsWideLayout } from '@/shared/theme';

export interface AuthLayoutProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Shown at the right of the brand row (e.g. the language switch). */
  headerAccessory?: ReactNode;
  testID?: string;
}

/** Shared frame for signed-out screens: brand mark, title, form, footer links. */
export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
  headerAccessory,
  testID,
}: AuthLayoutProps) {
  // Wide screens: the form sits in a bordered panel centred on the canvas.
  const wide = useIsWideLayout();
  const form = (
    <>
      <View style={styles.header}>
        <AppText variant="title" accessibilityRole="header">
          {title}
        </AppText>
        {subtitle ? <AppText tone="secondary">{subtitle}</AppText> : null}
      </View>
      <View style={styles.body}>{children}</View>
    </>
  );
  return (
    <Screen edges={['top', 'bottom']} testID={testID} style={styles.column}>
      <View style={styles.topRow}>
        <View
          style={styles.brand}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Image source={require('../../../../assets/brand-mark.png')} style={styles.mark} />
          <AppText variant="heading">Meroday</AppText>
        </View>
        {headerAccessory ? <View style={styles.accessory}>{headerAccessory}</View> : null}
      </View>
      {wide ? <View style={styles.panel}>{form}</View> : form}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: {
    maxWidth: 460,
  },
  panel: {
    gap: spacing.xl,
    padding: spacing.xxl,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...shadows.raised,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  accessory: { width: 88 },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  mark: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
  },
  header: {
    gap: spacing.xs + spacing.xxs,
  },
  body: {
    gap: spacing.lg,
  },
  footer: {
    gap: spacing.sm,
    alignItems: 'center',
  },
});
