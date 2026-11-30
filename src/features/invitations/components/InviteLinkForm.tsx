import { router } from 'expo-router';
import { useState } from 'react';

import { Button, TextField } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';

import { parseInvitationToken } from '../domain/inviteLink';

/** Paste an invitation link (or token) and open the invitation screen. */
export function InviteLinkForm() {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | undefined>();

  const submit = () => {
    const token = parseInvitationToken(value);
    if (!token) {
      setError(t('validation.invalidLink'));
      return;
    }
    setError(undefined);
    router.push({ pathname: '/invite', params: { token } });
  };

  return (
    <>
      <TextField
        testID="invite-link-input"
        label={t('onboarding.linkLabel')}
        value={value}
        onChangeText={setValue}
        errorText={error}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="meroday://invite?token=…"
        onSubmitEditing={submit}
      />
      <Button
        testID="invite-link-submit"
        label={t('onboarding.openInvitation')}
        variant="secondary"
        icon="mail-open-outline"
        onPress={submit}
        fullWidth
      />
    </>
  );
}
