import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useActiveMembership } from '@/features/auth/hooks/useAppAccess';
import { fetchLocations } from '@/features/businesses/api/businessApi';
import {
  Badge,
  Button,
  Card,
  ChipSelect,
  EmptyState,
  ErrorState,
  Icon,
  ListItem,
  LoadingState,
  Notice,
  Screen,
  SkeletonCard,
  type BadgeTone,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';
import { spacing } from '@/shared/theme';

import { fetchInvitations, revokeInvitation, type ManagedInvitation } from '../api/invitationApi';
import {
  filterInvitations,
  invitationDisplayStatus,
  type InvitationDisplayStatus,
  type InvitationFilter,
} from '../domain/invitationStatus';

const STATUS_TONE: Record<InvitationDisplayStatus, BadgeTone> = {
  pending: 'success',
  accepted: 'accent',
  expired: 'warning',
  revoked: 'danger',
};

const STATUS_LABEL = {
  pending: 'invitations.statusPending',
  accepted: 'invitations.statusAccepted',
  expired: 'invitations.statusExpired',
  revoked: 'invitations.statusRevoked',
} as const;

/**
 * Every email and QR invitation the current user may manage (RLS decides which), grouped
 * by state. Pending ones can be revoked here.
 */
export function InvitationsScreen() {
  const { t, locale } = useTranslation();
  const queryClient = useQueryClient();
  const membership = useActiveMembership();
  const businessId = membership?.businessId ?? '';
  const [filter, setFilter] = useState<InvitationFilter>('pending');

  const invitations = useQuery({
    queryKey: queryKeys.allInvitations(businessId),
    queryFn: () => fetchInvitations(requireSupabase(), businessId),
    enabled: Boolean(businessId),
  });
  const locations = useQuery({
    queryKey: queryKeys.locations([businessId]),
    queryFn: () => fetchLocations(requireSupabase(), [businessId]),
    enabled: Boolean(businessId),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => revokeInvitation(requireSupabase(), id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.invitations(businessId) }),
  });

  const now = useMemo(() => new Date(), [invitations.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(
    () => filterInvitations(invitations.data ?? [], filter, now),
    [invitations.data, filter, now],
  );
  const locationName = new Map((locations.data ?? []).map((l) => [l.id, l.name]));

  if (!membership) return <LoadingState fill />;

  const formatDate = (iso: string) =>
    new Intl.DateTimeFormat(locale === 'de' ? 'de-AT' : 'en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: membership.timezone,
    }).format(new Date(iso));

  const describe = (inv: ManagedInvitation, status: InvitationDisplayStatus) => {
    const parts = [t(`roles.${inv.role}`)];
    if (inv.locationId && locationName.get(inv.locationId)) {
      parts.push(locationName.get(inv.locationId)!);
    }
    if (status === 'accepted' && inv.acceptedAt) {
      parts.push(t('invitations.acceptedOn', { date: formatDate(inv.acceptedAt) }));
    } else if (status === 'revoked' && inv.revokedAt) {
      parts.push(t('invitations.revokedOn', { date: formatDate(inv.revokedAt) }));
    } else if (status === 'expired') {
      parts.push(t('invitations.expiredOn', { date: formatDate(inv.expiresAt) }));
    } else {
      parts.push(t('invitations.expires', { date: formatDate(inv.expiresAt) }));
    }
    return parts.join(' · ');
  };

  return (
    <Screen edges={['bottom']} testID="screen-invitations">
      <View style={styles.toolbar}>
        <ChipSelect<InvitationFilter>
          testID="invitations-filter"
          accessibilityLabel={t('invitations.allTitle')}
          value={filter}
          onChange={setFilter}
          layout="scroll"
          options={[
            { value: 'pending', label: t('invitations.statusPending') },
            { value: 'accepted', label: t('invitations.statusAccepted') },
            { value: 'expired', label: t('invitations.statusExpired') },
            { value: 'revoked', label: t('invitations.statusRevoked') },
            { value: 'all', label: t('invitations.filterAll') },
          ]}
        />
        <Button
          testID="invitations-new"
          label={t('team.invite')}
          icon="person-add-outline"
          size="sm"
          onPress={() => router.push('/invite-member')}
        />
      </View>

      {revoke.isError ? <Notice tone="danger" message={t(errorKey(revoke.error))} /> : null}

      {invitations.isPending ? (
        <SkeletonCard />
      ) : invitations.isError ? (
        <Card>
          <ErrorState
            message={t(errorKey(invitations.error))}
            onRetry={() => invitations.refetch()}
          />
        </Card>
      ) : rows.length === 0 ? (
        <Card variant="tonal">
          <EmptyState compact icon="mail-open-outline" title={t('invitations.emptyFilter')} />
        </Card>
      ) : (
        <Card padding="lg" style={styles.list}>
          {rows.map((inv, index) => {
            const status = invitationDisplayStatus(inv, now);
            return (
              <ListItem
                key={inv.id}
                testID={`invitation-${inv.id}`}
                leading={
                  <Icon name={inv.kind === 'link' ? 'qr-code-outline' : 'mail-outline'} size={22} />
                }
                title={inv.email ?? t('invitations.qrInvitation')}
                subtitle={describe(inv, status)}
                trailing={
                  <View style={styles.trailing}>
                    <Badge label={t(STATUS_LABEL[status])} tone={STATUS_TONE[status]} />
                    {status === 'pending' ? (
                      <Button
                        testID={`invitation-revoke-${inv.id}`}
                        label={t('invitations.revoke')}
                        variant="ghost"
                        size="sm"
                        loading={revoke.isPending && revoke.variables === inv.id}
                        onPress={() => revoke.mutate(inv.id)}
                      />
                    ) : null}
                  </View>
                }
                divider={index < rows.length - 1}
              />
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  toolbar: {
    gap: spacing.md,
  },
  list: {
    paddingVertical: 4,
  },
  trailing: {
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
});
