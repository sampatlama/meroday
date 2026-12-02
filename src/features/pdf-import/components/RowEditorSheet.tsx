import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';

import { useSessionStore } from '@/features/auth/store/sessionStore';
import type { RosterMember } from '@/features/scheduling/domain/roster';
import { parseTimeOfDay, formatTimeOfDay } from '@/features/scheduling/domain/shiftTimes';
import {
  AppText,
  Button,
  Card,
  ChipSelect,
  IconButton,
  Notice,
  Screen,
  Section,
  TextField,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { requireSupabase } from '@/shared/lib/supabase';
import { spacing } from '@/shared/theme';

import { breakLabel, issueLabel } from './RowCard';
import {
  ignoreRosterLabel,
  updateImportRows,
  type ImportRowRecord,
  type RowPatch,
} from '../api/importApi';
import { currentIssues, parseTypedDate, rowDetails } from '../domain/review';

const NONE = '__none__';

export interface RowEditorSheetProps {
  row: ImportRowRecord | null;
  members: readonly RosterMember[];
  onClose: () => void;
  invalidateKey: readonly unknown[];
  /** Business and location of the import (for "ignore this label"). */
  scope: { businessId: string; locationId: string };
}

/** Edit every extracted field of a row; changes are re-validated by the database. */
export function RowEditorSheet({
  row,
  members,
  onClose,
  invalidateKey,
  scope,
}: RowEditorSheetProps) {
  return (
    <Modal
      visible={row !== null}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={onClose}
    >
      {row ? (
        <Body
          key={row.id}
          row={row}
          members={members}
          onClose={onClose}
          invalidateKey={invalidateKey}
          scope={scope}
        />
      ) : null}
    </Modal>
  );
}

const toTypedDate = (iso: string | null) =>
  iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '';

function Body({
  row,
  members,
  onClose,
  invalidateKey,
  scope,
}: RowEditorSheetProps & { row: ImportRowRecord }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const userId = useSessionStore((s) => s.session?.user.id ?? null);
  const details = rowDetails(row.metadata);
  const [ignored, setIgnored] = useState<string[]>([]);
  const ignore = useMutation({
    mutationFn: (label: string) =>
      ignoreRosterLabel(requireSupabase(), { ...scope, userId: userId ?? '' }, label),
    onSuccess: (_, label) => setIgnored((list) => [...list, label]),
  });
  const [membershipId, setMembershipId] = useState<string | null>(row.matchedMembershipId);
  const [date, setDate] = useState(toTypedDate(row.shiftDate));
  const [start, setStart] = useState(row.startTime ?? '');
  const [end, setEnd] = useState(row.endTime ?? '');
  const [breakText, setBreakText] = useState(
    row.breakMinutes === null ? '' : String(row.breakMinutes),
  );
  const [breakStartText, setBreakStartText] = useState(row.breakStart ?? '');
  const [showErrors, setShowErrors] = useState(false);

  const parsedDate = date.trim() ? parseTypedDate(date) : null;
  const parsedStart = start.trim() ? parseTimeOfDay(start) : null;
  const parsedEnd = end.trim() ? parseTimeOfDay(end) : null;
  const breakValid = breakText.trim() === '' || /^\d{1,3}$/.test(breakText.trim());
  const parsedBreakStart = breakStartText.trim() ? parseTimeOfDay(breakStartText) : null;
  const fieldErrors = {
    date: date.trim() !== '' && !parsedDate,
    start: start.trim() !== '' && parsedStart === null,
    end: end.trim() !== '' && parsedEnd === null,
    brk: !breakValid,
    breakStart: breakStartText.trim() !== '' && parsedBreakStart === null,
  };

  const draft: ImportRowRecord = {
    ...row,
    matchedMembershipId: membershipId,
    shiftDate: parsedDate,
    startTime: parsedStart === null ? null : formatTimeOfDay(parsedStart),
    endTime: parsedEnd === null ? null : formatTimeOfDay(parsedEnd),
    breakMinutes: breakText.trim() === '' ? null : Number(breakText),
    breakStart: parsedBreakStart === null ? null : formatTimeOfDay(parsedBreakStart),
  };
  const issues = currentIssues(draft);

  const save = useMutation({
    mutationFn: (approve: boolean) => {
      const patch: RowPatch = {
        matchedMembershipId: draft.matchedMembershipId,
        shiftDate: draft.shiftDate,
        startTime: draft.startTime,
        endTime: draft.endTime,
        breakMinutes: draft.breakMinutes,
        breakStart: draft.breakStart ?? null,
        ...(approve ? { reviewStatus: 'approved' as const } : {}),
      };
      return updateImportRows(requireSupabase(), [row.id], patch);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: invalidateKey });
      onClose();
    },
  });

  const submit = (approve: boolean) => {
    setShowErrors(true);
    if (Object.values(fieldErrors).some(Boolean)) return;
    save.mutate(approve);
  };

  // Candidates first (best guesses), then everyone else.
  const candidateIds = new Set(row.candidates.map((c) => c.membershipId));
  const options = [
    { value: NONE, label: t('importIssues.unmatchedEmployee').split(' – ')[0]! },
    ...row.candidates.map((c) => ({
      value: c.membershipId,
      label: members.find((m) => m.membershipId === c.membershipId)?.name ?? c.name,
      sublabel: `${Math.round(c.score * 100)} %`,
    })),
    ...members
      .filter((m) => !candidateIds.has(m.membershipId))
      .map((m) => ({ value: m.membershipId, label: m.name })),
  ];

  return (
    <Screen edges={['top', 'bottom']} testID="row-editor">
      <View style={styles.header}>
        <AppText variant="title" style={styles.flex}>
          {t('pdfImport.editRowTitle')}
        </AppText>
        <IconButton icon="close" accessibilityLabel={t('shiftEditor.close')} onPress={onClose} />
      </View>
      {row.sourceText ? (
        <Card variant="tonal" padding="md" testID="row-details">
          <AppText variant="caption" tone="secondary">
            {t('pdfImport.source', { text: row.sourceText })}
          </AppText>
          {details.dayLabel ? (
            <AppText variant="caption" tone="secondary">
              {t('pdfImport.detailDay', { label: details.dayLabel })}
            </AppText>
          ) : null}
          {details.printedHours !== null ? (
            <AppText variant="caption" tone="secondary">
              {t('pdfImport.detailHours', { hours: details.printedHours })}
            </AppText>
          ) : null}
          {details.barTimes ? (
            <AppText variant="caption" tone="secondary">
              {t('pdfImport.detailBar', details.barTimes)}
            </AppText>
          ) : null}
          {details.color ? (
            <View style={styles.colorRow}>
              <View style={[styles.swatch, { backgroundColor: details.color }]} />
              <AppText variant="caption" tone="secondary">
                {t('pdfImport.barColor', { color: details.color })}
              </AppText>
            </View>
          ) : null}
          <AppText variant="caption" tone="secondary">
            {breakLabel(row, details, t)}
          </AppText>
        </Card>
      ) : null}
      {details.extraLabels.length > 0 ? (
        <Card variant="outlined" padding="md" testID="row-extra-labels">
          {details.extraLabels.map((label) => (
            <View key={label} style={styles.labelRow}>
              <AppText variant="caption" tone="secondary" style={styles.flex}>
                {t('pdfImport.extraLabel', { label })}
              </AppText>
              {ignored.includes(label) ? (
                <AppText variant="caption" tone="muted">
                  {t('pdfImport.labelIgnored')}
                </AppText>
              ) : (
                <Button
                  testID={`ignore-label-${label}`}
                  label={t('pdfImport.ignoreLabel')}
                  size="sm"
                  variant="ghost"
                  loading={ignore.isPending && ignore.variables === label}
                  disabled={!userId}
                  onPress={() => ignore.mutate(label)}
                />
              )}
            </View>
          ))}
          {ignore.isError ? <Notice tone="danger" message={t(errorKey(ignore.error))} /> : null}
        </Card>
      ) : null}
      {save.isError ? <Notice tone="danger" message={t(errorKey(save.error))} /> : null}

      <Section title={t('shiftEditor.employee')}>
        <ChipSelect
          testID="row-member"
          accessibilityLabel={t('shiftEditor.employee')}
          value={membershipId ?? NONE}
          onChange={(v) => setMembershipId(v === NONE ? null : v)}
          options={options}
        />
      </Section>

      <TextField
        testID="row-date"
        label={t('pdfImport.date')}
        placeholder={t('pdfImport.datePlaceholder')}
        value={date}
        onChangeText={setDate}
        errorText={showErrors && fieldErrors.date ? t('pdfImport.invalidDate') : undefined}
        keyboardType="numbers-and-punctuation"
      />
      <View style={styles.row}>
        <TextField
          testID="row-start"
          label={t('shiftEditor.start')}
          value={start}
          onChangeText={setStart}
          errorText={showErrors && fieldErrors.start ? t('pdfImport.invalidTime') : undefined}
          placeholder="08:00"
          keyboardType="numbers-and-punctuation"
          maxLength={5}
          containerStyle={styles.flex}
        />
        <TextField
          testID="row-end"
          label={t('shiftEditor.end')}
          value={end}
          onChangeText={setEnd}
          errorText={showErrors && fieldErrors.end ? t('pdfImport.invalidTime') : undefined}
          placeholder="16:30"
          keyboardType="numbers-and-punctuation"
          maxLength={5}
          containerStyle={styles.flex}
        />
      </View>
      <TextField
        testID="row-break"
        label={t('pdfImport.breakMinutes')}
        value={breakText}
        onChangeText={setBreakText}
        errorText={showErrors && fieldErrors.brk ? t('pdfImport.invalidBreak') : undefined}
        keyboardType="number-pad"
        maxLength={3}
      />
      <TextField
        testID="row-break-start"
        label={t('pdfImport.breakStart')}
        value={breakStartText}
        onChangeText={setBreakStartText}
        errorText={showErrors && fieldErrors.breakStart ? t('pdfImport.invalidTime') : undefined}
        placeholder="14:00"
        keyboardType="numbers-and-punctuation"
        maxLength={5}
      />

      {issues.map((issue, i) => (
        <Notice
          key={`${issue.code}-${i}`}
          tone={
            issue.severity === 'error'
              ? 'danger'
              : issue.severity === 'warning'
                ? 'warning'
                : 'info'
          }
          message={issueLabel(issue, t)}
        />
      ))}

      <View style={styles.actions}>
        <Button
          testID="row-save-approve"
          label={`${t('pdfImport.save')} · ${t('pdfImport.approve')}`}
          icon="checkmark"
          fullWidth
          loading={save.isPending && save.variables === true}
          disabled={save.isPending || issues.some((i) => i.severity === 'error')}
          onPress={() => submit(true)}
        />
        <Button
          testID="row-save"
          label={t('pdfImport.save')}
          variant="secondary"
          fullWidth
          loading={save.isPending && save.variables === false}
          disabled={save.isPending}
          onPress={() => submit(false)}
        />
      </View>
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
  row: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  actions: {
    gap: spacing.sm,
  },
  colorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  swatch: {
    width: 12,
    height: 12,
    borderRadius: 3,
  },
});
