import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { fieldErrors } from '@/features/auth/domain/schemas';
import { useSessionStore } from '@/features/auth/store/sessionStore';
import { createBusiness } from '@/features/businesses/api/businessApi';
import {
  businessAddressSchema,
  businessBasicsSchema,
  DEFAULT_COUNTRY,
  DEFAULT_TIMEZONE,
  INDUSTRIES,
  type CreateBusinessInput,
  type Industry,
} from '@/features/businesses/domain/schemas';
import { useActiveBusinessStore } from '@/features/businesses/store/activeBusinessStore';
import {
  AppText,
  Button,
  Notice,
  OptionList,
  Screen,
  ScreenHeader,
  StepIndicator,
  TextField,
} from '@/shared/components';
import { useTranslation, type TranslationKey } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';
import { spacing } from '@/shared/theme';

const TOTAL_STEPS = 4; // basics, address, region, first location (next screen)

/** Owner onboarding steps 1–3: business basics, address, country and time zone. */
export function OnboardingBusinessScreen() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const userId = useSessionStore((s) => s.session?.user.id ?? '');
  const setPreferredBusiness = useActiveBusinessStore((s) => s.setPreferredBusiness);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState<Industry | null>(null);
  const [streetAddress, setStreetAddress] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [city, setCity] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const mutation = useMutation({
    mutationFn: (input: CreateBusinessInput) => createBusiness(requireSupabase(), input),
    onSuccess: async (businessId) => {
      setPreferredBusiness(businessId);
      await queryClient.invalidateQueries({ queryKey: queryKeys.memberships(userId) });
      router.replace('/onboarding/location');
    },
  });

  const err = (key: string) => (errors[key] ? t(errors[key] as TranslationKey) : undefined);

  const next = () => {
    if (step === 1) {
      const parsed = businessBasicsSchema.safeParse({ name, industry });
      if (!parsed.success) return setErrors(fieldErrors(parsed.error));
      setErrors({});
      setStep(2);
    } else if (step === 2) {
      const parsed = businessAddressSchema.safeParse({ streetAddress, postalCode, city });
      if (!parsed.success) return setErrors(fieldErrors(parsed.error));
      setErrors({});
      setStep(3);
    } else {
      const basics = businessBasicsSchema.parse({ name, industry });
      const address = businessAddressSchema.parse({ streetAddress, postalCode, city });
      mutation.mutate({
        ...basics,
        ...address,
        countryCode: DEFAULT_COUNTRY,
        timezone: DEFAULT_TIMEZONE,
      });
    }
  };

  const back = () => {
    setErrors({});
    if (step === 1) router.back();
    else setStep((s) => (s === 3 ? 2 : 1));
  };

  return (
    <Screen edges={['top', 'bottom']} testID={`screen-onboarding-step-${step}`}>
      <StepIndicator
        current={step}
        total={TOTAL_STEPS}
        label={t('onboarding.step', { current: step, total: TOTAL_STEPS })}
      />

      {step === 1 ? (
        <>
          <ScreenHeader title={t('onboarding.basicsTitle')} />
          <TextField
            testID="business-name"
            label={t('onboarding.businessName')}
            value={name}
            onChangeText={setName}
            errorText={err('name')}
            autoComplete="organization"
          />
          <View style={styles.group}>
            <AppText variant="label" tone="secondary">
              {t('onboarding.industry')}
            </AppText>
            <OptionList<Industry>
              testID="business-industry"
              accessibilityLabel={t('onboarding.industry')}
              value={industry}
              onChange={setIndustry}
              errorText={err('industry')}
              options={INDUSTRIES.map((value) => ({ value, label: t(`industries.${value}`) }))}
            />
          </View>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <ScreenHeader title={t('onboarding.addressTitle')} />
          <TextField
            testID="business-street"
            label={t('onboarding.street')}
            value={streetAddress}
            onChangeText={setStreetAddress}
            errorText={err('streetAddress')}
            autoComplete="street-address"
            textContentType="streetAddressLine1"
          />
          <TextField
            testID="business-postal-code"
            label={t('onboarding.postalCode')}
            value={postalCode}
            onChangeText={setPostalCode}
            errorText={err('postalCode')}
            keyboardType="number-pad"
            maxLength={4}
            autoComplete="postal-code"
            textContentType="postalCode"
          />
          <TextField
            testID="business-city"
            label={t('onboarding.city')}
            value={city}
            onChangeText={setCity}
            errorText={err('city')}
            textContentType="addressCity"
          />
        </>
      ) : null}

      {step === 3 ? (
        <>
          <ScreenHeader title={t('onboarding.regionTitle')} subtitle={t('onboarding.regionHint')} />
          <View style={styles.group}>
            <AppText variant="label" tone="secondary">
              {t('onboarding.country')}
            </AppText>
            <OptionList
              testID="business-country"
              accessibilityLabel={t('onboarding.country')}
              value={DEFAULT_COUNTRY}
              onChange={() => undefined}
              options={[{ value: DEFAULT_COUNTRY, label: t('onboarding.austria') }]}
            />
          </View>
          <View style={styles.group}>
            <AppText variant="label" tone="secondary">
              {t('onboarding.timezone')}
            </AppText>
            <OptionList
              testID="business-timezone"
              accessibilityLabel={t('onboarding.timezone')}
              value={DEFAULT_TIMEZONE}
              onChange={() => undefined}
              options={[{ value: DEFAULT_TIMEZONE, label: t('onboarding.vienna') }]}
            />
          </View>
          {mutation.isError ? (
            <Notice
              tone="danger"
              message={t(errorKey(mutation.error))}
              testID="create-business-error"
            />
          ) : null}
        </>
      ) : null}

      <View style={styles.actions}>
        <Button
          testID="onboarding-next"
          label={step === 3 ? t('onboarding.createBusiness') : t('onboarding.next')}
          onPress={next}
          loading={mutation.isPending}
          fullWidth
        />
        <Button
          label={t('onboarding.back')}
          variant="ghost"
          onPress={back}
          disabled={mutation.isPending}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: spacing.xs,
  },
  actions: {
    gap: spacing.sm,
    alignItems: 'center',
  },
});
