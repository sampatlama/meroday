import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useActiveMembership } from '@/features/auth/hooks/useAppAccess';
import {
  AppText,
  Button,
  Card,
  ChipSelect,
  ErrorState,
  ListItem,
  Notice,
  Screen,
  Section,
  SkeletonCard,
  TextField,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';
import { radius, spacing } from '@/shared/theme';

import { createDepartment, createPosition, fetchCatalog } from '../api/scheduleApi';

/** Colours for positions, chosen to stay distinguishable and readable on light chips. */
export const POSITION_COLORS = [
  '#0F766E',
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#EA580C',
  '#CA8A04',
  '#4B5563',
];
const NONE = '__none__';

/** Departments group the roster; positions describe the work of a shift. Owners edit both. */
export function CatalogScreen() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const membership = useActiveMembership();
  const businessId = membership?.businessId ?? '';
  const isOwner = membership?.role === 'owner';

  const catalog = useQuery({
    queryKey: queryKeys.catalog(businessId),
    queryFn: () => fetchCatalog(requireSupabase(), businessId),
    enabled: Boolean(businessId),
  });
  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.catalog(businessId) });

  const [departmentName, setDepartmentName] = useState('');
  const [positionName, setPositionName] = useState('');
  const [positionDepartment, setPositionDepartment] = useState<string>(NONE);
  const [color, setColor] = useState<string>(POSITION_COLORS[0]!);

  const addDepartment = useMutation({
    mutationFn: () => createDepartment(requireSupabase(), businessId, departmentName.trim()),
    onSuccess: () => {
      setDepartmentName('');
      void invalidate();
    },
  });
  const addPosition = useMutation({
    mutationFn: () =>
      createPosition(requireSupabase(), {
        businessId,
        name: positionName.trim(),
        departmentId: positionDepartment === NONE ? null : positionDepartment,
        color,
      }),
    onSuccess: () => {
      setPositionName('');
      void invalidate();
    },
  });

  if (catalog.isPending) {
    return (
      <Screen edges={['bottom']}>
        <SkeletonCard />
      </Screen>
    );
  }
  if (catalog.isError) {
    return (
      <Screen edges={['bottom']}>
        <ErrorState message={t(errorKey(catalog.error))} onRetry={() => catalog.refetch()} />
      </Screen>
    );
  }

  const { departments, positions } = catalog.data;
  const departmentNameById = new Map(departments.map((d) => [d.id, d.name]));

  return (
    <Screen edges={['bottom']} testID="screen-catalog">
      {!isOwner ? <Notice tone="info" message={t('catalog.ownerOnly')} /> : null}

      <Section title={t('catalog.departments')}>
        {departments.length === 0 ? (
          <AppText tone="muted">{t('catalog.noDepartments')}</AppText>
        ) : (
          <Card padding="lg" style={styles.list}>
            {departments.map((d, i) => (
              <ListItem key={d.id} title={d.name} divider={i < departments.length - 1} />
            ))}
          </Card>
        )}
        {isOwner ? (
          <>
            {addDepartment.isError ? (
              <Notice tone="danger" message={t(errorKey(addDepartment.error))} />
            ) : null}
            <View style={styles.addRow}>
              <TextField
                testID="new-department"
                label={t('catalog.departmentName')}
                value={departmentName}
                onChangeText={setDepartmentName}
                containerStyle={styles.flex}
              />
            </View>
            <Button
              testID="add-department"
              label={t('catalog.addDepartment')}
              icon="add"
              variant="secondary"
              disabled={!departmentName.trim()}
              loading={addDepartment.isPending}
              onPress={() => addDepartment.mutate()}
            />
          </>
        ) : null}
      </Section>

      <Section title={t('catalog.positions')}>
        {positions.length === 0 ? (
          <AppText tone="muted">{t('catalog.noPositions')}</AppText>
        ) : (
          <Card padding="lg" style={styles.list}>
            {positions.map((p, i) => (
              <ListItem
                key={p.id}
                title={p.name}
                subtitle={p.departmentId ? departmentNameById.get(p.departmentId) : undefined}
                leading={
                  <View
                    style={[styles.swatch, { backgroundColor: p.color ?? POSITION_COLORS[6] }]}
                  />
                }
                divider={i < positions.length - 1}
              />
            ))}
          </Card>
        )}
        {isOwner ? (
          <>
            {addPosition.isError ? (
              <Notice tone="danger" message={t(errorKey(addPosition.error))} />
            ) : null}
            <TextField
              testID="new-position"
              label={t('catalog.positionName')}
              value={positionName}
              onChangeText={setPositionName}
            />
            <AppText variant="label" tone="secondary">
              {t('catalog.positionDepartment')}
            </AppText>
            <ChipSelect
              accessibilityLabel={t('catalog.positionDepartment')}
              value={positionDepartment}
              onChange={setPositionDepartment}
              options={[
                { value: NONE, label: t('catalog.none') },
                ...departments.map((d) => ({ value: d.id, label: d.name })),
              ]}
            />
            <ChipSelect
              accessibilityLabel="Colour"
              layout="scroll"
              value={color}
              onChange={setColor}
              options={POSITION_COLORS.map((c) => ({ value: c, label: ' ', color: c }))}
            />
            <Button
              testID="add-position"
              label={t('catalog.addPosition')}
              icon="add"
              variant="secondary"
              disabled={!positionName.trim()}
              loading={addPosition.isPending}
              onPress={() => addPosition.mutate()}
            />
          </>
        ) : null}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  list: {
    paddingVertical: spacing.xs,
  },
  addRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  swatch: {
    width: 20,
    height: 20,
    borderRadius: radius.sm,
  },
});
