import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthLayout } from '@/features/auth/components/AuthLayout';
import { useMyProfile } from '@/features/auth/hooks/useMyProfile';
import { useSignOut } from '@/features/auth/hooks/useSignOut';
import { useSessionStore } from '@/features/auth/store/sessionStore';
import { useActiveBusinessStore } from '@/features/businesses/store/activeBusinessStore';
import { displayNameSchema } from '@/features/profile/domain/displayName';
import {
  AppText,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  TextField,
} from '@/shared/components';
import { useTranslation, type TranslationKey } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';
import { spacing } from '@/shared/theme';

import { acceptInvitation, previewInvitation } from '../api/invitationApi';
import { isInvitationToken } from '../domain/inviteLink';
import { usePendingInviteStore } from '../store/pendingInviteStore';

/**
 * Opened from an invitation link (`/invite?token=…`).
 *
 * The preview only displays what the invitation says. Acceptance happens exclusively in
 * the `accept_invitation` database function, which checks the token, expiry, single use
 * and that the signed-in user's confirmed email matches the invited email.
 */
export function AcceptInvitationScreen() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ token?: string }>();
  const token = (params.token ?? '').toLowerCase();
  const validFormat = isInvitationToken(token);

  const session = useSessionStore((s) => s.session);
  const authStatus = useSessionStore((s) => s.status);
  const setPendingToken = usePendingInviteStore((s) => s.setToken);
  const accepted = usePendingInviteStore((s) => (s.accepted?.token === token ? s.accepted : null));
  const setAccepted = usePendingInviteStore((s) => s.setAccepted);
  const setPreferredBusiness = useActiveBusinessStore((s) => s.setPreferredBusiness);
  const signOut = useSignOut();
  const profile = useMyProfile();
  // The invitee chooses their display name here; as an employee they cannot change it later.
  const [fullName, setFullName] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const nameValue = fullName ?? profile.data?.fullName ?? '';

  const preview = useQuery({
    queryKey: queryKeys.invitationPreview(token),
    queryFn: () => previewInvitation(requireSupabase(), token),
    enabled: validFormat,
  });

  // Remember the invitation so it resumes after sign-in / sign-up.
  useEffect(() => {
    if (validFormat && preview.data) setPendingToken(token);
  }, [validFormat, preview.data, token, setPendingToken]);

  const accept = useMutation({
    mutationFn: (name: string) => acceptInvitation(requireSupabase(), token, name),
    onSuccess: async (membershipId) => {
      // Record success first: refreshing memberships re-mounts this route.
      setAccepted({ token, businessName: preview.data?.businessName ?? '' });
      setPendingToken(null);
      const userId = session?.user.id ?? '';
      await queryClient.invalidateQueries({ queryKey: queryKeys.profile(userId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.memberships(userId) });
      const memberships = queryClient.getQueryData<{ id: string; businessId: string }[]>(
        queryKeys.memberships(userId),
      );
      const joined = memberships?.find((m) => m.id === membershipId);
      if (joined) setPreferredBusiness(joined.businessId);
    },
  });

  if (accepted) {
    return (
      <AuthLayout
        title={t('invitations.acceptedTitle', { business: accepted.businessName })}
        testID="screen-invite-accepted"
      >
        <EmptyState
          icon="checkmark-circle-outline"
          title={t('invitations.acceptedTitle', { business: accepted.businessName })}
          message={t('invitations.acceptedMessage')}
          action={{
            label: t('auth.continue'),
            onPress: () => {
              setAccepted(null);
              router.replace('/');
            },
          }}
        />
      </AuthLayout>
    );
  }

  if (!validFormat || (preview.isSuccess && preview.data === null)) {
    return (
      <AuthLayout title={t('invitations.invalidTitle')} testID="screen-invite-invalid">
        <EmptyState
          icon="mail-unread-outline"
          title={t('invitations.invalidTitle')}
          message={t('invitations.invalidMessage')}
          action={{
            label: t('auth.continue'),
            onPress: () => {
              setPendingToken(null);
              router.replace('/');
            },
          }}
        />
      </AuthLayout>
    );
  }

  if (preview.isPending || authStatus === 'initializing') {
    return (
      <AuthLayout title={t('invitations.invitedTitle')}>
        <LoadingState message={t('invitations.checking')} />
      </AuthLayout>
    );
  }

  if (preview.isError) {
    return (
      <AuthLayout title={t('invitations.invitedTitle')}>
        <ErrorState message={t(errorKey(preview.error))} onRetry={() => preview.refetch()} />
      </AuthLayout>
    );
  }

  const invitation = preview.data;
  const businessName = invitation?.businessName ?? '';
  if (!invitation) return null;

  const signedInEmail = session?.user.email?.toLowerCase() ?? null;
  const emailMatches = signedInEmail === invitation.email;

  return (
    <AuthLayout title={t('invitations.invitedTitle')} testID="screen-invite">
      <Card>
        <View style={styles.card}>
          <AppText variant="heading">{businessName}</AppText>
          <AppText tone="secondary">
            {t('invitations.invitedBody', {
              business: businessName,
              role: t(`roles.${invitation.role}`),
            })}
          </AppText>
          <View style={styles.badges}>
            <Badge label={t(`roles.${invitation.role}`)} tone="accent" />
            {invitation.locationName ? (
              <Badge label={t('invitations.atLocation', { location: invitation.locationName })} />
            ) : null}
          </View>
          <AppText variant="caption" tone="muted">
            {t('invitations.forEmail', { email: invitation.email })}
          </AppText>
        </View>
      </Card>

      {accept.isError ? (
        <Notice tone="danger" message={t(errorKey(accept.error))} testID="invite-accept-error" />
      ) : null}

      {!session ? (
        <>
          <Notice tone="info" message={t('invitations.signInToAccept')} />
          <Button
            testID="invite-sign-up"
            label={t('auth.signUpSubmit')}
            fullWidth
            onPress={() =>
              router.push({
                pathname: '/sign-up',
                params: { email: invitation.email, business: businessName },
              })
            }
          />
          <Button
            testID="invite-sign-in"
            label={t('auth.signInSubmit')}
            variant="secondary"
            fullWidth
            onPress={() =>
              router.push({ pathname: '/sign-in', params: { email: invitation.email } })
            }
          />
        </>
      ) : emailMatches ? (
        <>
          <TextField
            testID="invite-name"
            label={t('invitations.nameLabel')}
            helperText={t('invitations.nameHelp')}
            value={nameValue}
            onChangeText={(v) => {
              setFullName(v);
              setNameError(null);
            }}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            maxLength={200}
            errorText={nameError ? t(nameError as TranslationKey) : undefined}
          />
          <Button
            testID="invite-accept"
            label={t('invitations.accept')}
            icon="checkmark"
            fullWidth
            loading={accept.isPending}
            disabled={profile.isPending}
            onPress={() => {
              const parsed = displayNameSchema.safeParse(nameValue);
              if (!parsed.success) {
                setNameError(parsed.error.issues[0]?.message ?? 'validation.required');
                return;
              }
              accept.mutate(parsed.data);
            }}
          />
        </>
      ) : (
        <>
          <Notice
            tone="warning"
            message={t('invitations.wrongAccount', {
              current: signedInEmail ?? '',
              invited: invitation.email,
            })}
          />
          <Button
            testID="invite-switch-account"
            label={t('invitations.switchAccount')}
            variant="secondary"
            fullWidth
            loading={signOut.isPending}
            onPress={() => signOut.mutate(undefined, { onSuccess: () => setPendingToken(token) })}
          />
        </>
      )}
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
});
