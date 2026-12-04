import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Avatar } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { colors, radius, spacing, touchTarget } from '@/shared/theme';
import { formatTime } from '@/shared/utils/datetime';
import { formatMinutesAsHours } from '@/shared/utils/duration';

import { shortNames, type ColleagueOverlap } from '../domain/teamOverlap';

const COLLAPSED_COUNT = 3;
const AVATAR = 24;
const NAME = 56;
const WHEN = 76;
const HOURS = 44;

/**
 * Secondary timeline under one of the employee's shifts: one line per colleague with when they
 * are there and for how long. All bars share one axis, the employee's own shift.
 */
export function TeamOverlapNote({
  shift,
  overlaps,
  testID,
}: {
  shift: { startsAt: string; endsAt: string };
  overlaps: ColleagueOverlap[];
  testID?: string;
}) {
  const { t, locale } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  if (overlaps.length === 0) return null;

  const time = (iso: string) => formatTime(new Date(iso), locale);
  const hidden = overlaps.length - COLLAPSED_COUNT;
  const names = shortNames(overlaps);
  const visible = expanded ? overlaps : overlaps.slice(0, COLLAPSED_COUNT);

  return (
    <View style={styles.container} testID={testID}>
      <View style={styles.line}>
        <AppText
          variant="caption"
          tone="muted"
          accessibilityRole="header"
          style={styles.title}
          numberOfLines={1}
        >
          {t('teamOverlap.title')}
        </AppText>
        <View style={styles.axis}>
          <AppText variant="caption" tone="muted">
            {time(shift.startsAt)}
          </AppText>
          <AppText variant="caption" tone="muted">
            {time(shift.endsAt)}
          </AppText>
        </View>
        <View style={styles.hours} />
      </View>
      {visible.map((o) => {
        const times = { start: time(o.startsAt), end: time(o.endsAt) };
        const name = o.fullName ?? t('teamOverlap.unnamed');
        const sentence = t(`teamOverlap.${o.kind}`, { name, ...times });
        const hours = formatMinutesAsHours(o.minutes);
        return (
          <View
            key={`${o.membershipId}-${o.startsAt}`}
            style={styles.line}
            accessible
            accessibilityLabel={`${sentence}. ${t('teamOverlap.togetherLong', { hours })}`}
          >
            <Avatar name={name} size="xs" />
            <AppText variant="caption" tone="secondary" style={styles.name} numberOfLines={1}>
              {names.get(o.membershipId) ?? name}
            </AppText>
            <AppText variant="caption" tone="muted" style={styles.when}>
              {t(`teamOverlap.short.${o.kind}`, times)}
            </AppText>
            <View style={styles.track}>
              <View
                style={[styles.fill, { left: `${o.offset * 100}%`, width: `${o.length * 100}%` }]}
              />
            </View>
            <AppText variant="caption" tone="muted" align="right" style={styles.hours}>
              {t('teamOverlap.together', { hours })}
            </AppText>
          </View>
        );
      })}
      {hidden > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((v) => !v)}
          style={styles.toggle}
          testID={testID ? `${testID}-toggle` : undefined}
        >
          <AppText variant="caption" tone="accent">
            {expanded ? t('teamOverlap.showLess') : t('teamOverlap.showMore', { count: hidden })}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  // Fixed column widths keep every bar, and the shift times above them, on one axis.
  title: {
    width: AVATAR + NAME + WHEN + spacing.sm * 2,
  },
  name: {
    width: NAME,
  },
  when: {
    width: WHEN,
  },
  axis: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  hours: {
    width: HOURS,
  },
  track: {
    flex: 1,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  fill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    opacity: 0.55,
  },
  toggle: {
    minHeight: touchTarget.min,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
});
