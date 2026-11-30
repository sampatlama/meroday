import { StyleSheet, View } from 'react-native';

import { colors, radius, spacing, type ColorToken } from '@/shared/theme';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export type NoticeTone = 'info' | 'success' | 'warning' | 'danger';

const tones: Record<NoticeTone, { bg: ColorToken; fg: ColorToken; icon: IconName }> = {
  info: { bg: 'accentSubtle', fg: 'accent', icon: 'information-circle-outline' },
  success: { bg: 'successSubtle', fg: 'success', icon: 'checkmark-circle-outline' },
  warning: { bg: 'warningSubtle', fg: 'warning', icon: 'alert-circle-outline' },
  danger: { bg: 'dangerSubtle', fg: 'danger', icon: 'alert-circle-outline' },
};

export interface NoticeProps {
  message: string;
  tone?: NoticeTone;
  testID?: string;
}

/** Inline message banner, e.g. a form-level error. Errors are announced to screen readers. */
export function Notice({ message, tone = 'info', testID }: NoticeProps) {
  const t = tones[tone];
  return (
    <View
      testID={testID}
      accessibilityRole={tone === 'danger' ? 'alert' : undefined}
      accessibilityLiveRegion="polite"
      style={[styles.box, { backgroundColor: colors[t.bg] }]}
    >
      <Icon name={t.icon} size={20} color={colors[t.fg]} />
      <AppText variant="label" style={[styles.text, { color: colors[t.fg] }]}>
        {message}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  text: {
    flex: 1,
  },
});
