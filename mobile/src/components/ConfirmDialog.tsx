/* Reusable confirmation modal. Same sheet styling as ReportDialog. */

import { Modal, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { Btn, H2, Muted } from './ui';

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  danger = false,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <Pressable
          style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={(e) => e.stopPropagation()}
        >
          <H2>{title}</H2>
          <Muted>{message}</Muted>
          <Btn
            title={confirmLabel}
            onPress={onConfirm}
            variant={danger ? 'danger' : undefined}
          />
          <Btn title={cancelLabel} onPress={onCancel} variant="ghost" />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 10, maxHeight: '90%' },
});
