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

import { acceptInvitation, inspectInvitation } from '../api/invitationApi';
import { LinkInviteOnboarding } from '../components/LinkInviteOnboarding';
import { isInvitationToken } from '../domain/inviteLink';
import { usePendingInviteStore } from '../store/pendingInviteStore';

/**
 * Opened from an invitation link (`/invite?token=…`), including QR codes.
 *
 * The preview only displays what the invitation says (or why it can't be used). Acceptance
 * happens exclusively in the `accept_invitation` database function, which checks the token,
 * expiry and single use, plus the email binding (email invitations) or an email verified
 * by code in this session (QR / link invitations).
 */
export function AcceptInvitationScreen() {
  const { t, locale } = useTranslation();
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
    queryKey: queryKeys.invitationInspection(token),
    queryFn: () => inspectInvitation(requireSupabase(), token),
    enabled: validFormat,
  });
  const usable = preview.data?.state === 'valid';

  // Remember the invitation so it resumes after sign-in / sign-up; forget a dead one so
  // the entry route doesn't keep sending the user back to it.
  const dead = preview.isSuccess && !usable;
  useEffect(() => {
    if (validFormat && usable) setPendingToken(token);
    if (dead && usePendingInviteStore.getState().token === token) setPendingToken(null);
  }, [validFormat, usable, dead, token, setPendingToken]);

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

  if (!validFormat || (preview.isSuccess && !usable)) {
    const state = preview.data?.state;
    const copy =
      state === 'expired'
        ? {
            title: t('invitations.stateExpiredTitle'),
            message: t('invitations.stateExpiredMessage'),
            icon: 'time-outline' as const,
            testID: 'screen-invite-expired',
          }
        : state === 'revoked'
          ? {
              title: t('invitations.stateRevokedTitle'),
              message: t('invitations.stateRevokedMessage'),
              icon: 'close-circle-outline' as const,
              testID: 'screen-invite-revoked',
            }
          : state === 'used'
            ? {
                title: t('invitations.stateUsedTitle'),
                message: t('invitations.stateUsedMessage'),
                icon: 'checkmark-done-outline' as const,
                testID: 'screen-invite-used',
              }
            : {
                title: t('invitations.invalidTitle'),
                message: t('invitations.invalidMessage'),
                icon: 'mail-unread-outline' as const,
                testID: 'screen-invite-invalid',
              };
    return (
      <AuthLayout title={copy.title} testID={copy.testID}>
        <EmptyState
          icon={copy.icon}
          title={copy.title}
          message={copy.message}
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

  const expiresLabel = invitation.expiresAt
    ? new Intl.DateTimeFormat(locale === 'de' ? 'de-AT' : 'en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Europe/Vienna',
      }).format(new Date(invitation.expiresAt))
    : null;

  if (invitation.kind === 'link') {
    return (
      <AuthLayout title={t('invitations.invitedTitle')} testID="screen-invite-link">
        <Card>
          <View style={styles.card}>
            <AppText variant="heading" testID="invite-business-name">
              {businessName}
            </AppText>
            <AppText tone="secondary">
              {t('invitations.linkInvitedBody', { business: businessName })}
            </AppText>
            <View style={styles.badges}>
              <Badge label={t('roles.employee')} tone="accent" />
              {invitation.locationName ? (
                <Badge label={t('invitations.atLocation', { location: invitation.locationName })} />
              ) : null}
            </View>
            {expiresLabel ? (
              <AppText variant="caption" tone="muted">
                {t('invitations.validUntil', { date: expiresLabel })}
              </AppText>
            ) : null}
          </View>
        </Card>
        <LinkInviteOnboarding token={token} businessName={businessName} />
      </AuthLayout>
    );
  }

  // Email invitations always carry the invited address.
  const invitedEmail = invitation.email ?? '';
  const role = invitation.role ?? 'employee';

  const signedInEmail = session?.user.email?.toLowerCase() ?? null;
  const emailMatches = signedInEmail === invitedEmail;

  return (
    <AuthLayout title={t('invitations.invitedTitle')} testID="screen-invite">
      <Card>
        <View style={styles.card}>
          <AppText variant="heading">{businessName}</AppText>
          <AppText tone="secondary">
            {t('invitations.invitedBody', {
              business: businessName,
              role: t(`roles.${role}`),
            })}
          </AppText>
          <View style={styles.badges}>
            <Badge label={t(`roles.${role}`)} tone="accent" />
            {invitation.locationName ? (
              <Badge label={t('invitations.atLocation', { location: invitation.locationName })} />
            ) : null}
          </View>
          <AppText variant="caption" tone="muted">
            {t('invitations.forEmail', { email: invitedEmail })}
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
                params: { email: invitedEmail, business: businessName },
              })
            }
          />
          <Button
            testID="invite-sign-in"
            label={t('auth.signInSubmit')}
            variant="secondary"
            fullWidth
            onPress={() => router.push({ pathname: '/sign-in', params: { email: invitedEmail } })}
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
              invited: invitedEmail,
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
