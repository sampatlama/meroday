import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { z } from 'zod';

import { useActiveMembership } from '@/features/auth/hooks/useAppAccess';
import { fetchLocations } from '@/features/businesses/api/businessApi';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  OptionList,
  Screen,
  ScreenHeader,
  TextField,
} from '@/shared/components';
import { useTranslation, type TranslationKey } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';
import { spacing } from '@/shared/theme';

import { createInvitation, type CreatedInvitation, type InvitableRole } from '../api/invitationApi';
import { buildInviteLink } from '../domain/inviteLink';

const ALL = '__all__';
const emailSchema = z.string().trim().toLowerCase().pipe(z.email('validation.email'));

/**
 * Owners invite managers or employees; managers invite employees to their location.
 * The role/location choices shown here are convenience only; `create_invitation`
 * enforces the same rules on the server.
 */
export function InviteMemberScreen() {
  const { t, locale } = useTranslation();
  const queryClient = useQueryClient();
  const membership = useActiveMembership();
  const isOwner = membership?.role === 'owner';
  const businessId = membership?.businessId ?? '';

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<InvitableRole>('employee');
  const [locationId, setLocationId] = useState<string>(membership?.locationId ?? ALL);
  const [emailError, setEmailError] = useState<string | undefined>();
  const [created, setCreated] = useState<(CreatedInvitation & { email: string }) | null>(null);

  const locations = useQuery({
    queryKey: queryKeys.locations([businessId]),
    queryFn: () => fetchLocations(requireSupabase(), [businessId]),
    enabled: Boolean(businessId),
  });

  const mutation = useMutation({
    mutationFn: (input: { email: string; role: InvitableRole; locationId: string | null }) =>
      createInvitation(requireSupabase(), { businessId, ...input }),
    onSuccess: (result, input) => {
      setCreated({ ...result, email: input.email });
      void queryClient.invalidateQueries({ queryKey: queryKeys.invitations(businessId) });
    },
  });

  if (!membership) return <LoadingState fill />;
  if (locations.isPending) return <LoadingState fill />;
  if (locations.isError) {
    return (
      <Screen edges={['bottom']}>
        <ErrorState message={t(errorKey(locations.error))} onRetry={() => locations.refetch()} />
      </Screen>
    );
  }

  // Managers restricted to one location can only invite there.
  const locationOptions = (
    membership.role === 'manager' && membership.locationId
      ? locations.data.filter((l) => l.id === membership.locationId)
      : locations.data
  ).map((l) => ({ value: l.id, label: l.name, description: l.address ?? undefined }));
  const canChooseAll = isOwner && role === 'manager';
  const effectiveLocation =
    locationId === ALL && !canChooseAll ? (locationOptions[0]?.value ?? ALL) : locationId;

  if (created) {
    const link = buildInviteLink(created.token, Linking.createURL);
    const date = new Intl.DateTimeFormat(locale === 'de' ? 'de-AT' : 'en-GB', {
      dateStyle: 'medium',
      timeZone: membership.timezone,
    }).format(new Date(created.expiresAt));
    return (
      <Screen edges={['bottom']} testID="screen-invite-created">
        <EmptyState
          icon="paper-plane-outline"
          title={t('invitations.createdTitle')}
          message={t('invitations.createdMessage', { email: created.email, date })}
        />
        <Card variant="outlined">
          <AppText variant="caption" tone="secondary" selectable testID="invite-link">
            {link}
          </AppText>
        </Card>
        <View style={styles.actions}>
          <Button
            testID="invite-share"
            label={t('invitations.share')}
            icon="share-outline"
            fullWidth
            onPress={() =>
              Share.share({
                message: t('invitations.shareMessage', { business: membership.businessName, link }),
              })
            }
          />
          <Button
            label={t('invitations.inviteAnother')}
            variant="secondary"
            fullWidth
            onPress={() => {
              setCreated(null);
              setEmail('');
              mutation.reset();
            }}
          />
          <Button label={t('invitations.done')} variant="ghost" onPress={() => router.back()} />
        </View>
      </Screen>
    );
  }

  const submit = () => {
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setEmailError(t((parsed.error.issues[0]?.message ?? 'validation.email') as TranslationKey));
      return;
    }
    setEmailError(undefined);
    mutation.mutate({
      email: parsed.data,
      role,
      locationId: effectiveLocation === ALL ? null : effectiveLocation,
    });
  };

  return (
    <Screen edges={['bottom']} testID="screen-invite-member">
      <ScreenHeader
        title={t('invitations.inviteTitle')}
        subtitle={t('invitations.inviteSubtitle')}
      />
      {mutation.isError ? (
        <Notice tone="danger" message={t(errorKey(mutation.error))} testID="invite-error" />
      ) : null}
      <TextField
        testID="invite-email"
        label={t('invitations.email')}
        value={email}
        onChangeText={setEmail}
        errorText={emailError}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
      />
      {isOwner ? (
        <View style={styles.group}>
          <AppText variant="label" tone="secondary">
            {t('invitations.role')}
          </AppText>
          <OptionList<InvitableRole>
            testID="invite-role"
            accessibilityLabel={t('invitations.role')}
            value={role}
            onChange={setRole}
            options={[
              {
                value: 'employee',
                label: t('roles.employee'),
                description: t('invitations.employeeHint'),
              },
              {
                value: 'manager',
                label: t('roles.manager'),
                description: t('invitations.managerHint'),
              },
            ]}
          />
        </View>
      ) : null}
      <View style={styles.group}>
        <AppText variant="label" tone="secondary">
          {t('invitations.location')}
        </AppText>
        <OptionList<string>
          testID="invite-location"
          accessibilityLabel={t('invitations.location')}
          value={effectiveLocation}
          onChange={setLocationId}
          options={[
            ...(canChooseAll ? [{ value: ALL, label: t('invitations.allLocations') }] : []),
            ...locationOptions,
          ]}
        />
      </View>
      <Button
        testID="invite-submit"
        label={t('invitations.createSubmit')}
        icon="paper-plane-outline"
        onPress={submit}
        loading={mutation.isPending}
        fullWidth
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: spacing.xs,
  },
  actions: {
    gap: spacing.sm,
    alignItems: 'center',
  },
});
