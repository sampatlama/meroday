import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/shared/theme';

import { AppText } from './AppText';

export interface SectionProps {
  title: string;
  /** Rendered to the right of the title, e.g. a Badge or small Button. */
  accessory?: ReactNode;
  children: ReactNode;
}

/** A titled group of content on a screen. */
export function Section({ title, accessory, children }: SectionProps) {
  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <AppText variant="subheading" accessibilityRole="header" style={styles.title}>
          {title}
        </AppText>
        {accessory}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  title: {
    flexShrink: 1,
  },
});
