import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  accountNeedsPassword,
  sendEmailCode,
  setInitialPassword,
  verifyEmailCode,
} from '@/features/auth/api/authApi';
import {
  emailAddressSchema,
  emailCodeSchema,
  newPasswordSchema,
} from '@/features/auth/domain/schemas';
import { verifiedByEmailCode } from '@/features/auth/domain/sessionAuth';
import { useAppAccess } from '@/features/auth/hooks/useAppAccess';
import { useMyProfile } from '@/features/auth/hooks/useMyProfile';
import { useSignOut } from '@/features/auth/hooks/useSignOut';
import { useSessionStore } from '@/features/auth/store/sessionStore';
import { useActiveBusinessStore } from '@/features/businesses/store/activeBusinessStore';
import { displayNameSchema } from '@/features/profile/domain/displayName';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  LoadingState,
  Notice,
  TextField,
} from '@/shared/components';
import { useTranslation, type TranslationKey } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';
import { spacing } from '@/shared/theme';

import { acceptInvitation } from '../api/invitationApi';
import { usePendingInviteStore } from '../store/pendingInviteStore';

const RESEND_SECONDS = 60;

export interface LinkInviteOnboardingProps {
  token: string;
  businessName: string;
}

/**
 * Registration through a QR / link invitation:
 *   1. the employee enters their own email and receives a six-digit code,
 *   2. the code proves they own the address (session `amr` = otp),
 *   3. they choose their display name (and a password for a new account),
 *   4. `accept_invitation` activates the employee membership.
 *
 * Nothing on this page reveals whether an address already has an account until the code
 * is verified. Every rule (single use, expiry, one business per account, verified email,
 * employee role) is enforced again by the database.
 */
export function LinkInviteOnboarding({ token, businessName }: LinkInviteOnboardingProps) {
  const { t, locale } = useTranslation();
  const session = useSessionStore((s) => s.session);
  const access = useAppAccess();
  const verified = verifiedByEmailCode(session?.access_token);
  const signedInEmail = session?.user.email?.toLowerCase() ?? null;

  const [email, setEmail] = useState(signedInEmail ?? '');
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);

  if (session && verified) {
    if (access.kind === 'ready' || access.kind === 'needsLocation') {
      const sameBusiness = access.membership.businessName === businessName;
      return (
        <MembershipBlocked
          token={token}
          email={signedInEmail ?? ''}
          businessName={businessName}
          sameBusiness={sameBusiness}
          onSignedOut={() => {
            setEmail('');
            setCodeSentTo(null);
          }}
        />
      );
    }
    if (access.kind === 'loading') return <LoadingState message={t('invitations.checking')} />;
    return (
      <CompleteRegistration
        token={token}
        businessName={businessName}
        email={signedInEmail ?? ''}
        onSignedOut={() => {
          setEmail('');
          setCodeSentTo(null);
        }}
      />
    );
  }

  if (codeSentTo) {
    return (
      <CodeStep email={codeSentTo} locale={locale} onChangeEmail={() => setCodeSentTo(null)} />
    );
  }

  return (
    <EmailStep
      token={token}
      email={email}
      onEmailChange={setEmail}
      signedInEmail={signedInEmail}
      locale={locale}
      onSent={setCodeSentTo}
    />
  );
}

