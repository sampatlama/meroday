import { useState } from 'react';
import { Image, Modal, Platform, StyleSheet, View } from 'react-native';

import { AppText, Avatar, Button, Card, Notice } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { spacing } from '@/shared/theme';

import { pickAvatarImage, type PreparedAvatar } from '../api/avatarImage';
import { useAvatarUrl, useRemoveAvatar, useUploadAvatar } from '../hooks/useProfileActions';

export interface AvatarEditorProps {
  name: string;
  avatarPath: string | null;
}

/** Upload (with crop and preview), replace and remove one's own profile picture. All roles. */
export function AvatarEditor({ name, avatarPath }: AvatarEditorProps) {
  const { t } = useTranslation();
  const url = useAvatarUrl(avatarPath);
  const upload = useUploadAvatar();
  const remove = useRemoveAvatar();
  const [picked, setPicked] = useState<PreparedAvatar | null>(null);
  const [pickError, setPickError] = useState<unknown>(null);
  const [picking, setPicking] = useState(false);

  const choose = async () => {
    setPickError(null);
    upload.reset();
    remove.reset();
    setPicking(true);
    try {
      const image = await pickAvatarImage();
      if (image) setPicked(image);
    } catch (error) {
      setPickError(error);
    } finally {
      setPicking(false);
    }
  };

  const error = pickError ?? upload.error ?? remove.error;
  const busy = picking || upload.isPending || remove.isPending;

  return (
    <View style={styles.container} testID="avatar-editor">
      <Avatar name={name || '?'} size="xl" uri={url} testID="profile-avatar" />
      <View style={styles.actions}>
        <Button
          testID="avatar-choose"
          label={avatarPath ? t('settings.changePhoto') : t('settings.addPhoto')}
          icon="camera-outline"
          variant="secondary"
          size="sm"
          loading={picking || upload.isPending}
          disabled={busy}
          onPress={() => void choose()}
        />
        {avatarPath ? (
          <Button
            testID="avatar-remove"
            label={t('settings.removePhoto')}
            icon="trash-outline"
            variant="ghost"
            size="sm"
            loading={remove.isPending}
            disabled={busy}
            onPress={() => remove.mutate()}
          />
        ) : null}
      </View>
      <AppText variant="caption" tone="muted" style={styles.hint}>
        {t('settings.photoHint')}
      </AppText>
      {error ? <Notice tone="danger" message={t(errorKey(error))} testID="avatar-error" /> : null}

      <Modal
        visible={picked !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPicked(null)}
      >
        <View style={styles.backdrop}>
          <Card style={styles.previewCard} testID="avatar-preview">
            <AppText variant="heading">{t('settings.photoPreviewTitle')}</AppText>
            {picked ? <Image source={{ uri: picked.previewUri }} style={styles.preview} /> : null}
            {Platform.OS === 'web' ? (
              <AppText variant="caption" tone="secondary">
                {t('settings.photoPreviewWebNote')}
              </AppText>
            ) : null}
            <Button
              testID="avatar-confirm"
              label={t('settings.usePhoto')}
              icon="checkmark"
              fullWidth
              loading={upload.isPending}
              onPress={() => {
                if (!picked) return;
                upload.mutate(picked, { onSettled: () => setPicked(null) });
              }}
            />
            <Button
              label={t('settings.chooseAnother')}
              variant="secondary"
              fullWidth
              disabled={upload.isPending}
              onPress={() => {
                setPicked(null);
                void choose();
              }}
            />
            <Button
              label={t('settings.cancel')}
              variant="ghost"
              fullWidth
              disabled={upload.isPending}
              onPress={() => setPicked(null)}
            />
          </Card>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm },
  hint: { textAlign: 'center' },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  previewCard: { width: '100%', maxWidth: 380, alignItems: 'center', gap: spacing.md },
  preview: { width: 200, height: 200, borderRadius: 100 },
});
