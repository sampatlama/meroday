import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText, Icon } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { colors, maxFontSizeMultiplier, radius, spacing, fontFamily } from '@/shared/theme';
import {
  dayOfMonth,
  formatLongDate,
  formatTime,
  formatWeekdayShort,
  todayKey,
  type DateKey,
} from '@/shared/utils/datetime';
import { formatMinutesAsHours } from '@/shared/utils/duration';

import type { Roster, RosterMember } from '../domain/roster';
import type { Shift } from '../domain/types';
import type { IssueSeverity } from '../domain/validation';

const NAME_WIDTH = 116;
const DAY_WIDTH = 76;
// Fits a two-line name plus the hours line.
const ROW_MIN_HEIGHT = 68;
const CHIP_HEIGHT = 44;
const ADD_HEIGHT = 28;
const GAP = 2;
// Text inside fixed-height chips may scale only slightly.
const CHIP_FONT_SCALE = 1.15;

/** Name and day columns are separate views, so both use the same computed row height. */
function rowHeight(cells: Record<DateKey, Shift[]>, readOnly: boolean): number {
  const most = Math.max(0, ...Object.values(cells).map((list) => list.length));
  const content = GAP * 2 + most * (CHIP_HEIGHT + GAP) + (readOnly || most === 0 ? 0 : ADD_HEIGHT);
  return Math.max(ROW_MIN_HEIGHT, content);
}

export interface RosterGridProps {
  roster: Roster;
  days: readonly DateKey[];
  /** Worst issue per shift id, for the cell indicator. */
  severityByShift: ReadonlyMap<string, IssueSeverity>;
  positionColor: (positionId: string | null) => string | null;
  readOnly?: boolean;
  onPressShift: (shift: Shift) => void;
  onAddShift: (member: RosterMember | null, day: DateKey) => void;
}

/**
 * Weekly roster: one row per person (grouped by department) plus an "open shifts" row,
 * one column per day. Names stay fixed; days scroll horizontally on small screens.
 * Tapping an empty cell creates a shift for that person and day; tapping a shift edits it.
 */
