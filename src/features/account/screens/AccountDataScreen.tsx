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
  SupportContact,
} from '@/shared/components';
import { LEGAL_LINKS } from '@/shared/constants/legal';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';

import { DeleteAccountPanel } from '../components/DeleteAccountPanel';
import { useExportMyData } from '../hooks/useAccountActions';

/** Privacy, data export and account deletion (GDPR Art. 15/17/20, store requirements). */
export function AccountDataScreen() {
  const { t } = useTranslation();
  const profile = useMyProfile();
  const exportData = useExportMyData(t('account.exportTitle'));
  const email = profile.data?.email ?? '';

  const links = [
    { key: 'privacy', label: t('account.privacyPolicy'), url: LEGAL_LINKS.privacy },
    { key: 'terms', label: t('account.terms'), url: LEGAL_LINKS.terms },
    { key: 'imprint', label: t('account.imprint'), url: LEGAL_LINKS.imprint },
  ].filter((l) => l.url);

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
        <DeleteAccountPanel email={email} />
      </Section>

      <Section title={t('support.heading')}>
        <Card padding="lg">
          <SupportContact
            testID="account-support"
            message={t('support.body')}
            subject={t('support.subjectSupport')}
          />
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
