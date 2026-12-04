import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useActiveMembership } from '@/features/auth/hooks/useAppAccess';
import { useAvatarUrls } from '@/features/profile';
import {
  AppText,
  Avatar,
  Badge,
  Card,
  EmptyState,
  ErrorState,
  ListItem,
  Screen,
  Section,
  SkeletonCard,
  StatGrid,
  StatTile,
  TextField,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { colors, spacing } from '@/shared/theme';
import { formatDateTime, formatTime } from '@/shared/utils/datetime';

import { LiveIndicator } from '../components/LiveIndicator';
import { RING_INSET, ShiftProgressRing } from '../components/ShiftProgressRing';
import { dayDistance, shiftProgress, type TeamMemberStatus } from '../domain/teamStatus';
import { useTeamStatus } from '../hooks/useTeamStatus';

/** Search appears only for teams large enough to need it. */
const SEARCH_THRESHOLD = 8;

/** Who is scheduled right now, for every role. Based on released shifts only. */
export function LiveTeamScreen() {
  const { t, locale } = useTranslation();
  const membership = useActiveMembership();
  const { query, overview, now, timeZone, connection } = useTeamStatus();
  const [search, setSearch] = useState('');
  const avatarUrls = useAvatarUrls((query.data?.members ?? []).map((m) => m.avatarPath));

  const time = (iso: string) => formatTime(new Date(iso), locale, timeZone);
  const nameOf = (m: TeamMemberStatus) => m.fullName ?? t('liveTeam.unnamed');
  const q = search.trim().toLocaleLowerCase();
  const matches = (m: TeamMemberStatus) => !q || nameOf(m).toLocaleLowerCase().includes(q);

  const nextShiftText = (m: TeamMemberStatus) => {
    if (!m.nextShift) return t('liveTeam.noUpcoming');
    const start = new Date(m.nextShift.startsAt);
    const days = dayDistance(start, now, timeZone);
    if (days === 0) return t('liveTeam.nextToday', { time: time(m.nextShift.startsAt) });
    if (days === 1) return t('liveTeam.nextTomorrow', { time: time(m.nextShift.startsAt) });
    return t('liveTeam.nextLater', { when: formatDateTime(start, locale, timeZone) });
  };

  const row = (m: TeamMemberStatus, index: number, count: number) => {
    const shift = m.currentShift ?? m.nextShift;
    const subtitle =
      m.status === 'working' && m.currentShift
        ? [
            t('liveTeam.shiftRange', {
              start: time(m.currentShift.startsAt),
              end: time(m.currentShift.endsAt),
            }),
            m.currentShift.locationName,
          ]
        : m.status === 'upcoming' && m.nextShift
          ? [
              t('liveTeam.shiftRange', {
                start: time(m.nextShift.startsAt),
                end: time(m.nextShift.endsAt),
              }),
              shift?.locationName,
            ]
          : [nextShiftText(m)];
    const isMe = m.membershipId === membership?.id;
    return (
      <ListItem
        key={m.membershipId}
        testID={`live-team-member-${m.membershipId}`}
        title={isMe ? `${nameOf(m)} (${t('liveTeam.you')})` : nameOf(m)}
        subtitle={[t(`roles.${m.role}`), ...subtitle].filter(Boolean).join(' · ')}
        leading={
          m.status === 'working' && m.currentShift ? (
            <ShiftProgressRing
              testID={`live-team-ring-${m.membershipId}`}
              progress={shiftProgress(m.currentShift, now)}
              size={AVATAR_SIZE}
              color={m.onBreakUntil ? colors.warning : colors.success}
            >
              <Avatar
                name={nameOf(m)}
                uri={m.avatarPath ? avatarUrls.data?.[m.avatarPath] : null}
              />
            </ShiftProgressRing>
          ) : (
            <View style={styles.ringless}>
              <Avatar
                name={nameOf(m)}
                uri={m.avatarPath ? avatarUrls.data?.[m.avatarPath] : null}
              />
            </View>
          )
        }
        trailing={
          m.status === 'working' ? (
            m.onBreakUntil ? (
              <Badge
                tone="warning"
                label={t('liveTeam.statusOnBreak', { time: time(m.onBreakUntil) })}
              />
            ) : (
              <Badge tone="success" label={t('liveTeam.statusWorking')} />
            )
          ) : m.status === 'upcoming' && m.nextShift ? (
            <Badge tone="accent" label={time(m.nextShift.startsAt)} />
          ) : undefined
        }
        divider={index < count - 1}
      />
    );
  };

  const group = (members: TeamMemberStatus[], emptyText: string, testID: string) => {
    const visible = members.filter(matches);
    if (visible.length === 0) {
      return (
        <AppText tone="secondary" variant="caption" testID={`${testID}-empty`}>
          {q && members.length > 0 ? t('liveTeam.noResults', { query: search.trim() }) : emptyText}
        </AppText>
      );
    }
    return (
      <Card padding="lg" style={styles.list} testID={testID}>
        {visible.map((m, i) => row(m, i, visible.length))}
      </Card>
    );
  };

  return (
    <Screen testID="screen-live-team" edges={['bottom']}>
      {/* The stack header shows the "Live Team" title. */}
      <View style={styles.header}>
        <LiveIndicator connection={connection} />
      </View>

      {query.isPending ? (
        <>
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </>
      ) : query.isError || !overview ? (
        <Card>
          <ErrorState message={t(errorKey(query.error))} onRetry={() => query.refetch()} />
        </Card>
      ) : (
        <>
          <StatGrid>
            <StatTile
              testID="live-team-count-working"
              label={t('liveTeam.workingCount')}
              value={String(overview.working.length)}
            />
            <StatTile
              testID="live-team-count-upcoming"
              label={t('liveTeam.upcomingCount')}
              value={String(overview.upcoming.length)}
            />
            <StatTile
              testID="live-team-count-off"
              label={t('liveTeam.offCount')}
              value={String(overview.off.length)}
            />
            <StatTile
              testID="live-team-count-total"
              label={t('liveTeam.total')}
              value={String(overview.total)}
            />
          </StatGrid>

          {overview.total > SEARCH_THRESHOLD ? (
            <TextField
              testID="live-team-search"
              label={t('liveTeam.searchLabel')}
              placeholder={t('liveTeam.searchPlaceholder')}
              leftIcon="search-outline"
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
              autoCapitalize="none"
            />
          ) : null}

          {overview.working.length === 0 && overview.upcoming.length === 0 && !q ? (
            <Card variant="tonal">
              <EmptyState
                compact
                icon="moon-outline"
                title={t('liveTeam.emptyTitle')}
                message={t('liveTeam.emptyMessage')}
                testID="live-team-empty"
              />
            </Card>
          ) : (
            <>
              <Section title={`${t('liveTeam.workingTitle')} (${overview.working.length})`}>
                {group(overview.working, t('liveTeam.noneWorking'), 'live-team-working')}
              </Section>
              <Section title={`${t('liveTeam.upcomingTitle')} (${overview.upcoming.length})`}>
                {group(overview.upcoming, t('liveTeam.noneUpcoming'), 'live-team-upcoming')}
              </Section>
            </>
          )}

          {overview.off.length > 0 ? (
            <Section title={`${t('liveTeam.offTitle')} (${overview.off.length})`}>
              {group(overview.off, '', 'live-team-off')}
            </Section>
          ) : null}
        </>
      )}
    </Screen>
  );
}

/** Avatar `md` diameter. */
const AVATAR_SIZE = 44;

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.md,
  },
  list: { paddingVertical: spacing.xs },
  ringless: { padding: RING_INSET },
});
