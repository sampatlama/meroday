import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText, Card, Icon } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { colors, spacing } from '@/shared/theme';

import { LiveIndicator } from './LiveIndicator';
import { useTeamStatus } from '../hooks/useTeamStatus';

/** Dashboard entry to Live Team with the current counts; updates live while visible. */
export function LiveTeamCard() {
  const { t } = useTranslation();
  const { overview, connection } = useTeamStatus();
  const summary = overview
    ? t('liveTeam.cardSummary', {
        working: overview.working.length,
        upcoming: overview.upcoming.length,
      })
    : '…';
  return (
    <Card
      testID="live-team-card"
      onPress={() => router.push('/live-team')}
      accessibilityLabel={`${t('liveTeam.openCard')}. ${summary}`}
    >
      <View style={styles.row}>
        <View style={styles.text}>
          <View style={styles.title}>
            <AppText variant="subheading">{t('liveTeam.title')}</AppText>
            <LiveIndicator connection={connection} />
          </View>
          <AppText tone="secondary" variant="caption">
            {summary}
          </AppText>
        </View>
        <Icon name="chevron-forward" color={colors.textMuted} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1, gap: spacing.xxs },
  title: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
});
