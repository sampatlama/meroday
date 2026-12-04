import { StyleSheet, View } from 'react-native';

import { AppText } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { colors, radius, spacing } from '@/shared/theme';

import type { LiveConnection } from '../hooks/useTeamStatus';

/** Static (non-animated) indicator of whether live updates are flowing. */
export function LiveIndicator({ connection }: { connection: LiveConnection }) {
  const { t } = useTranslation();
  const label =
    connection === 'live'
      ? t('liveTeam.live')
      : connection === 'connecting'
        ? t('liveTeam.connecting')
        : t('liveTeam.offline');
  const color =
    connection === 'live'
      ? colors.success
      : connection === 'connecting'
        ? colors.textMuted
        : colors.warning;
  return (
    <View
      style={styles.row}
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      testID={`live-indicator-${connection}`}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <AppText variant="label" style={{ color }}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  dot: { width: 8, height: 8, borderRadius: radius.pill },
});
