import { useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';

import { AppText, Button, IconButton, Notice, Screen, TextField } from '@/shared/components';
import { useTranslation, type TranslationKey } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { spacing } from '@/shared/theme';

import { displayNameSchema } from '../domain/displayName';

export interface EditNameSheetProps {
  visible: boolean;
  title: string;
  /** Shown below the field, e.g. that the change is audited. */
  note?: string;
  initialName: string;
  saving: boolean;
  error: unknown;
  onSubmit: (fullName: string) => void;
  onClose: () => void;
  testID?: string;
}

/** Name editor used for one's own name and for authorized edits of team members. */
export function EditNameSheet(props: EditNameSheetProps) {
  return (
    <Modal
      visible={props.visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={props.onClose}
    >
      {props.visible ? <Body key={props.initialName} {...props} /> : null}
    </Modal>
  );
}

function Body({
  title,
  note,
  initialName,
  saving,
  error,
  onSubmit,
  onClose,
  testID,
}: EditNameSheetProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(initialName);
  const [validation, setValidation] = useState<string | null>(null);

  const submit = () => {
    const parsed = displayNameSchema.safeParse(name);
    if (!parsed.success) {
      setValidation(parsed.error.issues[0]?.message ?? 'validation.required');
      return;
    }
    setValidation(null);
    onSubmit(parsed.data);
  };

  return (
    <Screen edges={['top', 'bottom']} testID={testID ?? 'edit-name-sheet'}>
      <View style={styles.header}>
        <AppText variant="title" style={styles.flex}>
          {title}
        </AppText>
        <IconButton icon="close" accessibilityLabel={t('settings.cancel')} onPress={onClose} />
      </View>
      {error ? <Notice tone="danger" message={t(errorKey(error))} /> : null}
      <TextField
        testID="edit-name-input"
        label={t('settings.name')}
        value={name}
        onChangeText={setName}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        maxLength={200}
        errorText={validation ? t(validation as TranslationKey) : undefined}
        onSubmitEditing={submit}
        returnKeyType="done"
      />
      {note ? (
        <AppText variant="caption" tone="secondary">
          {note}
        </AppText>
      ) : null}
      <Button
        testID="edit-name-save"
        label={t('settings.saveName')}
        icon="checkmark"
        fullWidth
        loading={saving}
        onPress={submit}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
});
