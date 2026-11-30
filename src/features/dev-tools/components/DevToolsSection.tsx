import { router } from 'expo-router';

import { AppText, Card, ListItem, Section } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';

/** DEVELOPMENT ONLY. Link to the component gallery. */
export function DevToolsSection() {
  const { t } = useTranslation();
  if (!__DEV__) return null;

  return (
    <Section title={t('dev.sectionTitle')}>
      <Card>
        <AppText variant="caption" tone="muted">
          {t('dev.sectionHint')}
        </AppText>
        <ListItem
          title={t('dev.componentGallery')}
          onPress={() => router.push('/dev/components')}
          testID="dev-open-gallery"
        />
      </Card>
    </Section>
  );
}
