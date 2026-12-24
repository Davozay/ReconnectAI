/* Reusable in-app action sheet. Same styling as ConfirmDialog /
   ReportDialog — replaces native multi-button alerts. */

import { Modal, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { Btn, H2, Muted } from './ui';

export interface SheetAction {
  label: string;
  danger?: boolean;
  onPress: () => void;
}

export function ActionSheetDialog({
  visible,
  title,
  message,
  actions,
  cancelLabel = 'Cancel',
  onCancel,
}: {
  visible: boolean;
  title: string;
  message?: string;
  actions: SheetAction[];
  cancelLabel?: string;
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
          {message ? <Muted numberOfLines={8}>{message}</Muted> : null}
          {actions.map((a) => (
            <Btn
              key={a.label}
              title={a.label}
              onPress={() => {
                onCancel();
                a.onPress();
              }}
              variant={a.danger ? 'danger' : 'ghost'}
            />
          ))}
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