export function RosterGrid({
  roster,
  days,
  severityByShift,
  positionColor,
  readOnly = false,
  onPressShift,
  onAddShift,
}: RosterGridProps) {
  const { t, locale } = useTranslation();
  const today = todayKey();

  type Line =
    | { kind: 'group'; key: string; title: string }
    | {
        kind: 'row';
        key: string;
        member: RosterMember | null;
        name: string;
        sub: string;
        cells: Record<DateKey, Shift[]>;
        height: number;
      };

  const lines: Line[] = [
    {
      kind: 'row',
      key: 'open',
      member: null,
      name: t('schedule.openShifts'),
      sub: t('schedule.openCount', { count: roster.unassigned.count }),
      cells: roster.unassigned.days,
      height: rowHeight(roster.unassigned.days, readOnly),
    },
  ];
  for (const group of roster.groups) {
    lines.push({
      kind: 'group',
      key: `g-${group.departmentId ?? 'none'}`,
      title: group.departmentName ?? t('schedule.noDepartment'),
    });
    for (const row of group.rows) {
      lines.push({
        kind: 'row',
        key: row.member.membershipId,
        member: row.member,
        name: row.member.name,
        sub: t('common.hours', { value: formatMinutesAsHours(row.plannedMinutes) }),
        cells: row.days,
        height: rowHeight(row.days, readOnly),
      });
    }
  }

  const cell = (line: Extract<Line, { kind: 'row' }>, day: DateKey) => {
    const shifts = line.cells[day] ?? [];
    return (
      <View key={day} style={[styles.cell, { height: line.height }, day === today && styles.today]}>
        {shifts.map((shift) => (
          <ShiftChip
            key={shift.id}
            shift={shift}
            open={line.member === null}
            severity={severityByShift.get(shift.id)}
            color={positionColor(shift.positionId)}
            label={`${formatTime(new Date(shift.startsAt), locale)}\n${formatTime(new Date(shift.endsAt), locale)}`}
            cancelledLabel={t('schedule.cancelled')}
            onPress={() => onPressShift(shift)}
          />
        ))}
        {!readOnly ? (
          <Pressable
            testID={`add-${line.key}-${day}`}
            onPress={() => onAddShift(line.member, day)}
            accessibilityRole="button"
            accessibilityLabel={
              line.member
                ? t('schedule.addShiftFor', { name: line.name, day: formatLongDate(day, locale) })
                : t('schedule.addOpenShift', { day: formatLongDate(day, locale) })
            }
            style={({ pressed }) => [
              styles.add,
              shifts.length === 0 && styles.addEmpty,
              pressed && styles.addPressed,
            ]}
          >
            <Icon name="add" size={16} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <View style={styles.grid} testID="roster-grid">
      {/* Fixed name column */}
      <View style={{ width: NAME_WIDTH }}>
        <View style={[styles.headerCell, styles.nameHeader]}>
          <AppText variant="overline" tone="muted">
            {t('schedule.team')}
          </AppText>
        </View>
        {lines.map((line) =>
          line.kind === 'group' ? (
            <View key={line.key} style={styles.groupCell}>
              <AppText variant="overline" tone="accent" numberOfLines={1}>
                {line.title}
              </AppText>
            </View>
          ) : (
            <View
              key={line.key}
              style={[
                styles.nameCell,
                { height: line.height },
                line.member === null && styles.openRow,
              ]}
            >
              <AppText
                variant="label"
                numberOfLines={2}
                maxFontSizeMultiplier={maxFontSizeMultiplier.chrome}
              >
                {line.name}
              </AppText>
              <AppText variant="caption" tone="muted" numberOfLines={1}>
                {line.sub}
              </AppText>
            </View>
          ),
        )}
      </View>

      {/* Scrollable day columns */}
      <ScrollView horizontal showsHorizontalScrollIndicator style={styles.days}>
        <View>
          <View style={styles.headerRow}>
            {days.map((day) => (
              <View
                key={day}
                style={[styles.headerCell, { width: DAY_WIDTH }, day === today && styles.today]}
              >
                <AppText
                  variant="caption"
                  tone={day === today ? 'accent' : 'muted'}
                  maxFontSizeMultiplier={maxFontSizeMultiplier.chrome}
                >
                  {formatWeekdayShort(day, locale).replace('.', '')}
                </AppText>
                <AppText
                  variant="bodyStrong"
                  tone={day === today ? 'accent' : 'primary'}
                  maxFontSizeMultiplier={maxFontSizeMultiplier.chrome}
                >
                  {dayOfMonth(day)}
                </AppText>
              </View>
            ))}
          </View>
          {lines.map((line) =>
            line.kind === 'group' ? (
              <View key={line.key} style={[styles.groupCell, { width: DAY_WIDTH * days.length }]} />
            ) : (
              <View
                key={line.key}
                style={[
                  styles.row,
                  { height: line.height },
                  line.member === null && styles.openRow,
                ]}
              >
                {days.map((day) => cell(line, day))}
              </View>
            ),
          )}
        </View>
      </ScrollView>
    </View>
  );
}

function ShiftChip({
  shift,
  open,
  severity,
  color,
  label,
  cancelledLabel,
  onPress,
}: {
  shift: Shift;
  open: boolean;
  severity: IssueSeverity | undefined;
  color: string | null;
  label: string;
  cancelledLabel: string;
  onPress: () => void;
}) {
  const cancelled = shift.status === 'cancelled';
  return (
    <Pressable
      testID={`shift-${shift.id}`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={(cancelled ? `${label}, ${cancelledLabel}` : label).replace('\n', ' – ')}
      style={({ pressed }) => [
        styles.chip,
        open && styles.chipOpen,
        cancelled && styles.chipCancelled,
        severity === 'error' && styles.chipError,
        { borderLeftColor: color ?? colors.accent },
        pressed && styles.addPressed,
      ]}
    >
      <AppText
        variant="caption"
        style={[styles.chipText, cancelled && styles.strike]}
        numberOfLines={2}
        maxFontSizeMultiplier={CHIP_FONT_SCALE}
      >
        {label}
      </AppText>
      {severity ? (
        <View
          style={[
            styles.flag,
            { backgroundColor: severity === 'error' ? colors.danger : colors.warning },
          ]}
          accessibilityElementsHidden
        />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  days: {
    flex: 1,
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
  headerRow: {
    flexDirection: 'row',
  },
  headerCell: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  nameHeader: {
    alignItems: 'flex-start',
    paddingHorizontal: spacing.sm,
  },
  groupCell: {
    height: 28,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.surfaceMuted,
  },
  nameCell: {
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  row: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  openRow: {
    backgroundColor: colors.warningSubtle,
  },
  cell: {
    width: DAY_WIDTH,
    padding: GAP,
    gap: GAP,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.border,
  },
  today: {
    backgroundColor: colors.accentSubtle,
  },
  chip: {
    height: CHIP_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xxs,
    borderRadius: radius.sm,
    borderLeftWidth: 4,
    backgroundColor: colors.surfaceMuted,
  },
  chipOpen: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.warning,
    backgroundColor: colors.surface,
  },
  chipCancelled: {
    opacity: 0.55,
  },
  chipError: {
    backgroundColor: colors.dangerSubtle,
  },
  chipText: {
    fontFamily: fontFamily.uiMedium,
    lineHeight: 17,
    color: colors.textPrimary,
  },
  strike: {
    textDecorationLine: 'line-through',
  },
  flag: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  add: {
    height: ADD_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  addEmpty: {
    flex: 1,
  },
  addPressed: {
    backgroundColor: colors.border,
  },
});