function EmailStep(props: {
  token: string;
  email: string;
  onEmailChange: (value: string) => void;
  signedInEmail: string | null;
  locale: 'de' | 'en';
  onSent: (email: string) => void;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState<string | undefined>();
  const signOut = useSignOut();
  const setPendingToken = usePendingInviteStore((s) => s.setToken);

  const send = useMutation({
    mutationFn: (address: string) =>
      sendEmailCode(requireSupabase(), address, { locale: props.locale }),
    onSuccess: (_, address) => props.onSent(address),
  });

  const submit = (value: string) => {
    const parsed = emailAddressSchema.safeParse(value);
    if (!parsed.success) {
      setError(t((parsed.error.issues[0]?.message ?? 'validation.email') as TranslationKey));
      return;
    }
    setError(undefined);
    send.mutate(parsed.data);
  };

  if (props.signedInEmail) {
    // Signed in with a password (or an older session): prove the address again with a code.
    return (
      <View style={styles.step}>
        <Notice tone="info" message={t('invitations.signedInAs', { email: props.signedInEmail })} />
        {send.isError ? <Notice tone="danger" message={t(errorKey(send.error))} /> : null}
        <Button
          testID="link-invite-continue-as"
          label={t('invitations.continueAs', { email: props.signedInEmail })}
          fullWidth
          loading={send.isPending}
          onPress={() => submit(props.signedInEmail!)}
        />
        <Button
          testID="link-invite-switch"
          label={t('invitations.changeEmail')}
          variant="secondary"
          fullWidth
          loading={signOut.isPending}
          onPress={() =>
            signOut.mutate(undefined, {
              onSuccess: () => {
                setPendingToken(props.token);
                props.onEmailChange('');
              },
            })
          }
        />
      </View>
    );
  }

  return (
    <View style={styles.step}>
      <AppText tone="secondary">{t('invitations.emailStepHint')}</AppText>
      {send.isError ? (
        <Notice tone="danger" message={t(errorKey(send.error))} testID="link-invite-send-error" />
      ) : null}
      <TextField
        testID="link-invite-email"
        label={t('invitations.email')}
        value={props.email}
        onChangeText={(v) => {
          props.onEmailChange(v);
          setError(undefined);
        }}
        errorText={error}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        onSubmitEditing={() => submit(props.email)}
        returnKeyType="send"
      />
      <Button
        testID="link-invite-send-code"
        label={t('invitations.sendCode')}
        icon="mail-outline"
        fullWidth
        loading={send.isPending}
        onPress={() => submit(props.email)}
      />
    </View>
  );
}

function CodeStep(props: { email: string; locale: 'de' | 'en'; onChangeEmail: () => void }) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [cooldown, setCooldown] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  // On success the session changes and the parent moves on to the registration step.
  const verify = useMutation({
    mutationFn: (value: string) => verifyEmailCode(requireSupabase(), props.email, value),
  });
  const resend = useMutation({
    mutationFn: () => sendEmailCode(requireSupabase(), props.email, { locale: props.locale }),
    onSuccess: () => {
      setCooldown(RESEND_SECONDS);
      verify.reset();
    },
  });

  const submit = () => {
    const parsed = emailCodeSchema.safeParse(code);
    if (!parsed.success) {
      setError(t((parsed.error.issues[0]?.message ?? 'validation.code') as TranslationKey));
      return;
    }
    setError(undefined);
    verify.mutate(parsed.data);
  };

  const verifyError = verify.isError
    ? errorKey(verify.error) === 'errors.linkExpired' ||
      errorKey(verify.error) === 'errors.invalidCredentials' ||
      errorKey(verify.error) === 'errors.unknown'
      ? t('invitations.codeInvalid')
      : t(errorKey(verify.error))
    : null;

  return (
    <View style={styles.step}>
      <Notice tone="info" message={t('invitations.codeSent', { email: props.email })} />
      {verifyError ? (
        <Notice tone="danger" message={verifyError} testID="link-invite-code-error" />
      ) : null}
      {resend.isError ? <Notice tone="danger" message={t(errorKey(resend.error))} /> : null}
      <TextField
        testID="link-invite-code"
        label={t('invitations.codeLabel')}
        value={code}
        onChangeText={(v) => {
          setCode(v.replace(/[^\d\s]/g, '').slice(0, 7));
          setError(undefined);
        }}
        errorText={error}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={7}
        onSubmitEditing={submit}
      />
      <Button
        testID="link-invite-verify"
        label={t('invitations.verifyCode')}
        icon="shield-checkmark-outline"
        fullWidth
        loading={verify.isPending}
        onPress={submit}
      />
      <Button
        testID="link-invite-resend"
        label={
          cooldown > 0
            ? t('invitations.resendIn', { seconds: cooldown })
            : t('invitations.resendCode')
        }
        variant="secondary"
        fullWidth
        disabled={cooldown > 0}
        loading={resend.isPending}
        onPress={() => resend.mutate()}
      />
      <Button
        testID="link-invite-change-email"
        label={t('invitations.changeEmail')}
        variant="ghost"
        onPress={props.onChangeEmail}
      />
    </View>
  );
}

