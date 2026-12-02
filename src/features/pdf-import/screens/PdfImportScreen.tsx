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
  deleteImport,
  fetchImports,
  processImport,
  uploadRoster,
  type ImportStatus,
  type PdfImport,
} from '../api/importApi';
import { checkPdfFile } from '../domain/file';

type Phase = 'idle' | 'checking' | 'uploading' | 'processing';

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
  const [problem, setProblem] = useState<TranslationKey | null>(null);
  // Two taps to delete: the first arms the row, the second deletes the unfinished import.
  const [armedId, setArmedId] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: (item: PdfImport) => deleteImport(requireSupabase(), item),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pdfImports', locationId] }),
    onError: (error) => setProblem(errorKey(error)),
    onSettled: () => setArmedId(null),
  });

  const start = useMutation({
    mutationFn: async () => {
      setProblem(null);
      const picked = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets[0]) return null;
      const asset = picked.assets[0];

      setPhase('checking');
      const bytes = new Uint8Array(await (await fetch(asset.uri)).arrayBuffer());
      const fileProblem = checkPdfFile({
        name: asset.name,
        size: asset.size ?? bytes.byteLength,
        mimeType: asset.mimeType,
        head: bytes.subarray(0, 8),
      });
      if (fileProblem) {
        setProblem(fileProblem === 'tooLarge' ? 'errors.importTooLarge' : 'errors.importNotPdf');
        return null;
      }

      setPhase('uploading');
      const client = requireSupabase();
      const importId = await uploadRoster(client, {
        businessId,
        locationId: locationId!,
        fileName: asset.name,
        bytes,
      });

      setPhase('processing');
      try {
        await processImport(client, importId);
      } finally {
        void queryClient.invalidateQueries({ queryKey: ['pdfImports', locationId] });
      }
      return importId;
    },
    onSuccess: (importId) => {
      setPhase('idle');
      if (importId) router.push({ pathname: '/pdf-import/[id]', params: { id: importId } });
    },
    onError: (error) => {
      setPhase('idle');
      setProblem(errorKey(error));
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

      {problem ? <Notice tone="danger" message={t(problem)} testID="import-problem" /> : null}

      <Card>
        {busy ? (
          <LoadingState
            message={
              phase === 'checking'
                ? t('pdfImport.checking')
                : phase === 'uploading'
                  ? t('pdfImport.uploading')
                  : t('pdfImport.processing')
            }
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
                    item.status === 'needs_review' ? (
                      armedId === item.id ? (
                        <Button
                          testID={`import-delete-confirm-${item.id}`}
                          label={t('pdfImport.deleteConfirm')}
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
                          accessibilityLabel={t('pdfImport.delete')}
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
