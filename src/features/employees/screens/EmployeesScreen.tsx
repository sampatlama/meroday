import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';

import { useActiveMembership } from '@/features/auth/hooks/useAppAccess';
import {
  fetchPendingInvitations,
  revokeInvitation,
} from '@/features/invitations/api/invitationApi';
import { canRenameMember, EditNameSheet, useAvatarUrls, useRenameMember } from '@/features/profile';
import { fetchCatalog, fetchRosterMembers } from '@/features/scheduling/api/scheduleApi';
import type { RosterMember } from '@/features/scheduling/domain/roster';
import {
  AppText,
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  ListItem,
  Notice,
  Screen,
  ScreenHeader,
  Section,
  SkeletonCard,
  TextField,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';

import { fetchTeam, makeOwner, type TeamMember } from '../api/teamApi';
import { ChangeRequestReview } from '../components/ChangeRequestReview';
import { MemberAssignmentSheet } from '../components/MemberAssignmentSheet';

/** Manager/owner "Team" tab: real members, pending invitations and the invite action. */
export function EmployeesScreen() {
  const { t, locale } = useTranslation();
  const queryClient = useQueryClient();
  const membership = useActiveMembership();
  const businessId = membership?.businessId ?? '';
  const [query, setQuery] = useState('');
  const [assigning, setAssigning] = useState<RosterMember | null>(null);
  const [promoting, setPromoting] = useState<TeamMember | null>(null);
  const isOwner = membership?.role === 'owner';
  const [renaming, setRenaming] = useState<TeamMember | null>(null);
  const rename = useRenameMember(businessId);
  const actor = membership
    ? { membershipId: membership.id, role: membership.role, locationId: membership.locationId }
    : null;

  const team = useQuery({
    queryKey: queryKeys.team(businessId),
    queryFn: () => fetchTeam(requireSupabase(), businessId),
    enabled: Boolean(businessId),
  });
  // Department and default position per member, for display and assignment.
  const rosterMembers = useQuery({
    queryKey: queryKeys.rosterMembers(businessId),
    queryFn: () => fetchRosterMembers(requireSupabase(), businessId),
    enabled: Boolean(businessId),
  });
  const catalog = useQuery({
    queryKey: queryKeys.catalog(businessId),
    queryFn: () => fetchCatalog(requireSupabase(), businessId),
    enabled: Boolean(businessId),
  });
  const rosterById = new Map((rosterMembers.data ?? []).map((m) => [m.membershipId, m]));
  const departmentName = new Map((catalog.data?.departments ?? []).map((d) => [d.id, d.name]));
  const positionName = new Map((catalog.data?.positions ?? []).map((p) => [p.id, p.name]));

  const invitations = useQuery({
    queryKey: queryKeys.invitations(businessId),
    queryFn: () => fetchPendingInvitations(requireSupabase(), businessId),
    enabled: Boolean(businessId),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => revokeInvitation(requireSupabase(), id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.invitations(businessId) }),
  });

  const promote = useMutation({
    mutationFn: (membershipId: string) => makeOwner(requireSupabase(), membershipId),
    onSuccess: () => {
      setPromoting(null);
      return queryClient.invalidateQueries({ queryKey: queryKeys.team(businessId) });
    },
  });

  const avatarUrls = useAvatarUrls((team.data ?? []).map((m) => m.avatarPath));

  const results = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return (team.data ?? []).filter(
      (m) =>
        !q ||
        m.fullName.toLocaleLowerCase().includes(q) ||
        (m.email ?? '').toLocaleLowerCase().includes(q),
    );
  }, [team.data, query]);

  const formatDate = (iso: string) =>
    new Intl.DateTimeFormat(locale === 'de' ? 'de-AT' : 'en-GB', {
      dateStyle: 'medium',
      timeZone: membership?.timezone,
    }).format(new Date(iso));

  return (
    <Screen testID="screen-manager-employees">
      <ScreenHeader
        title={t('team.title')}
        actions={
          <Button
            testID="team-invite"
            label={t('team.invite')}
            icon="person-add-outline"
            size="sm"
            onPress={() => router.push('/invite-member')}
          />
        }
      />

      {team.isPending ? (
        <>
          <SkeletonCard />
          <SkeletonCard />
        </>
      ) : team.isError ? (
        <Card>
          <ErrorState message={t(errorKey(team.error))} onRetry={() => team.refetch()} />
        </Card>
      ) : (
        <>
          <TextField
            testID="employee-search"
            label={t('team.searchLabel')}
            placeholder={t('team.searchPlaceholder')}
            leftIcon="search-outline"
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            autoCapitalize="none"
          />
          <Section title={`${t('team.members')} (${team.data.length})`}>
            {promoting ? (
              <Card testID="team-make-owner-confirm">
                <AppText>{t('team.makeOwnerConfirm', { name: promoting.fullName })}</AppText>
                {promote.isError ? (
                  <Notice tone="danger" message={t(errorKey(promote.error))} />
                ) : null}
                <Button
                  testID="team-make-owner-confirm-button"
                  label={t('team.makeOwnerAction')}
                  loading={promote.isPending}
                  onPress={() => promote.mutate(promoting.membershipId)}
                />
                <Button
                  label={t('account.cancel')}
                  variant="ghost"
                  disabled={promote.isPending}
                  onPress={() => setPromoting(null)}
                />
              </Card>
            ) : null}
            {results.length === 0 ? (
              <Card>
                <EmptyState
                  compact
                  icon="search-outline"
                  title={t('team.noResultsTitle')}
                  message={t('team.noResultsMessage', { query: query.trim() })}
                />
              </Card>
            ) : (
              <Card padding="lg" style={{ paddingVertical: 4 }}>
                {results.map((member, index) => (
                  <ListItem
                    key={member.membershipId}
                    testID={`team-member-${member.membershipId}`}
                    title={member.fullName}
                    subtitle={[
                      member.email,
                      member.locationName,
                      departmentName.get(rosterById.get(member.membershipId)?.departmentId ?? ''),
                      positionName.get(
                        rosterById.get(member.membershipId)?.defaultPositionId ?? '',
                      ),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    onPress={
                      rosterById.has(member.membershipId) && catalog.data
                        ? () => setAssigning(rosterById.get(member.membershipId)!)
                        : undefined
                    }
                    leading={
                      <Avatar
                        name={member.fullName}
                        uri={member.avatarPath ? avatarUrls.data?.[member.avatarPath] : null}
                      />
                    }
                    trailing={
                      <>
                        {actor &&
                        canRenameMember(actor, {
                          membershipId: member.membershipId,
                          role: member.role,
                          locationId: member.locationId,
                        }) ? (
                          <IconButton
                            testID={`team-edit-name-${member.membershipId}`}
                            icon="create-outline"
                            accessibilityLabel={`${t('team.editName')}: ${member.fullName}`}
                            onPress={() => {
                              rename.reset();
                              setRenaming(member);
                            }}
                          />
                        ) : null}
                        {member.role !== 'employee' ? (
                          <Badge label={t(`roles.${member.role}`)} tone="accent" />
                        ) : null}
                        {isOwner && member.role !== 'owner' ? (
                          <Button
                            testID={`team-make-owner-${member.membershipId}`}
                            label={t('team.makeOwner')}
                            variant="ghost"
                            size="sm"
                            onPress={() => {
                              promote.reset();
                              setPromoting(member);
                            }}
                          />
                        ) : null}
                      </>
                    }
                    divider={index < results.length - 1}
                  />
                ))}
              </Card>
            )}
            {team.data.length === 1 && !query ? (
              <Card variant="tonal">
                <EmptyState
                  compact
                  icon="people-outline"
                  title={t('team.onlyYouTitle')}
                  message={t('team.onlyYouMessage')}
                  action={{ label: t('team.invite'), onPress: () => router.push('/invite-member') }}
                />
              </Card>
            ) : null}
          </Section>
        </>
      )}

      {membership ? (
        <ChangeRequestReview businessId={businessId} ownMembershipId={membership.id} />
      ) : null}

      <Section title={t('invitations.pending')}>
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
        ) : invitations.data.length === 0 ? (
          <AppText tone="muted">{t('invitations.noPending')}</AppText>
        ) : (
          <Card padding="lg" style={{ paddingVertical: 4 }}>
            {invitations.data.map((inv, index) => (
              <ListItem
                key={inv.id}
                testID={`pending-invite-${inv.id}`}
                title={inv.email ?? t('invitations.qrInvitation')}
                subtitle={`${t(`roles.${inv.role}`)} · ${t('invitations.expires', { date: formatDate(inv.expiresAt) })}`}
                trailing={
                  <Button
                    label={t('invitations.revoke')}
                    variant="ghost"
                    size="sm"
                    loading={revoke.isPending && revoke.variables === inv.id}
                    onPress={() => revoke.mutate(inv.id)}
                  />
                }
                divider={index < invitations.data.length - 1}
              />
            ))}
          </Card>
        )}
        <Button
          testID="team-all-invitations"
          label={t('invitations.viewAll')}
          variant="ghost"
          size="sm"
          onPress={() => router.push('/invitations')}
        />
      </Section>
      <EditNameSheet
        visible={renaming !== null}
        testID="team-edit-name-sheet"
        title={t('team.editNameTitle', { name: renaming?.fullName ?? '' })}
        note={t('team.editNameAudited')}
        initialName={renaming?.fullName ?? ''}
        saving={rename.isPending}
        error={rename.error}
        onSubmit={(fullName) =>
          renaming &&
          rename.mutate(
            { membershipId: renaming.membershipId, fullName },
            { onSuccess: () => setRenaming(null) },
          )
        }
        onClose={() => setRenaming(null)}
      />
      {catalog.data ? (
        <MemberAssignmentSheet
          member={assigning}
          businessId={businessId}
          catalog={catalog.data}
          onClose={() => setAssigning(null)}
        />
      ) : null}
    </Screen>
  );
}