function CompleteRegistration(props: {
  token: string;
  businessName: string;
  email: string;
  onSignedOut: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const session = useSessionStore((s) => s.session);
  const userId = session?.user.id ?? '';
  const profile = useMyProfile();
  const setPendingToken = usePendingInviteStore((s) => s.setToken);
  const setAccepted = usePendingInviteStore((s) => s.setAccepted);
  const setPreferredBusiness = useActiveBusinessStore((s) => s.setPreferredBusiness);
  const signOut = useSignOut();

  const [fullName, setFullName] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const nameValue = fullName ?? profile.data?.fullName ?? '';

  const join = useMutation({
    mutationFn: async (input: { name: string; password: string | null }) => {
      const client = requireSupabase();
      // Set the password first: the account stays usable even if joining fails afterwards.
      if (input.password) await setInitialPassword(client, input.password);
      return acceptInvitation(client, props.token, input.name);
    },
    onSuccess: async (membershipId) => {
      // Record success first: refreshing memberships re-renders this page as "member".
      setAccepted({ token: props.token, businessName: props.businessName });
      setPendingToken(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.profile(userId) });
      await queryClient.invalidateQueries({ queryKey: queryKeys.memberships(userId) });
      const memberships = queryClient.getQueryData<{ id: string; businessId: string }[]>(
        queryKeys.memberships(userId),
      );
      const joined = memberships?.find((m) => m.id === membershipId);
      if (joined) setPreferredBusiness(joined.businessId);
      // The entry route sends an employee to their dashboard.
      router.replace('/');
      setAccepted(null);
    },
  });

  if (profile.isPending) return <LoadingState message={t('invitations.checking')} />;

  const askPassword = accountNeedsPassword(session?.user);

  const submit = () => {
    const next: Record<string, string> = {};
    const name = displayNameSchema.safeParse(nameValue);
    if (!name.success) next.name = name.error.issues[0]?.message ?? 'validation.required';
    let chosenPassword: string | null = null;
    if (askPassword) {
      const parsed = newPasswordSchema.safeParse({ password, confirmPassword });
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const key = String(issue.path[0] ?? 'password');
          if (!(key in next)) next[key] = issue.message;
        }
      } else {
        chosenPassword = parsed.data.password;
      }
    }
    setErrors(next);
    if (Object.keys(next).length > 0 || !name.success) return;
    join.mutate({ name: name.data, password: chosenPassword });
  };

  const joinErrorKey = join.isError ? errorKey(join.error) : null;
  if (joinErrorKey === 'errors.alreadyInBusiness' || joinErrorKey === 'errors.alreadyMember') {
    return (
      <MembershipBlocked
        token={props.token}
        email={props.email}
        businessName={props.businessName}
        sameBusiness={joinErrorKey === 'errors.alreadyMember'}
        onSignedOut={props.onSignedOut}
      />
    );
  }

  return (
    <View style={styles.step}>
      <AppText variant="heading">{t('invitations.detailsTitle')}</AppText>
      <Notice tone="success" message={t('invitations.verifiedAs', { email: props.email })} />
      {joinErrorKey ? (
        <Notice tone="danger" message={t(joinErrorKey)} testID="link-invite-join-error" />
      ) : null}
      <TextField
        testID="link-invite-name"
        label={t('invitations.nameLabel')}
        helperText={t('invitations.nameHelp')}
        value={nameValue}
        onChangeText={(v) => {
          setFullName(v);
          setErrors((e) => ({ ...e, name: '' }));
        }}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        maxLength={200}
        errorText={errors.name ? t(errors.name as TranslationKey) : undefined}
      />
      {askPassword ? (
        <>
          <TextField
            testID="link-invite-password"
            label={t('invitations.passwordLabel')}
            helperText={t('invitations.passwordHelp')}
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              setErrors((e) => ({ ...e, password: '' }));
            }}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            errorText={errors.password ? t(errors.password as TranslationKey) : undefined}
          />
          <TextField
            testID="link-invite-password-confirm"
            label={t('invitations.passwordConfirm')}
            value={confirmPassword}
            onChangeText={(v) => {
              setConfirmPassword(v);
              setErrors((e) => ({ ...e, confirmPassword: '' }));
            }}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            errorText={
              errors.confirmPassword ? t(errors.confirmPassword as TranslationKey) : undefined
            }
            onSubmitEditing={submit}
          />
        </>
      ) : null}
      <Button
        testID="link-invite-join"
        label={t('invitations.join', { business: props.businessName })}
        icon="checkmark"
        fullWidth
        loading={join.isPending}
        onPress={submit}
      />
      <Button
        label={t('invitations.changeEmail')}
        variant="ghost"
        loading={signOut.isPending}
        onPress={() =>
          signOut.mutate(undefined, {
            onSuccess: () => {
              setPendingToken(props.token);
              props.onSignedOut();
            },
          })
        }
      />
    </View>
  );
}

function MembershipBlocked(props: {
  token: string;
  email: string;
  businessName: string;
  sameBusiness: boolean;
  onSignedOut: () => void;
}) {
  const { t } = useTranslation();
  const signOut = useSignOut();
  const setPendingToken = usePendingInviteStore((s) => s.setToken);

  if (props.sameBusiness) {
    return (
      <Card variant="tonal" testID="link-invite-already-member">
        <EmptyState
          compact
          icon="checkmark-circle-outline"
          title={t('invitations.alreadyMemberMessage', { business: props.businessName })}
          action={{
            label: t('invitations.goToDashboard'),
            onPress: () => {
              setPendingToken(null);
              router.replace('/');
            },
          }}
        />
      </Card>
    );
  }

  return (
    <View style={styles.step} testID="link-invite-other-business">
      <Card variant="tonal">
        <View style={styles.step}>
          <AppText variant="heading">{t('invitations.otherBusinessTitle')}</AppText>
          <AppText tone="secondary">
            {t('invitations.otherBusinessMessage', {
              email: props.email,
              business: props.businessName,
            })}
          </AppText>
        </View>
      </Card>
      <Button
        testID="link-invite-use-other-email"
        label={t('invitations.changeEmail')}
        fullWidth
        loading={signOut.isPending}
        onPress={() =>
          signOut.mutate(undefined, {
            onSuccess: () => {
              setPendingToken(props.token);
              props.onSignedOut();
            },
          })
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  step: {
    gap: spacing.md,
  },
});
