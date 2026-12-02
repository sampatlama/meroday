import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useActiveMembership } from '@/features/auth/hooks/useAppAccess';
import { fetchRosterMembers } from '@/features/scheduling/api/scheduleApi';
import {
  AppText,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  Screen,
  Section,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';
import { spacing } from '@/shared/theme';
import { formatDayMonth } from '@/shared/utils/datetime';

import { STATUS_TONE } from './PdfImportScreen';
import {
  confirmImport,
  deleteImport,
  fetchImport,
  fetchImportRows,
  originalPdfUrl,
  processImport,
  updateImportRows,
  type ConfirmResult,
  type ImportDocument,
  type ImportRowRecord,
} from '../api/importApi';
import { RowCard } from '../components/RowCard';
import { RowEditorSheet } from '../components/RowEditorSheet';
import { bulkApprovable, summarize } from '../domain/review';

/** Steps 13–16: review every extracted row, correct it, then confirm atomically. */
export function PdfImportReviewScreen() {
  const { t, locale } = useTranslation();
  const queryClient = useQueryClient();
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const membership = useActiveMembership();
  const businessId = membership?.businessId ?? '';
  const importKey = ['pdfImport', id] as const;
  const rowsKey = ['pdfImportRows', id] as const;

  const item = useQuery({
    queryKey: importKey,
    queryFn: () => fetchImport(requireSupabase(), id),
    enabled: !!id,
  });
  const rows = useQuery({
    queryKey: rowsKey,
    queryFn: () => fetchImportRows(requireSupabase(), id),
    enabled: !!id,
  });
  const members = useQuery({
    queryKey: queryKeys.rosterMembers(businessId),
    queryFn: () => fetchRosterMembers(requireSupabase(), businessId),
    enabled: Boolean(businessId),
  });

  const [editing, setEditing] = useState<ImportRowRecord | null>(null);
  const [result, setResult] = useState<ConfirmResult | null>(null);
  const [armedDelete, setArmedDelete] = useState(false);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: importKey }),
      queryClient.invalidateQueries({ queryKey: rowsKey }),
    ]);

  const decide = useMutation({
    mutationFn: (input: { ids: string[]; status: 'approved' | 'rejected' | 'pending' }) =>
      updateImportRows(requireSupabase(), input.ids, { reviewStatus: input.status }),
    onSuccess: refresh,
  });
  const confirm = useMutation({
    mutationFn: () => confirmImport(requireSupabase(), id),
    onSuccess: async (r) => {
      setResult(r);
      await Promise.all([
        refresh(),
        queryClient.invalidateQueries({ queryKey: queryKeys.allShifts }),
        queryClient.invalidateQueries({ queryKey: queryKeys.allSchedules }),
      ]);
    },
  });
  const retry = useMutation({
    mutationFn: () => processImport(requireSupabase(), id),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: () => deleteImport(requireSupabase(), item.data!),
    onSuccess: () => router.back(),
  });
  const openOriginal = useMutation({
    mutationFn: async () =>
      Linking.openURL(await originalPdfUrl(requireSupabase(), item.data!.storagePath)),
  });

  const nameById = useMemo(
    () => new Map((members.data ?? []).map((m) => [m.membershipId, m.name])),
    [members.data],
  );

  if (item.isPending || rows.isPending) return <LoadingState fill />;
  if (item.isError || rows.isError) {
    return (
      <Screen edges={['bottom']}>
        <ErrorState
          message={t(errorKey(item.error ?? rows.error))}
          onRetry={() => {
            void item.refetch();
            void rows.refetch();
          }}
        />
      </Screen>
    );
  }

  const imp = item.data;
  const list = rows.data;
  const summary = summarize(list);
  const readOnly = imp.status !== 'needs_review';
  const approvable = bulkApprovable(list);

  return (
    <Screen edges={['bottom']} testID="screen-pdf-review">
      <Card>
        <View style={styles.headerRow}>
          <AppText variant="subheading" style={styles.flex}>
            {imp.originalFilename ?? 'PDF'}
          </AppText>
          <Badge label={t(`pdfImport.status_${imp.status}`)} tone={STATUS_TONE[imp.status]} />
        </View>
        <View style={styles.badges}>
          {imp.method ? (
            <Badge
              label={imp.method === 'ocr' ? t('pdfImport.methodOcr') : t('pdfImport.methodText')}
            />
          ) : null}
          {imp.confidence !== null ? (
            <Badge
              label={t('pdfImport.confidence', { value: Math.round(imp.confidence * 100) })}
              tone="accent"
            />
          ) : null}
          {imp.weekStart ? (
            <Badge label={t('pdfImport.week', { date: formatDayMonth(imp.weekStart, locale) })} />
          ) : null}
        </View>
        <DocumentNotes document={imp.summary?.document ?? null} />
        {imp.fileDeleted ? (
          <AppText variant="caption" tone="muted">
            {t('pdfImport.fileDeleted')}
          </AppText>
        ) : (
          <Button
            label={t('pdfImport.viewOriginal')}
            icon="document-text-outline"
            variant="ghost"
            size="sm"
            loading={openOriginal.isPending}
            onPress={() => openOriginal.mutate()}
            testID="view-original"
          />
        )}
      </Card>

      {imp.status === 'failed' || imp.status === 'uploaded' ? (
        <>
          <Notice
            tone={imp.status === 'failed' ? 'danger' : 'info'}
            message={
              imp.status === 'failed'
                ? t(errorKey({ code: imp.errorCode ?? 'processing_error' }))
                : t('pdfImport.notProcessed')
            }
            testID="import-failed"
          />
          {retry.isError ? <Notice tone="danger" message={t(errorKey(retry.error))} /> : null}
          <Button
            label={t('pdfImport.retry')}
            icon="refresh"
            loading={retry.isPending}
            onPress={() => retry.mutate()}
            fullWidth
          />
          <Button
            label={t('pdfImport.delete')}
            icon="trash-outline"
            variant="danger"
            loading={remove.isPending}
            onPress={() => remove.mutate()}
            fullWidth
          />
        </>
      ) : null}

      {result || imp.status === 'completed' ? (
        <Card variant="tonal" testID="import-confirmed">
          <EmptyState
            compact
            icon="checkmark-circle-outline"
            title={t('pdfImport.confirmedTitle')}
            message={
              result
                ? t('pdfImport.confirmedMessage', {
                    created: result.created,
                    duplicates: result.duplicates,
                  })
                : undefined
            }
            action={{
              label: t('pdfImport.openSchedule'),
              onPress: () => router.replace('/manager/schedule'),
            }}
          />
        </Card>
      ) : null}

      {imp.status === 'needs_review' ? (
        <View style={styles.counts}>
          <Badge
            label={`${t('pdfImport.pending')}: ${summary.pending}`}
            tone={summary.pending ? 'warning' : 'neutral'}
          />
          <Badge label={`${t('pdfImport.approved')}: ${summary.approved}`} tone="success" />
          <Badge label={`${t('pdfImport.rejected')}: ${summary.rejected}`} />
          {approvable.length > 0 ? (
            <Button
              testID="approve-all-valid"
              label={t('pdfImport.approveAllValid', { count: approvable.length })}
              icon="checkmark-done"
              variant="secondary"
              size="sm"
              loading={decide.isPending}
              onPress={() =>
                decide.mutate({ ids: approvable.map((r) => r.id), status: 'approved' })
              }
            />
          ) : null}
        </View>
      ) : null}

      {decide.isError ? <Notice tone="danger" message={t(errorKey(decide.error))} /> : null}

      <Section title={t('pdfImport.reviewTitle')}>
        {list.map((row) => (
          <RowCard
            key={row.id}
            row={row}
            memberName={(mid) => (mid ? nameById.get(mid) : undefined)}
            readOnly={readOnly}
            busy={decide.isPending}
            onEdit={() => setEditing(row)}
            onDecide={(status) => decide.mutate({ ids: [row.id], status })}
          />
        ))}
      </Section>

      {imp.status === 'needs_review' ? (
        <Card testID="confirm-card">
          {confirm.isError ? (
            <Notice tone="danger" message={t(errorKey(confirm.error))} testID="confirm-error" />
          ) : null}
          {summary.pending > 0 ? (
            <AppText tone="secondary">
              {t('pdfImport.confirmHintPending', { count: summary.pending })}
            </AppText>
          ) : summary.approvedWithErrors > 0 ? (
            <AppText tone="danger">
              {t('pdfImport.confirmHintErrors', { count: summary.approvedWithErrors })}
            </AppText>
          ) : summary.approved === 0 ? (
            <AppText tone="secondary">{t('pdfImport.confirmHintNone')}</AppText>
          ) : null}
          <Button
            testID="confirm-import"
            label={t('pdfImport.confirm')}
            icon="calendar-outline"
            fullWidth
            style={styles.confirm}
            disabled={!summary.canConfirm}
            loading={confirm.isPending}
            onPress={() => confirm.mutate()}
          />
          {remove.isError ? (
            <Notice tone="danger" message={t(errorKey(remove.error))} testID="delete-error" />
          ) : null}
          <Button
            testID="delete-import"
            label={armedDelete ? t('pdfImport.deleteConfirm') : t('pdfImport.delete')}
            icon="trash-outline"
            variant={armedDelete ? 'danger' : 'ghost'}
            fullWidth
            disabled={confirm.isPending}
            loading={remove.isPending}
            onPress={() => (armedDelete ? remove.mutate() : setArmedDelete(true))}
          />
        </Card>
      ) : null}

      <RowEditorSheet
        row={editing}
        members={members.data ?? []}
        onClose={() => setEditing(null)}
        invalidateKey={rowsKey}
        scope={{ businessId: imp.businessId, locationId: imp.locationId }}
      />
    </Screen>
  );
}

