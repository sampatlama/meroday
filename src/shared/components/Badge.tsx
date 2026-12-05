import { StyleSheet, View } from 'react-native';

import { colors, radius, spacing, type ColorToken, fontFamily } from '@/shared/theme';

import { AppText } from './AppText';

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

const tones: Record<BadgeTone, { background: ColorToken; text: ColorToken; dot: ColorToken }> = {
  neutral: { background: 'surfaceMuted', text: 'textSecondary', dot: 'textDisabled' },
  accent: { background: 'accentSubtle', text: 'accent', dot: 'accent' },
  success: { background: 'successSubtle', text: 'success', dot: 'success' },
  warning: { background: 'warningSubtle', text: 'warning', dot: 'warning' },
  danger: { background: 'dangerSubtle', text: 'danger', dot: 'danger' },
};

export interface BadgeProps {
  label: string;
  tone?: BadgeTone;
}

export function Badge({ label, tone = 'neutral' }: BadgeProps) {
  const t = tones[tone];
  return (
    <View style={[styles.base, { backgroundColor: colors[t.background] }]}>
      <View style={[styles.dot, { backgroundColor: colors[t.dot] }]} />
      <AppText variant="caption" style={[styles.text, { color: colors[t.text] }]} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + spacing.xxs,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  text: {
    fontFamily: fontFamily.uiMedium,
    fontSize: 12,
    lineHeight: 16,
  },
});
