import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { fieldErrors } from '@/features/auth/domain/schemas';
import { useActiveMembership } from '@/features/auth/hooks/useAppAccess';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  ListItem,
  Notice,
  Screen,
  Section,
  SkeletonCard,
  TextField,
} from '@/shared/components';
import { useTranslation, type TranslationKey } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';

import { createLocation, fetchLocations } from '../api/businessApi';
import { locationSchema, type LocationInput } from '../domain/schemas';

/** Lists the business's locations; owners can add more (RLS enforces owner-only writes). */
export function LocationsScreen() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const membership = useActiveMembership();
  const businessId = membership?.businessId ?? '';
  const isOwner = membership?.role === 'owner';

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const locations = useQuery({
    queryKey: queryKeys.locations([businessId]),
    queryFn: () => fetchLocations(requireSupabase(), [businessId]),
    enabled: Boolean(businessId),
  });

  const mutation = useMutation({
    mutationFn: (input: LocationInput) => createLocation(requireSupabase(), businessId, input),
    onSuccess: () => {
      setName('');
      setAddress('');
      void queryClient.invalidateQueries({ queryKey: queryKeys.allLocations });
    },
  });

  const submit = () => {
    const parsed = locationSchema.safeParse({ name, address });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    mutation.mutate(parsed.data);
  };
  const err = (key: string) => (errors[key] ? t(errors[key] as TranslationKey) : undefined);

  return (
    <Screen edges={['bottom']} testID="screen-locations">
      {locations.isPending ? (
        <SkeletonCard />
      ) : locations.isError ? (
        <ErrorState message={t(errorKey(locations.error))} onRetry={() => locations.refetch()} />
      ) : locations.data.length === 0 ? (
        <EmptyState
          icon="location-outline"
          title={t('locations.emptyTitle')}
          message={t('locations.emptyMessage')}
        />
      ) : (
        <Card padding="lg" style={{ paddingVertical: 4 }}>
          {locations.data.map((l, i) => (
            <ListItem
              key={l.id}
              title={l.name}
              subtitle={l.address ?? undefined}
              leading={<Icon name="location-outline" size={22} />}
              divider={i < locations.data.length - 1}
            />
          ))}
        </Card>
      )}

      {isOwner ? (
        <Section title={t('locations.add')}>
          {mutation.isError ? <Notice tone="danger" message={t(errorKey(mutation.error))} /> : null}
          {mutation.isSuccess ? <Notice tone="success" message={t('locations.created')} /> : null}
          <TextField
            testID="new-location-name"
            label={t('onboarding.locationName')}
            placeholder={t('onboarding.locationNamePlaceholder')}
            value={name}
            onChangeText={setName}
            errorText={err('name')}
          />
          <TextField
            label={t('onboarding.locationAddress')}
            value={address}
            onChangeText={setAddress}
            errorText={err('address')}
          />
          <Button
            testID="new-location-submit"
            label={t('locations.add')}
            icon="add"
            onPress={submit}
            loading={mutation.isPending}
            fullWidth
          />
        </Section>
      ) : null}
    </Screen>
  );
}