/** Facts from the PDF that are not shifts: opening hours, notes, skipped pages. */
function DocumentNotes({ document }: { document: ImportDocument | null }) {
  const { t } = useTranslation();
  if (!document) return null;
  const hours = [
    ...new Set(
      (document.openingHours ?? [])
        .filter((h) => h.open && h.close)
        .map((h) => `${h.open}–${h.close}`),
    ),
  ];
  const blank = (document.skippedPages ?? []).filter((p) => p.reason === 'blank');
  const notes = (document.notes ?? []).filter((n) => n.trim().length > 0);
  if (hours.length === 0 && blank.length === 0 && notes.length === 0) return null;
  return (
    <View testID="import-document-notes" style={styles.docNotes}>
      {hours.length > 0 ? (
        <AppText variant="caption" tone="secondary">
          {t('pdfImport.openingHours', { hours: hours.join(', ') })}
        </AppText>
      ) : null}
      {notes.map((note, i) => (
        <AppText key={i} variant="caption" tone="secondary">
          {t('pdfImport.pdfNote', { text: note })}
        </AppText>
      ))}
      {blank.length > 0 ? (
        <AppText variant="caption" tone="muted">
          {t('pdfImport.blankPages', { pages: blank.map((p) => p.page).join(', ') })}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  docNotes: {
    gap: spacing.xxs,
  },
  flex: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginVertical: spacing.sm,
  },
  counts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  confirm: {
    marginTop: spacing.sm,
  },
});
