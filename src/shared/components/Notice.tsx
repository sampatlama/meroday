import { StyleSheet, View } from 'react-native';

import { colors, radius, spacing, type ColorToken } from '@/shared/theme';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export type NoticeTone = 'info' | 'success' | 'warning' | 'danger';

const tones: Record<NoticeTone, { bg: ColorToken; fg: ColorToken; icon: IconName }> = {
  info: { bg: 'accentSubtle', fg: 'accent', icon: 'information-circle' },
  success: { bg: 'successSubtle', fg: 'success', icon: 'checkmark-circle' },
  warning: { bg: 'warningSubtle', fg: 'warning', icon: 'warning' },
  danger: { bg: 'dangerSubtle', fg: 'danger', icon: 'alert-circle' },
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
      <Icon name={t.icon} size={18} color={colors[t.fg]} />
      <AppText variant="label" tone="primary" style={styles.text}>
        {message}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm + spacing.xxs,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  text: {
    flex: 1,
  },
});
