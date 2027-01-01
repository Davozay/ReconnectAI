/* Reaction list modal (native). Shows who reacted to a message and lets
   the viewer remove their own reaction. */

import { Modal, Pressable, StyleSheet, Text } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { Avatar, Btn, H2, P, Row } from './ui';

export interface ReactionRow {
  userId: string;
  name: string;
  emoji: string;
  mine: boolean;
}

export function ReactionListModal({
  visible,
  items,
  onRemove,
  onClose,
}: {
  visible: boolean;
  items: ReactionRow[];
  onRemove: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const mine = items.find((i) => i.mine) ?? null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={(e) => e.stopPropagation()}
        >
          <H2>Reactions</H2>
          {items.map((item) => (
            <Row key={`${item.userId}-${item.emoji}`}>
              <Avatar name={item.name} size={32} />
              <P style={{ flex: 1 }}>
                {item.name}
                {item.mine ? ' (you)' : ''}
              </P>
              <Text style={styles.emoji}>{item.emoji}</Text>
            </Row>
          ))}
          {mine && (
            <Btn title={`Remove ${mine.emoji}`} onPress={onRemove} variant="danger" />
          )}
          <Btn title="Close" onPress={onClose} variant="ghost" />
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
  emoji: { fontSize: 22 },
});
