import type { ReactNode } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';

import { colors, radius, shadows, spacing, useIsWideLayout } from '@/shared/theme';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Modal surface for editors (shift, name, change request, …).
 *
 * - Phones: a full-height sheet (iOS page sheet, full screen elsewhere), as before.
 * - Wide screens: a centred dialog over a dimmed backdrop, so a desktop user keeps the
 *   page in view instead of the editor taking over the whole window.
 *
 * The content is responsible for its own header and close button.
 */
export function Sheet({ visible, onClose, children }: SheetProps) {
  const wide = useIsWideLayout();

  if (wide) {
    return (
      <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.backdrop}>
          <View style={styles.dialog}>{children}</View>
        </View>
      </Modal>
    );
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={onClose}
    >
      {children}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  dialog: {
    width: '100%',
    maxWidth: 600,
    height: '100%',
    maxHeight: 820,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    overflow: 'hidden',
    ...shadows.raised,
  },
});
