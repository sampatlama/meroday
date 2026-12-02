import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useAppAccess } from '@/features/auth/hooks/useAppAccess';
import { useMyProfile } from '@/features/auth/hooks/useMyProfile';
import { useSignOut } from '@/features/auth/hooks/useSignOut';
import { useActiveBusinessStore } from '@/features/businesses/store/activeBusinessStore';
import { DevToolsSection } from '@/features/dev-tools';
import {
  AppText,
  Avatar,
  Badge,
  Button,
  Card,
  Icon,
  ListItem,
  Notice,
  OptionList,
  Screen,
  ScreenHeader,
  Section,
  SegmentedControl,
  Skeleton,
} from '@/shared/components';
import type { SupportedLocale } from '@/shared/constants/app';
import { useLocaleStore, useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { colors, spacing } from '@/shared/theme';

/** Profile screen shared by the manager and employee experiences. */
export function ProfileView() {
  const { t } = useTranslation();
  const access = useAppAccess();
  const profile = useMyProfile();
  const signOut = useSignOut();
  const locale = useLocaleStore((s) => s.locale);
  const setLocale = useLocaleStore((s) => s.setLocale);
  const setPreferredBusiness = useActiveBusinessStore((s) => s.setPreferredBusiness);

  const ready = access.kind === 'ready' ? access : null;
  const membership = ready?.membership;
  const name = profile.data?.fullName || profile.data?.email || '';

  return (
    <Screen testID="screen-profile">
      <ScreenHeader title={t('profile.title')} />

      <Card>
        <View style={styles.identity}>
          {profile.isPending ? (
            <Skeleton width={64} height={64} radius={32} />
          ) : (
            <Avatar name={name || '?'} size="lg" />
          )}
          <View style={styles.identityText}>
            <AppText variant="heading" testID="profile-name">
              {name}
            </AppText>
            {profile.data?.email ? (
              <AppText variant="caption" tone="secondary">
                {profile.data.email}
              </AppText>
            ) : null}
            {membership ? <Badge label={t(`roles.${membership.role}`)} tone="accent" /> : null}
          </View>
        </View>
      </Card>

      {membership ? (
        <Card padding="lg" style={styles.groupCard}>
          <ListItem
            title={t('profile.business')}
            subtitle={membership.businessName}
            leading={<Icon name="storefront-outline" size={22} />}
            divider
          />
          <ListItem
            title={membership.role === 'employee' ? t('profile.location') : t('profile.locations')}
            subtitle={
              membership.role === 'employee'
                ? (membership.locationName ?? '—')
                : (membership.locationName ?? t('profile.locationsHint'))
            }
            leading={<Icon name="location-outline" size={22} />}
            onPress={membership.role === 'employee' ? undefined : () => router.push('/locations')}
            testID="profile-locations"
            divider={membership.role !== 'employee'}
          />
          {membership.role !== 'employee' ? (
            <ListItem
              title={t('profile.catalog')}
              subtitle={t('profile.catalogHint')}
              leading={<Icon name="pricetags-outline" size={22} />}
              onPress={() => router.push('/catalog')}
              testID="profile-catalog"
            />
          ) : null}
        </Card>
      ) : null}

      {ready && ready.memberships.length > 1 ? (
        <Section title={t('profile.switchBusiness')}>
          <OptionList<string>
            testID="business-switcher"
            accessibilityLabel={t('profile.switchBusiness')}
            value={membership?.businessId ?? null}
            onChange={(id) => {
              setPreferredBusiness(id);
              router.replace('/');
            }}
            options={ready.memberships.map((m) => ({
              value: m.businessId,
              label: m.businessName,
              description: t(`roles.${m.role}`),
            }))}
          />
        </Section>
      ) : null}

      <Section title={t('profile.language')}>
        <SegmentedControl<SupportedLocale>
          testID="language-control"
          accessibilityLabel={t('profile.language')}
          value={locale}
          onChange={setLocale}
          options={[
            { value: 'de', label: t('languages.de') },
            { value: 'en', label: t('languages.en') },
          ]}
        />
      </Section>

      <Card padding="lg" style={styles.groupCard}>
        <ListItem
          title={t('profile.notifications')}
          subtitle={t('profile.notificationsHint')}
          leading={<Icon name="notifications-outline" size={22} />}
          onPress={() => router.push('/notification-settings')}
          divider
          testID="profile-notifications"
        />
        <ListItem
          title={t('profile.calendarExport')}
          subtitle={
            membership?.role === 'employee'
              ? t('profile.calendarExportHint')
              : t('common.comingSoon')
          }
          leading={
            <Icon
              name="calendar-outline"
              size={22}
              color={membership?.role === 'employee' ? undefined : colors.textMuted}
            />
          }
          onPress={
            membership?.role === 'employee' ? () => router.push('/calendar-sync') : undefined
          }
          disabled={membership?.role !== 'employee'}
          testID="profile-calendar-export"
          divider
        />
        <ListItem
          title={t('profile.account')}
          subtitle={t('profile.accountHint')}
          leading={<Icon name="shield-checkmark-outline" size={22} />}
          onPress={() => router.push('/account')}
          testID="profile-account"
        />
      </Card>

      {signOut.isError ? <Notice tone="danger" message={t(errorKey(signOut.error))} /> : null}
      <Button
        testID="sign-out"
        label={t('profile.signOut')}
        variant="danger"
        icon="log-out-outline"
        fullWidth
        loading={signOut.isPending}
        onPress={() => signOut.mutate()}
      />

      <DevToolsSection />
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  identityText: {
    flex: 1,
    gap: spacing.xs,
  },
  groupCard: {
    paddingVertical: spacing.xs,
  },
});
