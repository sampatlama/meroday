import { useMutation } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Button, EmptyState, Notice, TextField } from '@/shared/components';
import { useTranslation, type TranslationKey } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { requireSupabase } from '@/shared/lib/supabase';

import { requestPasswordReset } from '../api/authApi';
import { AuthLayout } from '../components/AuthLayout';
import { fieldErrors, forgotPasswordSchema } from '../domain/schemas';

export function ForgotPasswordScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const mutation = useMutation({
    mutationFn: (value: string) =>
      requestPasswordReset(requireSupabase(), value, Linking.createURL('reset-password')),
  });

  const submit = () => {
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    mutation.mutate(parsed.data.email);
  };

  // Same success message whether or not the account exists (no account enumeration).
  if (mutation.isSuccess) {
    return (
      <AuthLayout title={t('auth.forgotSentTitle')} testID="screen-reset-sent">
        <EmptyState
          icon="mail-outline"
          title={t('auth.forgotSentTitle')}
          message={t('auth.forgotSentMessage', { email: email.trim().toLowerCase() })}
          action={{ label: t('auth.backToSignIn'), onPress: () => router.replace('/sign-in') }}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      testID="screen-forgot-password"
      title={t('auth.forgotTitle')}
      subtitle={t('auth.forgotSubtitle')}
      footer={
        <Button label={t('auth.backToSignIn')} variant="ghost" onPress={() => router.back()} />
      }
    >
      {mutation.isError ? <Notice tone="danger" message={t(errorKey(mutation.error))} /> : null}
      <TextField
        testID="forgot-email"
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        errorText={errors.email ? t(errors.email as TranslationKey) : undefined}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        onSubmitEditing={submit}
      />
      <Button
        testID="forgot-submit"
        label={t('auth.forgotSubmit')}
        onPress={submit}
        loading={mutation.isPending}
        fullWidth
      />
    </AuthLayout>
  );
}
