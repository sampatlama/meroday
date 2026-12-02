import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Button, Card, Notice, SupportContact, TextField } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { spacing } from '@/shared/theme';

import { useDeleteAccount } from '../hooks/useAccountActions';

/**
 * Self-service account deletion for every role (GDPR Art. 17, Apple 5.1.1(v), Google Play).
 * Explains what is deleted and what the employer keeps, re-checks the password, then deletes
 * for real; it never only deactivates the account.
 */
export function DeleteAccountPanel({
  email,
  onDeleted,
}: {
  email: string;
  onDeleted?: () => void;
}) {
  const { t } = useTranslation();
  const deleteAccount = useDeleteAccount();
  const [armed, setArmed] = useState(false);
  const [password, setPassword] = useState('');

  const onDelete = () => {
    if (!armed) {
      setArmed(true);
      return;
    }
    deleteAccount.mutate({ email, password }, { onSuccess: () => onDeleted?.() });
  };

  return (
    <Card padding="lg" testID="delete-account-panel">
      <AppText variant="body" tone="secondary">
        {t('account.deleteBody')}
      </AppText>
      <View style={styles.list} testID="delete-account-retention">
        <AppText variant="label">{t('account.whatHappensHeading')}</AppText>
        <AppText variant="caption" tone="secondary">
          {t('account.deletedList')}
        </AppText>
        <AppText variant="caption" tone="secondary">
          {t('account.keptList')}
        </AppText>
        <AppText variant="caption" tone="secondary">
          {t('account.signOutNote')}
        </AppText>
        <AppText variant="caption" tone="secondary">
          {t('account.backupNote')}
        </AppText>
        <AppText variant="caption" tone="secondary">
          {t('account.employmentNote')}
        </AppText>
      </View>
      <Notice tone="warning" message={t('account.deleteOwnerNote')} />
      <SupportContact
        testID="delete-account-owner-support"
        message={t('account.ownerContact')}
        subject={t('support.subjectDeletion')}
      />
      {deleteAccount.isError ? (
        <Notice tone="danger" message={t(errorKey(deleteAccount.error))} />
      ) : null}
      <TextField
        label={t('account.passwordLabel')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        revealLabels={{ show: t('auth.showPassword'), hide: t('auth.hidePassword') }}
        autoComplete="current-password"
        textContentType="password"
        helperText={t('account.passwordHelp')}
      />
      {armed ? <Notice tone="danger" message={t('account.deleteFinalWarning')} /> : null}
      <Button
        testID="delete-account"
        label={armed ? t('account.deleteConfirm') : t('account.deleteAction')}
        icon="trash-outline"
        variant="danger"
        fullWidth
        disabled={!email || password.length === 0}
        loading={deleteAccount.isPending}
        onPress={onDelete}
      />
      {armed ? (
        <Button
          label={t('account.cancel')}
          variant="ghost"
          fullWidth
          onPress={() => setArmed(false)}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.xs, marginVertical: spacing.sm },
});
