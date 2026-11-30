import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';

import { saveMemberAssignment, type Catalog } from '@/features/scheduling/api/scheduleApi';
import type { RosterMember } from '@/features/scheduling/domain/roster';
import {
  AppText,
  Button,
  ChipSelect,
  IconButton,
  Notice,
  Screen,
  Section,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';
import { spacing } from '@/shared/theme';

const NONE = '__none__';

export interface MemberAssignmentSheetProps {
  member: RosterMember | null;
  businessId: string;
  catalog: Catalog;
  onClose: () => void;
}

/**
 * Sets a member's department (roster grouping) and default position (pre-selected when
 * creating shifts). Owners can edit anyone; managers their employees (enforced by RLS).
 */
export function MemberAssignmentSheet({
  member,
  businessId,
  catalog,
  onClose,
}: MemberAssignmentSheetProps) {
  return (
    <Modal
      visible={member !== null}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={onClose}
    >
      {member ? (
        <Body
          key={member.membershipId}
          member={member}
          businessId={businessId}
          catalog={catalog}
          onClose={onClose}
        />
      ) : null}
    </Modal>
  );
}

function Body({
  member,
  businessId,
  catalog,
  onClose,
}: Omit<MemberAssignmentSheetProps, 'member'> & { member: RosterMember }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [departmentId, setDepartmentId] = useState(member.departmentId ?? NONE);
  const [positionId, setPositionId] = useState(member.defaultPositionId ?? NONE);

  const save = useMutation({
    mutationFn: () =>
      saveMemberAssignment(requireSupabase(), {
        businessId,
        membershipId: member.membershipId,
        departmentId: departmentId === NONE ? null : departmentId,
        defaultPositionId: positionId === NONE ? null : positionId,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.rosterMembers(businessId) });
      onClose();
    },
  });

  return (
    <Screen edges={['top', 'bottom']} testID="member-assignment">
      <View style={styles.header}>
        <View style={styles.flex}>
          <AppText variant="overline" tone="muted">
            {t('catalog.assignmentTitle')}
          </AppText>
          <AppText variant="title">{member.name}</AppText>
        </View>
        <IconButton icon="close" accessibilityLabel={t('shiftEditor.close')} onPress={onClose} />
      </View>
      {save.isError ? <Notice tone="danger" message={t(errorKey(save.error))} /> : null}
      <Section title={t('catalog.department')}>
        <ChipSelect
          testID="assign-department"
          accessibilityLabel={t('catalog.department')}
          value={departmentId}
          onChange={setDepartmentId}
          options={[
            { value: NONE, label: t('catalog.none') },
            ...catalog.departments.map((d) => ({ value: d.id, label: d.name })),
          ]}
        />
      </Section>
      <Section title={t('catalog.defaultPosition')}>
        <ChipSelect
          testID="assign-position"
          accessibilityLabel={t('catalog.defaultPosition')}
          value={positionId}
          onChange={setPositionId}
          options={[
            { value: NONE, label: t('catalog.none') },
            ...catalog.positions.map((p) => ({ value: p.id, label: p.name, color: p.color })),
          ]}
        />
      </Section>
      <Button
        testID="assign-save"
        label={t('catalog.saveAssignment')}
        icon="checkmark"
        fullWidth
        loading={save.isPending}
        onPress={() => save.mutate()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  flex: {
    flex: 1,
  },
});
