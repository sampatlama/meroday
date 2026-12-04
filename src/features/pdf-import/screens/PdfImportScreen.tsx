import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useActiveMembership } from '@/features/auth/hooks/useAppAccess';
import { fetchLocations } from '@/features/businesses/api/businessApi';
import {
  AppText,
  Badge,
  Button,
  Card,
  ChipSelect,
  ErrorState,
  IconButton,
  ListItem,
  LoadingState,
  Notice,
  Screen,
  ScreenHeader,
  Section,
  SkeletonCard,
  type BadgeTone,
} from '@/shared/components';
import { useTranslation, type TranslationKey } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';
import { spacing } from '@/shared/theme';

import {
  ImportProcessingError,
  deleteImport,
  deleteOriginalPdf,
  fetchImports,
  processImport,
  uploadRoster,
  type ImportStatus,
  type PdfImport,
} from '../api/importApi';
import { checkPdfFile } from '../domain/file';

type Phase = 'idle' | 'checking' | 'uploading' | 'processing';
type Problem = { file: string | null; key: TranslationKey };

export const STATUS_TONE: Record<ImportStatus, BadgeTone> = {
  uploaded: 'neutral',
  processing: 'accent',
  needs_review: 'warning',
  completed: 'success',
  failed: 'danger',
};

