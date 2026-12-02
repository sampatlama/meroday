import { useMutation } from '@tanstack/react-query';
import * as Device from 'expo-device';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Platform, StyleSheet } from 'react-native';

import { changePassword, requestEmailChange, signOutSessions } from '@/features/auth/api/authApi';
import { newPasswordSchema } from '@/features/auth/domain/schemas';
import { useSignOut } from '@/features/auth/hooks/useSignOut';
import { useSessionStore } from '@/features/auth/store/sessionStore';
import {
  AppText,
  Button,
  Card,
  Icon,
  ListItem,
  Notice,
  Screen,
  Section,
  TextField,
} from '@/shared/components';
import { useTranslation, type TranslationKey } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { requireSupabase } from '@/shared/lib/supabase';
import { spacing } from '@/shared/theme';

/**
 * Login email, password and sessions. Supabase Auth does all the work; no secret ever
 * reaches the app. Per-device session management is intentionally not offered (MVP).
 */
export function AccountSecurityScreen() {
  const { t, locale } = useTranslation();
  const session = useSessionStore((s) => s.session);
  const user = session?.user;
  const email = user?.email ?? '';
  const signOut = useSignOut();

  const [newEmail, setNewEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordErrors, setPasswordErrors] = useState<Record<string, string>>({});

  const emailChange = useMutation({
    mutationFn: () =>
      requestEmailChange(requireSupabase(), {
        currentEmail: email,
        newEmail,
        redirectTo: Linking.createURL('auth-callback'),
      }),
  });
  const passwordChange = useMutation({
    mutationFn: () =>
      changePassword(requireSupabase(), { email, currentPassword, newPassword: password }),
    onSuccess: () => {
      setCurrentPassword('');
      setPassword('');
      setConfirmPassword('');
    },
  });
  const signOutOthers = useMutation({
    mutationFn: () => signOutSessions(requireSupabase(), 'others'),
  });

  const submitPassword = () => {
    const parsed = newPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.');
        if (!(key in errors)) errors[key] = issue.message;
      }
      setPasswordErrors(errors);
      return;
    }
    setPasswordErrors({});
    passwordChange.mutate();
  };

  const formatDate = (iso: string | undefined) =>
    iso
      ? new Intl.DateTimeFormat(locale === 'de' ? 'de-AT' : 'en-GB', {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(new Date(iso))
      : '—';
  const device =
    [Device.modelName, Device.osName ?? Platform.OS].filter(Boolean).join(' · ') || Platform.OS;
  const pendingEmail = (user as { new_email?: string } | undefined)?.new_email;

  return (
    <Screen testID="screen-account-security">
      <Section title={t('settings.thisDevice')}>
        <Card padding="lg" style={styles.card}>
          <ListItem
            title={t('settings.signedInAs', { email })}
            subtitle={t('settings.lastSignIn', { date: formatDate(user?.last_sign_in_at) })}
            leading={<Icon name="phone-portrait-outline" size={22} />}
            testID="session-current"
          />
          <AppText variant="caption" tone="secondary">
            {t('settings.device', { device })}
          </AppText>
        </Card>
      </Section>

      <Section title={t('settings.changeEmail')}>
        <Card padding="lg" style={styles.card}>
          <AppText tone="secondary">{t('settings.changeEmailBody')}</AppText>
          {pendingEmail ? (
            <Notice tone="info" message={t('settings.pendingEmail', { email: pendingEmail })} />
          ) : null}
          {emailChange.isSuccess ? (
            <Notice
              tone="success"
              testID="email-change-sent"
              message={t('settings.changeEmailSent', { email: newEmail.trim().toLowerCase() })}
            />
          ) : null}
          {emailChange.isError ? (
            <Notice tone="danger" message={t(errorKey(emailChange.error))} />
          ) : null}
          <TextField
            testID="new-email"
            label={t('settings.newEmail')}
            value={newEmail}
            onChangeText={(v) => {
              setNewEmail(v);
              emailChange.reset();
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
          />
          <Button
            testID="email-change-submit"
            label={t('settings.changeEmailSubmit')}
            variant="secondary"
            fullWidth
            disabled={!newEmail.includes('@')}
            loading={emailChange.isPending}
            onPress={() => emailChange.mutate()}
          />
        </Card>
      </Section>

      <Section title={t('settings.changePassword')}>
        <Card padding="lg" style={styles.card}>
          {passwordChange.isSuccess ? (
            <Notice tone="success" message={t('settings.passwordChanged')} />
          ) : null}
          {passwordChange.isError ? (
            <Notice tone="danger" message={t(errorKey(passwordChange.error))} />
          ) : null}
          <TextField
            label={t('settings.currentPassword')}
            value={currentPassword}
            onChangeText={setCurrentPassword}
            secureTextEntry
            revealLabels={{ show: t('auth.showPassword'), hide: t('auth.hidePassword') }}
            autoComplete="current-password"
            textContentType="password"
          />
          <TextField
            label={t('settings.newPassword')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            revealLabels={{ show: t('auth.showPassword'), hide: t('auth.hidePassword') }}
            autoComplete="new-password"
            textContentType="newPassword"
            errorText={
              passwordErrors.password ? t(passwordErrors.password as TranslationKey) : undefined
            }
          />
          <TextField
            label={t('settings.repeatPassword')}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            errorText={
              passwordErrors.confirmPassword
                ? t(passwordErrors.confirmPassword as TranslationKey)
                : undefined
            }
          />
          <Button
            testID="password-change-submit"
            label={t('settings.changePasswordSubmit')}
            variant="secondary"
            fullWidth
            disabled={!currentPassword || !password}
            loading={passwordChange.isPending}
            onPress={submitPassword}
          />
        </Card>
      </Section>

      <Section title={t('settings.securityTitle')}>
        <AppText variant="caption" tone="secondary">
          {t('settings.sessionsNote')}
        </AppText>
        {signOutOthers.isSuccess ? (
          <Notice tone="success" message={t('settings.signOutOthersDone')} />
        ) : null}
        {signOutOthers.isError || signOut.isError ? (
          <Notice tone="danger" message={t(errorKey(signOutOthers.error ?? signOut.error))} />
        ) : null}
        <Button
          testID="sign-out-others"
          label={t('settings.signOutOthers')}
          icon="phone-portrait-outline"
          variant="secondary"
          fullWidth
          loading={signOutOthers.isPending}
          onPress={() => signOutOthers.mutate()}
        />
        <Button
          testID="sign-out-this"
          label={t('settings.signOutThis')}
          icon="log-out-outline"
          variant="secondary"
          fullWidth
          loading={signOut.isPending && signOut.variables !== 'global'}
          onPress={() => signOut.mutate('local')}
        />
        <Button
          testID="sign-out-all"
          label={t('settings.signOutAll')}
          accessibilityHint={t('settings.signOutAllHint')}
          icon="power-outline"
          variant="danger"
          fullWidth
          loading={signOut.isPending && signOut.variables === 'global'}
          onPress={() => signOut.mutate('global')}
        />
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
});
