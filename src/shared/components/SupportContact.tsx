import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { SUPPORT_EMAIL, supportMailto } from '@/shared/constants/legal';
import { useTranslation } from '@/shared/i18n';
import { colors, spacing } from '@/shared/theme';

import { AppText } from './AppText';
import { Icon } from './Icon';

export interface SupportContactProps {
  /** Pre-filled email subject. */
  subject?: string;
  /** Text shown before the address. */
  message?: string;
  testID?: string;
  /** Overrides the configured address (tests). */
  email?: string;
}

/**
 * Clickable support address (mailto). The address is also shown as selectable text, so it
 * stays usable when no mail app is installed. Without EXPO_PUBLIC_SUPPORT_EMAIL a neutral
 * fallback is shown instead of a broken link.
 */
export function SupportContact({
  subject,
  message,
  testID,
  email = SUPPORT_EMAIL,
}: SupportContactProps) {
  const { t } = useTranslation();

  if (!email) {
    return (
      <AppText variant="caption" tone="muted" testID={testID ? `${testID}-fallback` : undefined}>
        {t('support.fallback')}
      </AppText>
    );
  }

  const open = () => {
    Linking.openURL(supportMailto(email, subject)).catch(() => {
      // No mail app: the address is visible and selectable below.
    });
  };

  return (
    <View style={styles.container} testID={testID}>
      {message ? (
        <AppText variant="caption" tone="secondary">
          {message}
        </AppText>
      ) : null}
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={t('support.emailAction', { email })}
        accessibilityHint={t('support.emailHint')}
        onPress={open}
        style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        testID={testID ? `${testID}-link` : undefined}
        {...({ href: supportMailto(email, subject) } as object)}
      >
        <Icon name="mail-outline" size={18} color={colors.accent} />
        <AppText tone="accent" selectable style={styles.text}>
          {email}
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'flex-start',
    minHeight: 44,
  },
  pressed: { opacity: 0.6 },
  text: { textDecorationLine: 'underline' },
});
