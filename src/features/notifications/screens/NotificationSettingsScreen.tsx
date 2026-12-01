import { Switch } from 'react-native';

import {
  Button,
  Card,
  ChipSelect,
  ErrorState,
  ListItem,
  Notice,
  Screen,
  ScreenHeader,
  Section,
  SkeletonCard,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { colors, spacing } from '@/shared/theme';

import {
  NOTIFICATION_TYPES,
  REMINDER_OPTIONS,
  type NotificationPreferences,
  type NotificationType,
  type ReminderMinutes,
} from '../domain/preferences';
import { useNotificationPreferences, usePushPermission } from '../hooks/usePushNotifications';

/** Device permission (this phone) + server-side preferences (all of the user's devices). */
export function NotificationSettingsScreen() {
  const { t } = useTranslation();
  const { permission, action, enable, requesting } = usePushPermission();
  const { preferences, save } = useNotificationPreferences();

  const update = (change: Partial<NotificationPreferences>) => {
    if (preferences.data) save.mutate({ ...preferences.data, ...change });
  };
  const setType = (type: NotificationType, on: boolean) => {
    if (preferences.data) update({ types: { ...preferences.data.types, [type]: on } });
  };

  const permissionMessage =
    permission.status === 'granted'
      ? permission.provisional
        ? t('notifications.permissionProvisional')
        : t('notifications.permissionGranted')
      : permission.status === 'unavailable'
        ? t('notifications.permissionUnavailable')
        : action === 'openSettings'
          ? t('notifications.permissionDeniedBody')
          : t('notifications.permissionOffBody');

  const switchProps = (
    value: boolean,
    onChange: (v: boolean) => void,
    label: string,
    disabled = false,
  ) => ({
    value,
    onValueChange: onChange,
    disabled: disabled || save.isPending,
    accessibilityLabel: label,
    trackColor: { true: colors.accent, false: colors.border },
  });

  return (
    <Screen testID="screen-notification-settings" edges={['bottom']}>
      <ScreenHeader title={t('notifications.title')} subtitle={t('notifications.subtitle')} />

      <Notice
        tone={permission.status === 'granted' && !permission.provisional ? 'success' : 'info'}
        message={permissionMessage}
        testID="notification-permission-status"
      />
      {action !== 'none' ? (
        <Button
          label={
            action === 'openSettings' ? t('notifications.openSettings') : t('notifications.enable')
          }
          icon="notifications-outline"
          onPress={enable}
          loading={requesting}
          fullWidth
          testID="notification-enable"
        />
      ) : permission.status === 'granted' && permission.provisional ? (
        <Button
          label={t('notifications.openSettings')}
          variant="secondary"
          onPress={enable}
          fullWidth
        />
      ) : null}

      {preferences.isPending ? (
        <SkeletonCard />
      ) : preferences.isError ? (
        <ErrorState
          message={t(errorKey(preferences.error))}
          onRetry={() => preferences.refetch()}
        />
      ) : (
        <>
          {save.isError ? <Notice tone="danger" message={t('notifications.saveError')} /> : null}

          <Card padding="lg" style={{ paddingVertical: spacing.xs }}>
            <ListItem
              title={t('notifications.pushEnabled')}
              subtitle={t('notifications.pushEnabledHint')}
              trailing={
                <Switch
                  testID="pref-push-enabled"
                  {...switchProps(
                    preferences.data.pushEnabled,
                    (v) => update({ pushEnabled: v }),
                    t('notifications.pushEnabled'),
                  )}
                />
              }
            />
          </Card>

          <Section title={t('notifications.typesTitle')}>
            <Card padding="lg" style={{ paddingVertical: spacing.xs }}>
              {NOTIFICATION_TYPES.map((type, i) => (
                <ListItem
                  key={type}
                  title={t(`notifications.types.${type}.title`)}
                  subtitle={t(`notifications.types.${type}.hint`)}
                  divider={i < NOTIFICATION_TYPES.length - 1}
                  trailing={
                    <Switch
                      testID={`pref-${type}`}
                      {...switchProps(
                        preferences.data.types[type],
                        (v) => setType(type, v),
                        t(`notifications.types.${type}.title`),
                        !preferences.data.pushEnabled,
                      )}
                    />
                  }
                />
              ))}
            </Card>
          </Section>

          <Section title={t('notifications.reminderTitle')}>
            <ChipSelect<`${ReminderMinutes}`>
              testID="pref-reminder-lead"
              accessibilityLabel={t('notifications.reminderLead')}
              value={`${preferences.data.reminderMinutesBefore}`}
              onChange={(v) => update({ reminderMinutesBefore: Number(v) as ReminderMinutes })}
              disabled={!preferences.data.pushEnabled || !preferences.data.types.shift_reminder}
              layout="wrap"
              options={REMINDER_OPTIONS.map((m) => ({
                value: `${m}` as const,
                label: t(`notifications.reminderOptions.m${m}`),
              }))}
            />
          </Section>

          <Notice tone="info" message={t('notifications.privacyNote')} />
          <Notice tone="info" message={t('notifications.inboxNote')} />
        </>
      )}
    </Screen>
  );
}
