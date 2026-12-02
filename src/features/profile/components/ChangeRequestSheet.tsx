import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';

import {
  AppText,
  Badge,
  Button,
  Card,
  ChipSelect,
  IconButton,
  ListItem,
  Notice,
  Screen,
  Section,
  TextField,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { requireSupabase } from '@/shared/lib/supabase';
import { spacing } from '@/shared/theme';

import {
  cancelChangeRequest,
  fetchMyChangeRequests,
  submitChangeRequest,
  type ChangeRequestStatus,
} from '../api/profileApi';
import { CHANGE_REQUEST_FIELDS, type ChangeRequestField } from '../domain/permissions';

export const myChangeRequestsKey = (membershipId: string) =>
  ['changeRequests', 'mine', membershipId] as const;

const STATUS_TONE: Record<ChangeRequestStatus, 'accent' | 'success' | 'danger' | 'neutral'> = {
  pending: 'accent',
  approved: 'success',
  rejected: 'danger',
  cancelled: 'neutral',
};

export interface ChangeRequestSheetProps {
  visible: boolean;
  membershipId: string;
  onClose: () => void;
}

/** Lets a member ask their business to correct information they cannot change themselves. */
export function ChangeRequestSheet({ visible, membershipId, onClose }: ChangeRequestSheetProps) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={onClose}
    >
      {visible ? <Body membershipId={membershipId} onClose={onClose} /> : null}
    </Modal>
  );
}

function Body({ membershipId, onClose }: { membershipId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [field, setField] = useState<ChangeRequestField>('full_name');
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [sent, setSent] = useState(false);

  const requests = useQuery({
    queryKey: myChangeRequestsKey(membershipId),
    queryFn: () => fetchMyChangeRequests(requireSupabase(), membershipId),
  });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: myChangeRequestsKey(membershipId) });

  const submit = useMutation({
    mutationFn: () =>
      submitChangeRequest(requireSupabase(), {
        field,
        requestedValue: value.trim(),
        reason: reason.trim() || undefined,
      }),
    onSuccess: async () => {
      setValue('');
      setReason('');
      setSent(true);
      await refresh();
    },
  });
  const cancel = useMutation({
    mutationFn: (id: string) => cancelChangeRequest(requireSupabase(), id),
    onSuccess: refresh,
  });

  return (
    <Screen edges={['top', 'bottom']} testID="change-request-sheet">
      <View style={styles.header}>
        <AppText variant="title" style={styles.flex}>
          {t('settings.requestTitle')}
        </AppText>
        <IconButton icon="close" accessibilityLabel={t('settings.cancel')} onPress={onClose} />
      </View>
      {sent ? <Notice tone="success" message={t('settings.requestSent')} /> : null}
      {submit.isError ? <Notice tone="danger" message={t(errorKey(submit.error))} /> : null}
      <Section title={t('settings.requestField')}>
        <ChipSelect<ChangeRequestField>
          testID="request-field"
          accessibilityLabel={t('settings.requestField')}
          value={field}
          onChange={(f) => {
            setField(f);
            setSent(false);
          }}
          options={CHANGE_REQUEST_FIELDS.map((f) => ({
            value: f,
            label: t(`settings.fields.${f}`),
          }))}
        />
      </Section>
      <TextField
        testID="request-value"
        label={t('settings.requestValue')}
        value={value}
        onChangeText={(v) => {
          setValue(v);
          setSent(false);
        }}
        maxLength={500}
      />
      <TextField
        testID="request-reason"
        label={t('settings.requestReason')}
        value={reason}
        onChangeText={setReason}
        maxLength={1000}
        multiline
      />
      <Button
        testID="request-submit"
        label={t('settings.requestSubmit')}
        icon="send-outline"
        fullWidth
        disabled={value.trim().length === 0}
        loading={submit.isPending}
        onPress={() => submit.mutate()}
      />

      {requests.data && requests.data.length > 0 ? (
        <Section title={t('settings.myRequests')}>
          {cancel.isError ? <Notice tone="danger" message={t(errorKey(cancel.error))} /> : null}
          <Card padding="lg" style={styles.list}>
            {requests.data.map((r, index) => (
              <ListItem
                key={r.id}
                testID={`my-request-${r.id}`}
                title={`${t(`settings.fields.${r.field}`)}: ${r.requestedValue}`}
                subtitle={r.reviewNote ?? undefined}
                trailing={
                  <View style={styles.trailing}>
                    <Badge
                      label={t(`settings.requestStatus.${r.status}`)}
                      tone={STATUS_TONE[r.status]}
                    />
                    {r.status === 'pending' ? (
                      <Button
                        label={t('settings.withdraw')}
                        variant="ghost"
                        size="sm"
                        loading={cancel.isPending && cancel.variables === r.id}
                        onPress={() => cancel.mutate(r.id)}
                      />
                    ) : null}
                  </View>
                }
                divider={index < requests.data.length - 1}
              />
            ))}
          </Card>
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  list: { paddingVertical: spacing.xs },
  trailing: { alignItems: 'flex-end', gap: spacing.xs },
});
