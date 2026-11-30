import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import {
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  TextField,
} from '@/shared/components';
import { useTranslation, type TranslationKey } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { requireSupabase } from '@/shared/lib/supabase';

import { updatePassword } from '../api/authApi';
import { AuthLayout } from '../components/AuthLayout';
import { fieldErrors, newPasswordSchema } from '../domain/schemas';
import { useAuthRedirect } from '../hooks/useAuthRedirect';

/** Opened from the password-reset email: verify the link, then set a new password. */
export function ResetPasswordScreen() {
  const { t } = useTranslation();
  const redirect = useAuthRedirect();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const mutation = useMutation({
    mutationFn: (value: string) => updatePassword(requireSupabase(), value),
  });

  if (redirect.isPending) {
    return (
      <AuthLayout title={t('auth.resetTitle')}>
        <LoadingState message={t('auth.verifyingLink')} />
      </AuthLayout>
    );
  }

  if (redirect.isError) {
    return (
      <AuthLayout title={t('auth.linkInvalidTitle')} testID="screen-reset-invalid">
        <ErrorState title={t('auth.linkInvalidTitle')} message={t(errorKey(redirect.error))} />
        <Button
          label={t('auth.forgotSubmit')}
          variant="secondary"
          fullWidth
          onPress={() => router.replace('/forgot-password')}
        />
      </AuthLayout>
    );
  }

  if (mutation.isSuccess) {
    return (
      <AuthLayout title={t('auth.resetSuccessTitle')} testID="screen-reset-done">
        <EmptyState
          icon="checkmark-circle-outline"
          title={t('auth.resetSuccessTitle')}
          message={t('auth.resetSuccessMessage')}
          action={{ label: t('auth.continue'), onPress: () => router.replace('/') }}
        />
      </AuthLayout>
    );
  }

  const submit = () => {
    const parsed = newPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    mutation.mutate(parsed.data.password);
  };
  const err = (key: string) => (errors[key] ? t(errors[key] as TranslationKey) : undefined);

  return (
    <AuthLayout title={t('auth.resetTitle')} testID="screen-reset-password">
      {mutation.isError ? <Notice tone="danger" message={t(errorKey(mutation.error))} /> : null}
      <TextField
        label={t('auth.newPassword')}
        value={password}
        onChangeText={setPassword}
        errorText={err('password')}
        helperText={t('auth.passwordHint')}
        secureTextEntry
        revealLabels={{ show: t('auth.showPassword'), hide: t('auth.hidePassword') }}
        autoComplete="new-password"
        textContentType="newPassword"
      />
      <TextField
        label={t('auth.confirmPassword')}
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        errorText={err('confirmPassword')}
        secureTextEntry
        revealLabels={{ show: t('auth.showPassword'), hide: t('auth.hidePassword') }}
        autoComplete="new-password"
        onSubmitEditing={submit}
      />
      <Button
        label={t('auth.resetSubmit')}
        onPress={submit}
        loading={mutation.isPending}
        fullWidth
      />
    </AuthLayout>
  );
}
