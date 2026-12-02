import { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { AppText, Button, Card, Notice, SkeletonCard } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { colors, radius, spacing } from '@/shared/theme';
import { formatDateTime } from '@/shared/utils/datetime';

import { feedUrl, webcalUrl } from '../api/calendarFeed';
import { useCalendarFeed } from '../hooks/useCalendarFeed';

/**
 * Private calendar subscription link (iCal feed) for the browser and any calendar app.
 * The link is a secret: it is shown once after creating, and a new link replaces the old one.
 */
export function CalendarFeedCard() {
  const { t, locale } = useTranslation();
  const { status, create, revoke, token } = useCalendarFeed();
  const [copied, setCopied] = useState(false);
  const [armedRevoke, setArmedRevoke] = useState(false);

  if (status.isPending) return <SkeletonCard />;

  const copy = async () => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(feedUrl(token));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const error = create.error ?? revoke.error ?? status.error;

  return (
    <Card padding="lg" style={styles.card} testID="calendar-feed-card">
      <AppText variant="subheading">{t('calendarFeed.title')}</AppText>
      <AppText tone="secondary">{t('calendarFeed.intro')}</AppText>
      {error ? <Notice tone="danger" message={t(errorKey(error))} /> : null}

      {token ? (
        <>
          <View style={styles.urlBox}>
            <AppText variant="caption" selectable testID="calendar-feed-url">
              {feedUrl(token)}
            </AppText>
          </View>
          <AppText variant="caption" tone="secondary">
            {t('calendarFeed.secretNote')}
          </AppText>
          <Button
            testID="calendar-feed-open"
            label={t('calendarFeed.addToCalendar')}
            icon="calendar-outline"
            fullWidth
            onPress={() => void Linking.openURL(webcalUrl(token))}
          />
          {Platform.OS === 'web' ? (
            <Button
              testID="calendar-feed-copy"
              label={copied ? t('calendarFeed.copied') : t('calendarFeed.copy')}
              icon={copied ? 'checkmark' : 'copy-outline'}
              variant="secondary"
              fullWidth
              onPress={() => void copy()}
            />
          ) : null}
        </>
      ) : status.data ? (
        <AppText variant="caption" tone="secondary" testID="calendar-feed-active">
          {t('calendarFeed.active', {
            date: formatDateTime(new Date(status.data.createdAt), locale),
          })}
        </AppText>
      ) : null}

      <Button
        testID="calendar-feed-create"
        label={status.data ? t('calendarFeed.newLink') : t('calendarFeed.create')}
        icon="link-outline"
        variant={token ? 'ghost' : 'primary'}
        fullWidth
        loading={create.isPending}
        onPress={() => create.mutate()}
      />
      {status.data ? (
        <Button
          testID="calendar-feed-revoke"
          label={armedRevoke ? t('calendarFeed.revokeConfirm') : t('calendarFeed.revoke')}
          icon="trash-outline"
          variant={armedRevoke ? 'danger' : 'ghost'}
          fullWidth
          loading={revoke.isPending}
          onPress={() => (armedRevoke ? revoke.mutate() : setArmedRevoke(true))}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  urlBox: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
});
