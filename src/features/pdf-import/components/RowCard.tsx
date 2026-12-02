import { StyleSheet, View } from 'react-native';

import { AppText, Badge, Button, Card } from '@/shared/components';
import { useTranslation, type TranslationKey, type TranslationParams } from '@/shared/i18n';
import { colors, spacing } from '@/shared/theme';
import { formatLongDate } from '@/shared/utils/datetime';

import type { ImportRowRecord } from '../api/importApi';
import { currentIssues, rowDetails, type RowDetails, type RowIssue } from '../domain/review';

type T = (key: TranslationKey, params?: TranslationParams) => string;

export function issueLabel(issue: RowIssue, t: T): string {
  const key = `importIssues.${issue.code}` as TranslationKey;
  const text = t(key);
  return text === key ? issue.code : text;
}

/** "Break 30 min · 14:00–14:30 · from bar gap and hours" */
export function breakLabel(
  row: { breakMinutes: number | null; breakStart?: string | null },
  details: RowDetails,
  t: T,
): string {
  if (row.breakMinutes === null) return `${t('shiftEditor.breaks')}: —`;
  const parts = [t('shift.breakMinutes', { minutes: row.breakMinutes })];
  if (row.breakStart && row.breakMinutes > 0) {
    const [h, m] = row.breakStart.split(':').map(Number) as [number, number];
    const end = (h * 60 + m + row.breakMinutes) % (24 * 60);
    const pad = (n: number) => String(n).padStart(2, '0');
    parts.push(`${row.breakStart}–${pad(Math.floor(end / 60))}:${pad(end % 60)}`);
  }
  if (details.breakSource) parts.push(t(`pdfImport.breakSource_${details.breakSource}`));
  return parts.join(' · ');
}

export interface RowCardProps {
  row: ImportRowRecord;
  memberName: (id: string | null) => string | undefined;
  readOnly: boolean;
  busy: boolean;
  onEdit: () => void;
  onDecide: (status: 'approved' | 'rejected' | 'pending') => void;
}

/** One extracted shift: who, when, break, confidence, problems and the review decision. */
export function RowCard({ row, memberName, readOnly, busy, onEdit, onDecide }: RowCardProps) {
  const { t, locale } = useTranslation();
  const issues = currentIssues(row);
  const errors = issues.filter((i) => i.severity === 'error');
  const name = memberName(row.matchedMembershipId);
  const confidence = Math.round(row.confidence * 100);
  const details = rowDetails(row.metadata);

  const statusBadge = {
    pending: <Badge label={t('pdfImport.pending')} tone="neutral" />,
    approved: <Badge label={t('pdfImport.approved')} tone="success" />,
    rejected: <Badge label={t('pdfImport.rejected')} tone="neutral" />,
    imported: <Badge label={t('pdfImport.imported')} tone="accent" />,
  }[row.reviewStatus];

  return (
    <Card
      variant="outlined"
      testID={`import-row-${row.rowIndex}`}
      style={[
        row.reviewStatus === 'rejected' && styles.rejected,
        errors.length > 0 && row.reviewStatus !== 'rejected' && styles.error,
      ]}
    >
      <View style={styles.top}>
        <View style={styles.flex}>
          {name ? (
            <AppText variant="subheading">{name}</AppText>
          ) : (
            <AppText variant="subheading" tone="danger" testID={`unmatched-${row.rowIndex}`}>
              {row.extractedName
                ? t('pdfImport.unmatched', { name: row.extractedName })
                : t('pdfImport.noName')}
            </AppText>
          )}
          {name && row.extractedName && row.extractedName !== name ? (
            <AppText variant="caption" tone="muted">
              „{row.extractedName}“
            </AppText>
          ) : null}
        </View>
        {statusBadge}
      </View>

      <View style={styles.when}>
        {details.color ? (
          <View
            testID={`row-color-${row.rowIndex}`}
            accessibilityLabel={t('pdfImport.barColor', { color: details.color })}
            style={[styles.swatch, { backgroundColor: details.color }]}
          />
        ) : null}
        <AppText variant="bodyStrong" style={styles.flex}>
          {row.shiftDate ? formatLongDate(row.shiftDate, locale) : '—'} · {row.startTime ?? '--:--'}
          –{row.endTime ?? '--:--'}
        </AppText>
      </View>
      <View style={styles.meta}>
        <AppText variant="caption" tone="secondary" style={styles.flex}>
          {breakLabel(row, details, t)}
        </AppText>
        <Badge
          label={t('pdfImport.confidence', { value: confidence })}
          tone={confidence >= 85 ? 'success' : confidence >= 70 ? 'warning' : 'danger'}
        />
      </View>

      {row.sourceText ? (
        <AppText
          variant="caption"
          tone="muted"
          numberOfLines={2}
          testID={`row-source-${row.rowIndex}`}
        >
          {t('pdfImport.source', { text: row.sourceText })}
        </AppText>
      ) : null}

      {issues.length > 0 ? (
        <View style={styles.issues}>
          {issues.map((issue, i) => (
            <View key={`${issue.code}-${i}`} style={styles.issue}>
              <View
                style={[
                  styles.dot,
                  {
                    backgroundColor:
                      issue.severity === 'error'
                        ? colors.danger
                        : issue.severity === 'warning'
                          ? colors.warning
                          : colors.textMuted,
                  },
                ]}
              />
              <AppText variant="caption" tone="secondary" style={styles.flex}>
                {issueLabel(issue, t)}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}

      {!readOnly ? (
        <View style={styles.actions}>
          <Button
            label={t('pdfImport.edit')}
            icon="create-outline"
            variant="secondary"
            size="sm"
            onPress={onEdit}
            testID={`edit-row-${row.rowIndex}`}
          />
          {row.reviewStatus !== 'approved' ? (
            <Button
              label={t('pdfImport.approve')}
              icon="checkmark"
              size="sm"
              disabled={busy || errors.length > 0}
              onPress={() => onDecide('approved')}
              testID={`approve-row-${row.rowIndex}`}
            />
          ) : null}
          {row.reviewStatus !== 'rejected' ? (
            <Button
              label={t('pdfImport.reject')}
              variant="ghost"
              size="sm"
              disabled={busy}
              onPress={() => onDecide('rejected')}
              testID={`reject-row-${row.rowIndex}`}
            />
          ) : (
            <Button
              label={t('pdfImport.pending')}
              variant="ghost"
              size="sm"
              disabled={busy}
              onPress={() => onDecide('pending')}
            />
          )}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  when: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  swatch: {
    width: 12,
    height: 12,
    borderRadius: 3,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  flex: {
    flex: 1,
  },
  rejected: {
    opacity: 0.55,
  },
  error: {
    borderColor: colors.danger,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  issues: {
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  issue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
});
