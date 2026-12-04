import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Button, Notice, SegmentedControl, TextField } from '@/shared/components';
import type { SupportedLocale } from '@/shared/constants/app';
import { useLocaleStore, useTranslation, type TranslationKey } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { requireSupabase } from '@/shared/lib/supabase';

import { signIn } from '../api/authApi';
import { AuthLayout } from '../components/AuthLayout';
import { fieldErrors, signInSchema } from '../domain/schemas';

export function SignInScreen() {
  const { t, locale } = useTranslation();
  const setLocale = useLocaleStore((s) => s.setLocale);
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  // On success the session listener updates the store and navigation follows automatically.
  const mutation = useMutation({
    mutationFn: (input: { email: string; password: string }) => signIn(requireSupabase(), input),
  });

  const submit = () => {
    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    mutation.mutate(parsed.data);
  };

  const err = (key: string) => (errors[key] ? t(errors[key] as TranslationKey) : undefined);

  return (
    <AuthLayout
      testID="screen-sign-in"
      title={t('auth.signInTitle')}
      subtitle={t('auth.signInSubtitle')}
      headerAccessory={
        // Before sign-in there is no profile yet, so the choice only changes this device's UI;
        // after sign-in the language saved on the profile applies.
        <SegmentedControl<SupportedLocale>
          size="sm"
          testID="sign-in-language"
          accessibilityLabel={t('profile.language')}
          value={locale}
          onChange={setLocale}
          options={[
            { value: 'de', label: 'DE' },
            { value: 'en', label: 'EN' },
          ]}
        />
      }
      footer={
        <>
          <Button
            label={t('auth.createBusinessAccount')}
            variant="secondary"
            fullWidth
            onPress={() => router.push('/sign-up')}
            testID="go-sign-up"
          />
          <Button
            label={t('auth.haveInvitation')}
            variant="ghost"
            onPress={() => router.push('/join')}
            testID="go-join"
          />
        </>
      }
    >
      {mutation.isError ? (
        <Notice tone="danger" message={t(errorKey(mutation.error))} testID="sign-in-error" />
      ) : null}
      <TextField
        testID="sign-in-email"
        label={t('auth.email')}
        value={email}
        onChangeText={setEmail}
        errorText={err('email')}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        returnKeyType="next"
      />
      <TextField
        testID="sign-in-password"
        label={t('auth.password')}
        value={password}
        onChangeText={setPassword}
        errorText={err('password')}
        secureTextEntry
        revealLabels={{ show: t('auth.showPassword'), hide: t('auth.hidePassword') }}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Button
        testID="sign-in-submit"
        label={t('auth.signInSubmit')}
        onPress={submit}
        loading={mutation.isPending}
        fullWidth
      />
      <Button
        label={t('auth.forgotPassword')}
        variant="ghost"
        size="sm"
        onPress={() => router.push({ pathname: '/forgot-password', params: { email } })}
        testID="go-forgot"
      />
    </AuthLayout>
  );
}
