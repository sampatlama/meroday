import { useMutation } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Button, EmptyState, Notice, TextField } from '@/shared/components';
import { useTranslation, type TranslationKey } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { requireSupabase } from '@/shared/lib/supabase';

import { signUp } from '../api/authApi';
import { AuthLayout } from '../components/AuthLayout';
import { fieldErrors, signUpSchema, type SignUpInput } from '../domain/schemas';

/**
 * Registration. Without an invitation the new user becomes a business owner during
 * onboarding. With an invitation (opened from a link) they join that business instead.
 * In both cases the role is decided by the backend, never by this form.
 */
export function SignUpScreen() {
  const { t, locale } = useTranslation();
  const params = useLocalSearchParams<{ email?: string; business?: string }>();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const mutation = useMutation({
    mutationFn: (input: SignUpInput) =>
      signUp(requireSupabase(), input, {
        emailRedirectTo: Linking.createURL('auth-callback'),
        locale,
      }),
  });

  const submit = () => {
    const parsed = signUpSchema.safeParse({ fullName, email, password });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    mutation.mutate(parsed.data);
  };

  const err = (key: string) => (errors[key] ? t(errors[key] as TranslationKey) : undefined);

  if (mutation.data?.needsEmailConfirmation) {
    return (
      <AuthLayout title={t('auth.checkEmailTitle')} testID="screen-check-email">
        <EmptyState
          icon="mail-unread-outline"
          title={t('auth.checkEmailTitle')}
          message={t('auth.checkEmailMessage', { email: email.trim().toLowerCase() })}
          action={{ label: t('auth.backToSignIn'), onPress: () => router.replace('/sign-in') }}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      testID="screen-sign-up"
      title={t('auth.signUpTitle')}
      subtitle={
        params.business
          ? t('auth.signUpInviteSubtitle', { business: params.business })
          : t('auth.signUpSubtitle')
      }
      footer={
        <Button
          label={`${t('auth.haveAccount')} ${t('auth.signInLink')}`}
          variant="ghost"
          onPress={() => router.replace({ pathname: '/sign-in', params: { email } })}
          testID="go-sign-in"
        />
      }
    >
      {mutation.isError ? (
        <Notice tone="danger" message={t(errorKey(mutation.error))} testID="sign-up-error" />
      ) : null}
      <TextField
        testID="sign-up-name"
        label={t('auth.fullName')}
        value={fullName}
        onChangeText={setFullName}
        errorText={err('fullName')}
        autoComplete="name"
        textContentType="name"
      />
      <TextField
        testID="sign-up-email"
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        errorText={err('email')}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
      />
      <TextField
        testID="sign-up-password"
        label={t('auth.password')}
        value={password}
        onChangeText={setPassword}
        errorText={err('password')}
        helperText={t('auth.passwordHint')}
        secureTextEntry
        revealLabels={{ show: t('auth.showPassword'), hide: t('auth.hidePassword') }}
        autoComplete="new-password"
        textContentType="newPassword"
        onSubmitEditing={submit}
      />
      <Button
        testID="sign-up-submit"
        label={t('auth.signUpSubmit')}
        onPress={submit}
        loading={mutation.isPending}
        fullWidth
      />
    </AuthLayout>
  );
}
