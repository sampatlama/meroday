import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';

import { fetchPendingChangeRequests, reviewChangeRequest } from '@/features/profile/api/profileApi';
import { AppText, Button, Card, Notice, Section } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';
import { spacing } from '@/shared/theme';

const pendingKey = (businessId: string) => ['changeRequests', 'pending', businessId] as const;

/**
 * Correction requests from members this owner/manager is responsible for (RLS decides which).
 * Approving a name request applies it right away; other fields are edited by the reviewer.
 */
export function ChangeRequestReview({
  businessId,
  ownMembershipId,
}: {
  businessId: string;
  ownMembershipId: string;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const requests = useQuery({
    queryKey: pendingKey(businessId),
    queryFn: () => fetchPendingChangeRequests(requireSupabase(), businessId, ownMembershipId),
    enabled: Boolean(businessId && ownMembershipId),
  });
  const review = useMutation({
    mutationFn: (input: { requestId: string; approve: boolean }) =>
      reviewChangeRequest(requireSupabase(), input),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: pendingKey(businessId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.team(businessId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.rosterMembers(businessId) }),
      ]),
  });

  if (!requests.data || requests.data.length === 0) return null;

  return (
    <Section title={`${t('team.changeRequests')} (${requests.data.length})`}>
      {review.isError ? <Notice tone="danger" message={t(errorKey(review.error))} /> : null}
      {requests.data.map((r) => (
        <Card key={r.id} padding="lg" testID={`change-request-${r.id}`}>
          <AppText variant="label">
            {t('team.requestFrom', {
              name: r.memberName ?? '—',
              field: t(`settings.fields.${r.field}`),
            })}
          </AppText>
          <AppText>{t('team.requestedValue', { value: r.requestedValue })}</AppText>
          {r.reason ? (
            <AppText variant="caption" tone="secondary">
              {t('team.requestReason', { reason: r.reason })}
            </AppText>
          ) : null}
          <AppText variant="caption" tone="muted">
            {r.field === 'full_name' ? t('team.approveNameHint') : t('team.approveOtherHint')}
          </AppText>
          <View style={styles.actions}>
            <Button
              testID={`change-request-approve-${r.id}`}
              label={t('team.approve')}
              icon="checkmark"
              size="sm"
              loading={
                review.isPending && review.variables?.requestId === r.id && review.variables.approve
              }
              disabled={review.isPending}
              onPress={() => review.mutate({ requestId: r.id, approve: true })}
            />
            <Button
              testID={`change-request-reject-${r.id}`}
              label={t('team.reject')}
              variant="ghost"
              size="sm"
              loading={
                review.isPending &&
                review.variables?.requestId === r.id &&
                !review.variables.approve
              }
              disabled={review.isPending}
              onPress={() => review.mutate({ requestId: r.id, approve: false })}
            />
          </View>
        </Card>
      ))}
    </Section>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
});
