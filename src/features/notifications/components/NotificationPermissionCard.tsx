import { StyleSheet, View } from 'react-native';

import { AppText, Button, Card, Icon } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { colors, radius, spacing } from '@/shared/theme';

import { usePermissionCard } from '../hooks/usePushNotifications';

/**
 * The soft prompt: explains what notifications are for BEFORE the system dialog appears.
 * The system dialog is shown only after the user taps "Turn on". Hidden once granted,
 * dismissed, or when push is not available on this device.
 */
export function NotificationPermissionCard() {
  const { t } = useTranslation();
  const card = usePermissionCard();
  if (!card.visible) return null;

  const settings = card.action === 'openSettings';
  return (
    <Card padding="lg" testID="notification-permission-card">
      <View style={styles.row}>
        <View style={styles.icon}>
          <Icon name="notifications-outline" size={20} color={colors.accent} />
        </View>
        <View style={styles.text}>
          <AppText variant="label">{t('notifications.permissionOffTitle')}</AppText>
          <AppText variant="caption" tone="secondary">
            {settings
              ? t('notifications.permissionDeniedBody')
              : t('notifications.permissionOffBody')}
          </AppText>
        </View>
      </View>
      <View style={styles.actions}>
        <Button
          label={settings ? t('notifications.openSettings') : t('notifications.enable')}
          size="sm"
          onPress={card.enable}
          loading={card.requesting}
          testID="notification-permission-enable"
        />
        <Button
          label={t('notifications.notNow')}
          size="sm"
          variant="ghost"
          onPress={card.dismiss}
          testID="notification-permission-dismiss"
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  icon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.accentSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: spacing.xs },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
});
