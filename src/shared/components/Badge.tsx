import { StyleSheet, View } from 'react-native';

import { colors, radius, spacing, type ColorToken, fontFamily } from '@/shared/theme';

import { AppText } from './AppText';

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

const tones: Record<BadgeTone, { background: ColorToken; text: ColorToken }> = {
  neutral: { background: 'surfaceMuted', text: 'textSecondary' },
  accent: { background: 'accentSubtle', text: 'accent' },
  success: { background: 'successSubtle', text: 'success' },
  warning: { background: 'warningSubtle', text: 'warning' },
  danger: { background: 'dangerSubtle', text: 'danger' },
};

export interface BadgeProps {
  label: string;
  tone?: BadgeTone;
}

export function Badge({ label, tone = 'neutral' }: BadgeProps) {
  const t = tones[tone];
  return (
    <View style={[styles.base, { backgroundColor: colors[t.background] }]}>
      <AppText variant="caption" style={[styles.text, { color: colors[t.text] }]} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  text: {
    fontFamily: fontFamily.uiMedium,
  },
});
