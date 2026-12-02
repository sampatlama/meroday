import { useState } from 'react';
import { Linking } from 'react-native';

import { useMyProfile } from '@/features/auth/hooks/useMyProfile';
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
import { LEGAL_LINKS } from '@/shared/constants/legal';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';

import { useDeleteAccount, useExportMyData } from '../hooks/useAccountActions';

/** Privacy, data export and account deletion (GDPR Art. 15/17/20, store requirements). */
export function AccountDataScreen() {
  const { t } = useTranslation();
  const profile = useMyProfile();
  const exportData = useExportMyData(t('account.exportTitle'));
  const deleteAccount = useDeleteAccount();

  const [armed, setArmed] = useState(false);
  const [password, setPassword] = useState('');
  const email = profile.data?.email ?? '';

  const links = [
    { key: 'privacy', label: t('account.privacyPolicy'), url: LEGAL_LINKS.privacy },
    { key: 'terms', label: t('account.terms'), url: LEGAL_LINKS.terms },
    { key: 'imprint', label: t('account.imprint'), url: LEGAL_LINKS.imprint },
  ].filter((l) => l.url);

  const onDelete = () => {
    if (!armed) {
      setArmed(true);
      return;
    }
    deleteAccount.mutate({ email, password });
  };

  return (
    <Screen testID="screen-account">
      <Section title={t('account.exportHeading')}>
        <Card padding="lg">
          <AppText variant="body" tone="secondary">
            {t('account.exportBody')}
          </AppText>
          {exportData.isError ? (
            <Notice tone="danger" message={t(errorKey(exportData.error))} />
          ) : null}
          <Button
            testID="export-data"
            label={t('account.exportAction')}
            icon="download-outline"
            variant="secondary"
            fullWidth
            loading={exportData.isPending}
            onPress={() => exportData.mutate()}
          />
        </Card>
      </Section>

      <Section title={t('account.deleteHeading')}>
        <Card padding="lg">
          <AppText variant="body" tone="secondary">
            {t('account.deleteBody')}
          </AppText>
          <Notice tone="warning" message={t('account.deleteOwnerNote')} />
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
      </Section>

      {links.length > 0 ? (
        <Card padding="lg">
          {links.map((link, index) => (
            <ListItem
              key={link.key}
              title={link.label}
              leading={<Icon name="document-text-outline" size={22} />}
              onPress={() => void Linking.openURL(link.url)}
              divider={index < links.length - 1}
              testID={`legal-${link.key}`}
            />
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
