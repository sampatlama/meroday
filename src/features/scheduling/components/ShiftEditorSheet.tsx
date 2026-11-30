import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  ChipSelect,
  IconButton,
  Notice,
  Screen,
  Section,
  SegmentedControl,
  TextField,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';
import { spacing } from '@/shared/theme';
import { dayOfMonth, formatWeekdayShort, type DateKey } from '@/shared/utils/datetime';
import { formatMinutesAsHours } from '@/shared/utils/duration';

import { issueText } from './issueText';
import { deleteShift, saveShift, setShiftStatus, type PositionOption } from '../api/scheduleApi';
import type { RosterMember } from '../domain/roster';
import {
  buildBreakTimes,
  buildShiftTimes,
  formatTimeOfDay,
  localDay,
  localTimeText,
  parseTimeOfDay,
} from '../domain/shiftTimes';
import type { ScheduleStatus, Shift } from '../domain/types';
import { validateSchedule } from '../domain/validation';
import { safePlannedMinutes } from '../domain/workingHours';

const OPEN = '__open__';
const NONE = '__none__';
const NEW_ID = '__new__';

export type EditorTarget =
  { kind: 'create'; member: RosterMember | null; day: DateKey } | { kind: 'edit'; shift: Shift };

interface BreakDraft {
  key: string;
  start: string;
  end: string;
  isPaid: boolean;
}

export interface ShiftEditorSheetProps {
  target: EditorTarget | null;
  onClose: () => void;
  days: readonly DateKey[];
  weekStart: DateKey;
  members: readonly RosterMember[];
  positions: readonly PositionOption[];
  scheduleStatus: ScheduleStatus | null;
  /** All shifts of the week (the edited one is replaced by the draft for validation). */
  weekShifts: readonly Shift[];
  /** Shifts outside this schedule, for rest-period/overlap checks. */
  contextShifts: readonly Shift[];
  /** Returns the schedule id, creating the draft schedule on first use. */
  ensureScheduleId: () => Promise<string>;
}

let breakSeq = 0;
const newBreakKey = () => `b${++breakSeq}`;

function initialState(target: EditorTarget) {
  if (target.kind === 'edit') {
    const s = target.shift;
    return {
      membershipId: s.membershipId,
      day: localDay(s.startsAt),
      start: localTimeText(s.startsAt),
      end: localTimeText(s.endsAt),
      positionId: s.positionId,
      notes: s.notes ?? '',
      breaks: s.breaks.map((b) => ({
        key: newBreakKey(),
        start: localTimeText(b.startsAt),
        end: localTimeText(b.endsAt),
        isPaid: b.isPaid,
      })),
    };
  }
  const member = target.member;
  return {
    membershipId: member?.membershipId ?? null,
    day: target.day,
    start: '08:00',
    end: '16:30',
    positionId: member?.defaultPositionId ?? null,
    notes: '',
    breaks: [{ key: newBreakKey(), start: '12:00', end: '12:30', isPaid: false }],
  };
}

/** Bottom sheet to create or edit a shift without leaving the roster. */
export function ShiftEditorSheet(props: ShiftEditorSheetProps) {
  return (
    <Modal
      visible={props.target !== null}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={props.onClose}
    >
      {props.target ? (
        <EditorBody
          key={
            props.target.kind === 'edit'
              ? props.target.shift.id
              : `${props.target.day}-${props.target.member?.membershipId ?? OPEN}`
          }
          {...props}
          target={props.target}
        />
      ) : null}
    </Modal>
  );
}

