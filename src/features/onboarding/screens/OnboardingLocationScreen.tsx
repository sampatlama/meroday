import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';

import { fieldErrors } from '@/features/auth/domain/schemas';
import { useAppAccess } from '@/features/auth/hooks/useAppAccess';
import { createLocation, fetchBusiness } from '@/features/businesses/api/businessApi';
import {
  formatAddress,
  locationSchema,
  type LocationInput,
} from '@/features/businesses/domain/schemas';
import {
  Button,
  EmptyState,
  LoadingState,
  Notice,
  Screen,
  ScreenHeader,
  StepIndicator,
  TextField,
} from '@/shared/components';
import { useTranslation, type TranslationKey } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';

/** Owner onboarding step 4: the first workplace location. */
export function OnboardingLocationScreen() {
  const { t } = useTranslation();
  const access = useAppAccess();
  const queryClient = useQueryClient();
  const membership = access.kind === 'needsLocation' ? access.membership : null;
  const businessId = membership?.businessId ?? null;

  const business = useQuery({
    queryKey: queryKeys.business(businessId ?? 'none'),
    queryFn: () => fetchBusiness(requireSupabase(), businessId!),
    enabled: Boolean(businessId),
  });

  const [name, setName] = useState('');
  // null = untouched: the business address is shown as the default.
  const [addressInput, setAddress] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const b = business.data;
  const defaultAddress =
    b?.streetAddress && b.postalCode && b.city
      ? formatAddress({ streetAddress: b.streetAddress, postalCode: b.postalCode, city: b.city })
      : '';
  const address = addressInput ?? defaultAddress;

  const mutation = useMutation({
    mutationFn: (input: LocationInput) => createLocation(requireSupabase(), businessId!, input),
  });

  if (access.kind === 'loading') return <LoadingState fill />;
  // Already onboarded (or not an owner): nothing to do here.
  if (!membership && !mutation.isSuccess) return <Redirect href="/" />;

  if (mutation.isSuccess) {
    return (
      <Screen edges={['top', 'bottom']} centered testID="screen-onboarding-done">
        <EmptyState
          icon="checkmark-circle-outline"
          title={t('onboarding.doneTitle')}
          message={t('onboarding.doneMessage', { business: membership?.businessName ?? '' })}
          action={{
            label: t('onboarding.goToDashboard'),
            onPress: async () => {
              await queryClient.invalidateQueries({ queryKey: queryKeys.allLocations });
              router.replace('/');
            },
          }}
        />
      </Screen>
    );
  }

  const submit = () => {
    const parsed = locationSchema.safeParse({ name, address });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    mutation.mutate(parsed.data);
  };
  const err = (key: string) => (errors[key] ? t(errors[key] as TranslationKey) : undefined);

  return (
    <Screen edges={['top', 'bottom']} testID="screen-onboarding-location">
      <StepIndicator current={4} total={4} label={t('onboarding.step', { current: 4, total: 4 })} />
      <ScreenHeader
        title={t('onboarding.locationTitle')}
        subtitle={t('onboarding.locationSubtitle')}
      />
      {mutation.isError ? <Notice tone="danger" message={t(errorKey(mutation.error))} /> : null}
      <TextField
        testID="location-name"
        label={t('onboarding.locationName')}
        placeholder={t('onboarding.locationNamePlaceholder')}
        value={name}
        onChangeText={setName}
        errorText={err('name')}
      />
      <TextField
        testID="location-address"
        label={t('onboarding.locationAddress')}
        value={address}
        onChangeText={setAddress}
        errorText={err('address')}
        multiline
      />
      <Button
        testID="location-submit"
        label={t('onboarding.createLocation')}
        onPress={submit}
        loading={mutation.isPending}
        fullWidth
      />
    </Screen>
  );
}
