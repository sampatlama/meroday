import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import type { MembershipSummary } from '@/features/businesses/domain/access';
import {
  Button,
  Card,
  ErrorState,
  Icon,
  ListItem,
  Notice,
  Section,
  Skeleton,
} from '@/shared/components';
import type { IconName } from '@/shared/components/Icon';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { requireSupabase } from '@/shared/lib/supabase';
import { spacing } from '@/shared/theme';

import { ChangeRequestSheet } from './ChangeRequestSheet';
import { fetchEmploymentInfo } from '../api/profileApi';

/**
 * Business-controlled information. Read-only for everyone here: employees request
 * corrections, managers' details are managed by the owner, owners manage the team elsewhere.
 */
export function EmploymentInfoSection({ membership }: { membership: MembershipSummary }) {
  const { t, locale } = useTranslation();
  const [requesting, setRequesting] = useState(false);
  const isEmployee = membership.role === 'employee';

  const info = useQuery({
    queryKey: ['employmentInfo', membership.id] as const,
    queryFn: () => fetchEmploymentInfo(requireSupabase(), membership.id),
  });

  const notSet = t('settings.notSet');
  const hours = info.data?.contractedWeeklyMinutes;
  const startDate = info.data?.startDate
    ? new Intl.DateTimeFormat(locale === 'de' ? 'de-AT' : 'en-GB', { dateStyle: 'medium' }).format(
        new Date(`${info.data.startDate}T12:00:00`),
      )
    : null;

  const rows: { key: string; title: string; value: string; icon: IconName }[] = [
    {
      key: 'business',
      title: t('settings.business'),
      value: membership.businessName,
      icon: 'storefront-outline',
    },
    {
      key: 'role',
      title: t('settings.role'),
      value: t(`roles.${membership.role}`),
      icon: 'ribbon-outline',
    },
  ];
  if (membership.role !== 'owner') {
    rows.push({
      key: 'location',
      title: t('settings.location'),
      value:
        membership.locationName ??
        (membership.role === 'manager' ? t('settings.allLocations') : notSet),
      icon: 'location-outline',
    });
  }
  if (isEmployee) {
    rows.push(
      {
        key: 'department',
        title: t('settings.department'),
        value: info.data?.departmentName ?? notSet,
        icon: 'people-outline',
      },
      {
        key: 'position',
        title: t('settings.position'),
        value: info.data?.positionName ?? notSet,
        icon: 'pricetag-outline',
      },
      {
        key: 'type',
        title: t('settings.employmentType'),
        value: info.data?.employmentType
          ? t(`settings.employmentTypes.${info.data.employmentType}`)
          : notSet,
        icon: 'briefcase-outline',
      },
      {
        key: 'contract',
        title: t('settings.contract'),
        value:
          hours != null
            ? t('settings.contractValue', { hours: Math.round((hours / 60) * 10) / 10 })
            : notSet,
        icon: 'time-outline',
      },
      {
        key: 'start',
        title: t('settings.startDate'),
        value: startDate ?? notSet,
        icon: 'calendar-outline',
      },
      {
        key: 'phone',
        title: t('settings.phone'),
        value: info.data?.phone ?? notSet,
        icon: 'call-outline',
      },
    );
  }

  return (
    <Section title={t('settings.employmentTitle')}>
      <Notice
        tone="info"
        message={
          isEmployee
            ? t('settings.employeeEmploymentNote')
            : membership.role === 'manager'
              ? t('settings.managerEmploymentNote')
              : t('settings.ownerEmploymentNote')
        }
      />
      {info.isError ? (
        <Card>
          <ErrorState message={t(errorKey(info.error))} onRetry={() => info.refetch()} />
        </Card>
      ) : (
        <Card padding="lg" style={{ paddingVertical: spacing.xs }} testID="employment-info">
          {rows.map((row, index) => (
            <ListItem
              key={row.key}
              testID={`employment-${row.key}`}
              title={row.title}
              subtitle={info.isPending && index > 2 ? undefined : row.value}
              leading={<Icon name={row.icon} size={22} />}
              trailing={
                info.isPending && index > 2 ? <Skeleton width={80} height={14} /> : undefined
              }
              divider={index < rows.length - 1}
            />
          ))}
        </Card>
      )}
      {membership.role === 'owner' ? (
        <Button
          label={t('team.title')}
          icon="people-outline"
          variant="secondary"
          fullWidth
          onPress={() => router.push('/manager/employees')}
        />
      ) : (
        <Button
          testID="request-correction"
          label={t('settings.requestCorrection')}
          icon="create-outline"
          variant="secondary"
          fullWidth
          onPress={() => setRequesting(true)}
        />
      )}
      <ChangeRequestSheet
        visible={requesting}
        membershipId={membership.id}
        onClose={() => setRequesting(false)}
      />
    </Section>
  );
}