function EditorBody({
  target,
  onClose,
  days,
  weekStart,
  members,
  positions,
  scheduleStatus,
  weekShifts,
  contextShifts,
  ensureScheduleId,
}: ShiftEditorSheetProps & { target: EditorTarget }) {
  const { t, locale } = useTranslation();
  const queryClient = useQueryClient();
  const initial = useMemo(() => initialState(target), [target]);
  const editing = target.kind === 'edit' ? target.shift : null;
  const readOnly = scheduleStatus === 'archived';
  const published = scheduleStatus === 'published';

  const [membershipId, setMembershipId] = useState<string | null>(initial.membershipId);
  const [day, setDay] = useState<DateKey>(initial.day);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [positionId, setPositionId] = useState<string | null>(initial.positionId);
  const [notes, setNotes] = useState(initial.notes);
  const [breaks, setBreaks] = useState<BreakDraft[]>(initial.breaks);
  const [showErrors, setShowErrors] = useState(false);

  const times = buildShiftTimes(day, start, end);
  const breakTimes = breaks.map((b) => buildBreakTimes(day, start, b.start, b.end));
  const breaksValid = breakTimes.every((b) => b.ok);

  const candidate: Shift | null =
    times.ok && breaksValid
      ? {
          id: editing?.id ?? NEW_ID,
          scheduleId: editing?.scheduleId ?? '',
          businessId: editing?.businessId ?? '',
          locationId: editing?.locationId ?? '',
          membershipId,
          positionId,
          startsAt: times.startsAt,
          endsAt: times.endsAt,
          notes: notes.trim() || null,
          status: editing?.status ?? 'scheduled',
          breaks: breakTimes.map((b, i) => ({
            startsAt: b.ok ? b.startsAt : '',
            endsAt: b.ok ? b.endsAt : '',
            isPaid: breaks[i]!.isPaid,
          })),
        }
      : null;

  const issues = candidate
    ? validateSchedule(
        [...weekShifts.filter((s) => s.id !== candidate.id), candidate],
        weekStart,
        contextShifts,
      ).filter((i) => i.shiftId === candidate.id)
    : [];
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');
  const planned = candidate ? safePlannedMinutes(candidate) : 0;

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.allShifts }),
      queryClient.invalidateQueries({ queryKey: queryKeys.allSchedules }),
    ]);

  const save = useMutation({
    mutationFn: async () => {
      if (!candidate) throw new Error('invalid');
      const scheduleId = editing?.scheduleId ?? (await ensureScheduleId());
      return saveShift(requireSupabase(), {
        shiftId: editing?.id ?? null,
        scheduleId,
        membershipId,
        positionId,
        startsAt: candidate.startsAt,
        endsAt: candidate.endsAt,
        notes,
        breaks: candidate.breaks,
      });
    },
    onSuccess: async () => {
      await invalidate();
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => deleteShift(requireSupabase(), editing!.id),
    onSuccess: async () => {
      await invalidate();
      onClose();
    },
  });
  const setStatus = useMutation({
    mutationFn: (status: Shift['status']) => setShiftStatus(requireSupabase(), editing!.id, status),
    onSuccess: async () => {
      await invalidate();
      onClose();
    },
  });
  const busy = save.isPending || remove.isPending || setStatus.isPending;
  const mutationError = save.error ?? remove.error ?? setStatus.error;

  const submit = () => {
    setShowErrors(true);
    if (!candidate || errors.length > 0) return;
    save.mutate();
  };

  const addBreak = () => {
    const s = parseTimeOfDay(start) ?? 8 * 60;
    let e = parseTimeOfDay(end) ?? s + 8 * 60;
    if (e <= s) e += 24 * 60;
    const middle = Math.round((s + (e - s) / 2) / 15) * 15;
    setBreaks((list) => [
      ...list,
      {
        key: newBreakKey(),
        start: formatTimeOfDay(middle % 1440),
        end: formatTimeOfDay((middle + 30) % 1440),
        isPaid: false,
      },
    ]);
  };

  const timeError = (field: 'start' | 'end'): string | undefined => {
    if (!showErrors || times.ok) return undefined;
    if (field === 'start' && times.error === 'invalidStart') return t('shiftEditor.invalidStart');
    if (field === 'end' && times.error !== 'invalidStart') {
      return t(times.error === 'invalidEnd' ? 'shiftEditor.invalidEnd' : 'shiftEditor.zeroLength');
    }
    return undefined;
  };

  const memberOptions = [
    { value: OPEN, label: t('shiftEditor.unassigned') },
    ...members.map((m) => ({ value: m.membershipId, label: m.name })),
  ];

  return (
    <Screen edges={['top', 'bottom']} testID="shift-editor">
      <View style={styles.header}>
        <AppText variant="title" style={styles.flex} accessibilityRole="header">
          {editing ? t('shiftEditor.editShift') : t('shiftEditor.newShift')}
        </AppText>
        <IconButton
          icon="close"
          accessibilityLabel={t('shiftEditor.close')}
          onPress={onClose}
          testID="editor-close"
        />
      </View>

      {mutationError ? (
        <Notice tone="danger" message={t(errorKey(mutationError))} testID="editor-error" />
      ) : null}

      <Section title={t('shiftEditor.employee')}>
        <ChipSelect
          testID="editor-member"
          accessibilityLabel={t('shiftEditor.employee')}
          value={membershipId ?? OPEN}
          disabled={readOnly}
          onChange={(value) => {
            const id = value === OPEN ? null : value;
            setMembershipId(id);
            const member = members.find((m) => m.membershipId === id);
            if (!positionId && member?.defaultPositionId) setPositionId(member.defaultPositionId);
          }}
          options={memberOptions}
        />
      </Section>

      <Section title={t('shiftEditor.day')}>
        <ChipSelect
          testID="editor-day"
          layout="scroll"
          accessibilityLabel={t('shiftEditor.day')}
          value={day}
          disabled={readOnly}
          onChange={setDay}
          options={days.map((d) => ({
            value: d,
            label: formatWeekdayShort(d, locale).replace('.', ''),
            sublabel: String(dayOfMonth(d)),
          }))}
        />
      </Section>

      <View style={styles.timeRow}>
        <TextField
          testID="editor-start"
          label={t('shiftEditor.start')}
          value={start}
          onChangeText={setStart}
          errorText={timeError('start')}
          placeholder="08:00"
          keyboardType="numbers-and-punctuation"
          maxLength={5}
          disabled={readOnly}
          containerStyle={styles.flex}
        />
        <TextField
          testID="editor-end"
          label={t('shiftEditor.end')}
          value={end}
          onChangeText={setEnd}
          errorText={timeError('end')}
          helperText={times.ok && times.overnight ? t('shiftEditor.overnight') : undefined}
          placeholder="16:30"
          keyboardType="numbers-and-punctuation"
          maxLength={5}
          disabled={readOnly}
          containerStyle={styles.flex}
        />
      </View>

      <Section title={t('shiftEditor.position')}>
        <ChipSelect
          testID="editor-position"
          accessibilityLabel={t('shiftEditor.position')}
          value={positionId ?? NONE}
          disabled={readOnly}
          onChange={(value) => setPositionId(value === NONE ? null : value)}
          options={[
            { value: NONE, label: t('shiftEditor.noPosition') },
            ...positions.map((p) => ({ value: p.id, label: p.name, color: p.color })),
          ]}
        />
      </Section>

      <Section title={t('shiftEditor.breaks')}>
        {breaks.map((b, index) => (
          <Card key={b.key} variant="outlined" padding="md">
            <View style={styles.timeRow}>
              <TextField
                testID={`break-${index}-start`}
                label={t('shiftEditor.breakStart')}
                value={b.start}
                onChangeText={(v) =>
                  setBreaks((list) => list.map((x) => (x.key === b.key ? { ...x, start: v } : x)))
                }
                keyboardType="numbers-and-punctuation"
                maxLength={5}
                disabled={readOnly}
                containerStyle={styles.flex}
              />
              <TextField
                testID={`break-${index}-end`}
                label={t('shiftEditor.breakEnd')}
                value={b.end}
                onChangeText={(v) =>
                  setBreaks((list) => list.map((x) => (x.key === b.key ? { ...x, end: v } : x)))
                }
                keyboardType="numbers-and-punctuation"
                maxLength={5}
                disabled={readOnly}
                containerStyle={styles.flex}
              />
            </View>
            <View style={styles.breakFooter}>
              <View style={styles.flex}>
                <SegmentedControl<'unpaid' | 'paid'>
                  accessibilityLabel={t('shiftEditor.breaks')}
                  value={b.isPaid ? 'paid' : 'unpaid'}
                  onChange={(v) =>
                    setBreaks((list) =>
                      list.map((x) => (x.key === b.key ? { ...x, isPaid: v === 'paid' } : x)),
                    )
                  }
                  options={[
                    { value: 'unpaid', label: t('shiftEditor.unpaid') },
                    { value: 'paid', label: t('shiftEditor.paid') },
                  ]}
                />
              </View>
              {!readOnly ? (
                <IconButton
                  icon="trash-outline"
                  accessibilityLabel={t('shiftEditor.removeBreak')}
                  onPress={() => setBreaks((list) => list.filter((x) => x.key !== b.key))}
                  testID={`break-${index}-remove`}
                />
              ) : null}
            </View>
            {showErrors && !breakTimes[index]?.ok ? (
              <AppText variant="caption" tone="danger">
                {t('shiftEditor.invalidBreak')}
              </AppText>
            ) : null}
          </Card>
        ))}
        {!readOnly ? (
          <Button
            label={t('shiftEditor.addBreak')}
            icon="add"
            variant="ghost"
            size="sm"
            onPress={addBreak}
            testID="editor-add-break"
          />
        ) : null}
      </Section>

      <TextField
        testID="editor-notes"
        label={t('shiftEditor.notes')}
        placeholder={t('shiftEditor.notesPlaceholder')}
        value={notes}
        onChangeText={setNotes}
        multiline
        maxLength={1000}
        disabled={readOnly}
      />

      <Card variant="tonal" testID="editor-summary">
        <AppText variant="label" tone="secondary">
          {t('shiftEditor.planned')}
        </AppText>
        <AppText variant="title" testID="editor-planned">
          {t('common.hours', { value: formatMinutesAsHours(planned) })}
        </AppText>
      </Card>
      {errors.map((i, n) => (
        <Notice
          key={`e${n}`}
          tone="danger"
          message={issueText(i, t)}
          testID={`editor-issue-${i.code}`}
        />
      ))}
      {warnings.map((i, n) => (
        <Notice
          key={`w${n}`}
          tone="warning"
          message={issueText(i, t)}
          testID={`editor-issue-${i.code}`}
        />
      ))}

      {!readOnly ? (
        <View style={styles.actions}>
          <Button
            testID="editor-save"
            label={published ? t('shiftEditor.saveAndNotify') : t('shiftEditor.saveDraft')}
            icon="checkmark"
            onPress={submit}
            loading={save.isPending}
            disabled={busy || (showErrors && (!candidate || errors.length > 0))}
            fullWidth
          />
          {editing && !published ? (
            <Button
              testID="editor-delete"
              label={t('shiftEditor.delete')}
              icon="trash-outline"
              variant="danger"
              onPress={() => remove.mutate()}
              loading={remove.isPending}
              disabled={busy}
              fullWidth
            />
          ) : null}
          {editing && published ? (
            <Button
              testID="editor-cancel-shift"
              label={
                editing.status === 'cancelled'
                  ? t('shiftEditor.restoreShift')
                  : t('shiftEditor.cancelShift')
              }
              icon={editing.status === 'cancelled' ? 'refresh' : 'close-circle-outline'}
              variant={editing.status === 'cancelled' ? 'secondary' : 'danger'}
              onPress={() =>
                setStatus.mutate(editing.status === 'cancelled' ? 'scheduled' : 'cancelled')
              }
              loading={setStatus.isPending}
              disabled={busy}
              fullWidth
            />
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  flex: {
    flex: 1,
  },
  timeRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  breakFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  actions: {
    gap: spacing.sm,
  },
});