/** Step 1–2: choose a location and upload a roster PDF. */
export function PdfImportScreen() {
  const { t, locale } = useTranslation();
  const queryClient = useQueryClient();
  const membership = useActiveMembership();
  const businessId = membership?.businessId ?? '';

  const locations = useQuery({
    queryKey: queryKeys.locations([businessId]),
    queryFn: () => fetchLocations(requireSupabase(), [businessId]),
    enabled: Boolean(businessId),
  });
  const scoped = useMemo(
    () =>
      (locations.data ?? []).filter(
        (l) =>
          !(membership?.role === 'manager' && membership.locationId) ||
          l.id === membership.locationId,
      ),
    [locations.data, membership],
  );
  const [picked, setPicked] = useState<string | null>(null);
  const locationId =
    scoped.find((l) => l.id === picked)?.id ?? membership?.locationId ?? scoped[0]?.id ?? null;

  const history = useQuery({
    queryKey: ['pdfImports', locationId],
    queryFn: () => fetchImports(requireSupabase(), locationId!),
    enabled: Boolean(locationId),
  });

  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState<string | null>(null);
  const [problems, setProblems] = useState<Problem[]>([]);
  // Two taps to delete: the first arms the row, the second deletes.
  const [armedId, setArmedId] = useState<string | null>(null);
  const remove = useMutation({
    // A completed import keeps its record and shifts; only its PDF can go.
    mutationFn: (item: PdfImport) =>
      item.status === 'completed'
        ? deleteOriginalPdf(requireSupabase(), item)
        : deleteImport(requireSupabase(), item),
    onMutate: () => setProblems([]),
    onError: (error) => setProblems([{ file: null, key: errorKey(error) }]),
    onSettled: async () => {
      setArmedId(null);
      await queryClient.invalidateQueries({ queryKey: ['pdfImports', locationId] });
    },
  });

  /** Checks, uploads and processes one file. Returns the import to open. */
  const importFile = async (asset: DocumentPicker.DocumentPickerAsset, target: string) => {
    setPhase('checking');
    const bytes = new Uint8Array(await (await fetch(asset.uri)).arrayBuffer());
    const fileProblem = checkPdfFile({
      name: asset.name,
      size: asset.size ?? bytes.byteLength,
      mimeType: asset.mimeType,
      head: bytes.subarray(0, 8),
    });
    if (fileProblem) {
      throw { code: fileProblem === 'tooLarge' ? 'too_large' : 'not_pdf' };
    }

    setPhase('uploading');
    const client = requireSupabase();
    const importId = await uploadRoster(client, {
      businessId,
      locationId: target,
      fileName: asset.name,
      bytes,
    });

    setPhase('processing');
    try {
      await processImport(client, importId);
    } catch (error) {
      if (error instanceof ImportProcessingError && error.existingImportId) {
        return { id: error.existingImportId, existing: true };
      }
      throw error;
    } finally {
      void queryClient.invalidateQueries({ queryKey: ['pdfImports', locationId] });
    }
    return { id: importId, existing: false };
  };

  const start = useMutation({
    mutationFn: async () => {
      setProblems([]);
      const picked = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: true,
      });
      if (picked.canceled) return null;
      const failed: Problem[] = [];
      let last: { id: string; existing: boolean } | null = null;
      // One after another; a file that fails does not stop the others.
      for (const [index, asset] of picked.assets.entries()) {
        setProgress(picked.assets.length > 1 ? `${index + 1}/${picked.assets.length}` : null);
        try {
          last = await importFile(asset, locationId!);
          if (last.existing && picked.assets.length > 1) {
            failed.push({ file: asset.name, key: 'errors.importDuplicate' });
          }
        } catch (error) {
          failed.push({ file: asset.name, key: errorKey(error) });
        }
      }
      setProblems(failed);
      // A single file opens straight away; several stay in the list.
      return picked.assets.length === 1 ? last : null;
    },
    onSuccess: (opened) => {
      if (opened) {
        router.push({
          pathname: '/pdf-import/[id]',
          params: { id: opened.id, ...(opened.existing ? { existing: '1' } : {}) },
        });
      }
    },
    onError: (error) => setProblems([{ file: null, key: errorKey(error) }]),
    onSettled: () => {
      setPhase('idle');
      setProgress(null);
    },
  });

  if (!membership || locations.isPending) return <LoadingState fill />;
  if (locations.isError) {
    return (
      <Screen edges={['bottom']}>
        <ErrorState message={t(errorKey(locations.error))} onRetry={() => locations.refetch()} />
      </Screen>
    );
  }

  const busy = phase !== 'idle';
  const formatDate = (iso: string) =>
    new Intl.DateTimeFormat(locale === 'de' ? 'de-AT' : 'en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: membership.timezone,
    }).format(new Date(iso));

  return (
    <Screen edges={['bottom']} testID="screen-pdf-import">
      <ScreenHeader title={t('pdfImport.title')} subtitle={t('pdfImport.subtitle')} />

      {scoped.length > 1 ? (
        <ChipSelect
          testID="import-location"
          layout="scroll"
          accessibilityLabel={t('schedule.location')}
          value={locationId}
          onChange={setPicked}
          disabled={busy}
          options={scoped.map((l) => ({ value: l.id, label: l.name }))}
        />
      ) : null}

      {problems.map((p, index) => (
        <Notice
          key={index}
          tone="danger"
          message={p.file ? `${p.file}: ${t(p.key)}` : t(p.key)}
          testID="import-problem"
        />
      ))}

      <Card>
        {busy ? (
          <LoadingState
            message={[
              progress,
              phase === 'checking'
                ? t('pdfImport.checking')
                : phase === 'uploading'
                  ? t('pdfImport.uploading')
                  : t('pdfImport.processing'),
            ]
              .filter(Boolean)
              .join(' · ')}
          />
        ) : (
          <Button
            testID="import-choose"
            label={t('pdfImport.choose')}
            icon="document-attach-outline"
            fullWidth
            disabled={!locationId}
            onPress={() => start.mutate()}
          />
        )}
      </Card>

      <Section title={t('pdfImport.history')}>
        {history.isPending ? (
          <SkeletonCard />
        ) : history.isError ? (
          <ErrorState message={t(errorKey(history.error))} onRetry={() => history.refetch()} />
        ) : history.data.length === 0 ? (
          <AppText tone="muted">{t('pdfImport.noHistory')}</AppText>
        ) : (
          <Card padding="lg" style={styles.list}>
            {history.data.map((item, index) => (
              <ListItem
                key={item.id}
                testID={`import-${item.id}`}
                title={item.originalFilename ?? 'PDF'}
                subtitle={[
                  formatDate(item.createdAt),
                  item.summary?.rows !== undefined
                    ? t('pdfImport.rowsSummary', {
                        rows: item.summary.rows,
                        unmatched: item.summary.unmatched ?? 0,
                      })
                    : null,
                  item.fileDeleted ? t('pdfImport.fileDeletedShort') : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                trailing={
                  <View style={styles.trailing}>
                    <View style={styles.badge}>
                      <Badge
                        label={t(`pdfImport.status_${item.status}`)}
                        tone={STATUS_TONE[item.status]}
                      />
                    </View>
                    {item.status === 'uploaded' ||
                    item.status === 'failed' ||
                    item.status === 'needs_review' ||
                    (item.status === 'completed' && !item.fileDeleted) ? (
                      armedId === item.id ? (
                        <Button
                          testID={`import-delete-confirm-${item.id}`}
                          label={
                            item.status === 'completed'
                              ? t('pdfImport.deleteFileShort')
                              : t('pdfImport.deleteConfirm')
                          }
                          variant="danger"
                          size="sm"
                          loading={remove.isPending}
                          onPress={() => remove.mutate(item)}
                        />
                      ) : (
                        <IconButton
                          testID={`import-delete-${item.id}`}
                          icon="trash-outline"
                          size="sm"
                          accessibilityLabel={
                            item.status === 'completed'
                              ? t('pdfImport.deleteFile')
                              : t('pdfImport.delete')
                          }
                          onPress={() => setArmedId(item.id)}
                        />
                      )
                    ) : null}
                  </View>
                }
                onPress={() =>
                  router.push({ pathname: '/pdf-import/[id]', params: { id: item.id } })
                }
                divider={index < history.data.length - 1}
              />
            ))}
          </Card>
        )}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingVertical: spacing.xs,
  },
  trailing: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  badge: {
    maxWidth: 140,
  },
});
