import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppAccess } from '@/features/auth/hooks/useAppAccess';
import { useMyProfile } from '@/features/auth/hooks/useMyProfile';
import { useSignOut } from '@/features/auth/hooks/useSignOut';
import { useActiveBusinessStore } from '@/features/businesses/store/activeBusinessStore';
import { DevToolsSection } from '@/features/dev-tools';
import {
  AppText,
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

import { AvatarEditor } from './AvatarEditor';
import { EditNameSheet } from './EditNameSheet';
import { EmploymentInfoSection } from './EmploymentInfoSection';
import { canEditOwnName } from '../domain/permissions';
import { useSetLanguage, useUpdateMyName } from '../hooks/useProfileActions';

/**
 * Account settings shared by the manager and employee experiences, in three parts:
 * personal profile, employment information and account security.
 * What is editable follows the role; the database enforces the same rules.
 */
export function ProfileView() {
  const { t } = useTranslation();
  const access = useAppAccess();
  const profile = useMyProfile();
  const signOut = useSignOut();
  const locale = useLocaleStore((s) => s.locale);
  const setLanguage = useSetLanguage();
  const updateName = useUpdateMyName();
  const setPreferredBusiness = useActiveBusinessStore((s) => s.setPreferredBusiness);
  const [editingName, setEditingName] = useState(false);

  const ready = access.kind === 'ready' ? access : null;
  const membership = ready?.membership;
  const role = membership?.role ?? null;
  const name = profile.data?.fullName || profile.data?.email || '';
  const nameEditable = canEditOwnName(role);

  return (
    <Screen testID="screen-profile">
      <ScreenHeader title={t('profile.title')} />

      {/* 1. Personal profile */}
      <Section title={t('settings.personalTitle')}>
        <Card padding="lg" style={styles.personalCard}>
          {profile.isPending ? (
            <View style={styles.center}>
              <Skeleton width={96} height={96} radius={48} />
            </View>
          ) : (
            <AvatarEditor name={name} avatarPath={profile.data?.avatarPath ?? null} />
          )}
          <View style={styles.identity}>
            <View style={styles.nameRow}>
              <AppText variant="title" style={styles.flex} testID="profile-name">
                {name}
              </AppText>
              {nameEditable ? (
                <Button
                  testID="profile-edit-name"
                  label={t('settings.editName')}
                  icon="create-outline"
                  variant="ghost"
                  size="sm"
                  disabled={!profile.data}
                  onPress={() => {
                    updateName.reset();
                    setEditingName(true);
                  }}
                />
              ) : null}
            </View>
            <View style={styles.metaRow}>
              {membership ? <Badge label={t(`roles.${membership.role}`)} tone="accent" /> : null}
              {membership?.businessName ? (
                <AppText variant="caption" tone="secondary">
                  {membership.businessName}
                </AppText>
              ) : null}
            </View>
            {profile.data?.email ? (
              <AppText
                variant="caption"
                tone="secondary"
                accessibilityLabel={`${t('settings.loginEmail')}: ${profile.data.email}`}
              >
                {profile.data.email}
              </AppText>
            ) : null}
          </View>
        </Card>

        <AppText variant="label">{t('settings.language')}</AppText>
        <SegmentedControl<SupportedLocale>
          testID="language-control"
          accessibilityLabel={t('settings.language')}
          value={locale}
          onChange={(value) => setLanguage.mutate(value)}
          options={[
            { value: 'de', label: t('languages.de') },
            { value: 'en', label: t('languages.en') },
          ]}
        />
        {setLanguage.isError ? (
          <Notice tone="danger" message={t(errorKey(setLanguage.error))} />
        ) : null}
      </Section>

      {/* 2. Employment information */}
      {membership ? <EmploymentInfoSection membership={membership} /> : null}

      {membership ? (
        <Card padding="lg" style={styles.groupCard}>
          {membership.role !== 'employee' ? (
            <>
              <ListItem
                title={t('profile.locations')}
                subtitle={membership.locationName ?? t('profile.locationsHint')}
                leading={<Icon name="location-outline" size={22} />}
                onPress={() => router.push('/locations')}
                testID="profile-locations"
                divider
              />
              <ListItem
                title={t('profile.catalog')}
                subtitle={t('profile.catalogHint')}
                leading={<Icon name="pricetags-outline" size={22} />}
                onPress={() => router.push('/catalog')}
                testID="profile-catalog"
                divider
              />
            </>
          ) : null}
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
              membership.role === 'employee'
                ? t('profile.calendarExportHint')
                : t('common.comingSoon')
            }
            leading={
              <Icon
                name="calendar-outline"
                size={22}
                color={membership.role === 'employee' ? undefined : colors.textMuted}
              />
            }
            onPress={
              membership.role === 'employee' ? () => router.push('/calendar-sync') : undefined
            }
            disabled={membership.role !== 'employee'}
            testID="profile-calendar-export"
          />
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

      {/* 3. Account security */}
      <Section title={t('settings.securityTitle')}>
        <Card padding="lg" style={styles.groupCard}>
          <ListItem
            title={t('profile.security')}
            subtitle={t('profile.securityHint')}
            leading={<Icon name="key-outline" size={22} />}
            onPress={() => router.push('/security')}
            divider
            testID="profile-security"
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
      </Section>

      <DevToolsSection />

      {nameEditable ? (
        <EditNameSheet
          visible={editingName}
          title={t('settings.editName')}
          initialName={profile.data?.fullName ?? ''}
          saving={updateName.isPending}
          error={updateName.error}
          onSubmit={(fullName) =>
            updateName.mutate(fullName, { onSuccess: () => setEditingName(false) })
          }
          onClose={() => setEditingName(false)}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'flex-start' },
  personalCard: { gap: spacing.lg, backgroundColor: colors.surfaceWarm },
  identity: { gap: spacing.xs },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  flex: { flex: 1 },
  groupCard: {
    paddingVertical: spacing.xs,
  },
});
