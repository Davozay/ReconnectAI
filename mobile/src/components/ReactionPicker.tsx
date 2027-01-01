/* Animated reaction picker (native). Quick emojis pop in one by one,
   Messenger-style, with a plus button opening a wider emoji grid. */

import { useEffect } from 'react';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Plus, X } from 'lucide-react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../context/ThemeContext';
import { P, Row } from './ui';

const QUICK = ['❤️', '👍', '😂', '😮', '😢'];

const ALL = [
  '😀', '😁', '😂', '🤣', '😊', '😍', '😘', '😎',
  '🤔', '😐', '😮', '😢', '😭', '😡', '😴', '🤯',
  '🥳', '😇', '🤠', '🫡', '👍', '👎', '👏', '🙏',
  '💪', '👊', '✌️', '🤝', '👌', '🫶', '❤️', '🧡',
  '💛', '💚', '💙', '💜', '🖤', '🤍', '💔', '💯',
  '🔥', '🎉', '⭐', '🌟', '✨', '🎶', '💡', '✅',
  '❌', '❓', '❗', '💤', '👀', '🙈', '🙉', '🙊',
  '🐶', '🐱', '🍕', '🎂', '⚽', '🚗', '✈️', '🌈',
  '☀️', '🌙',
];

function QuickEmoji({
  emoji,
  index,
  onPress,
}: {
  emoji: string;
  index: number;
  onPress: () => void;
}) {
  const scale = useSharedValue(0);
  const y = useSharedValue(14);
  useEffect(() => {
    scale.value = withDelay(index * 60, withSpring(1, { damping: 9, stiffness: 380 }));
    y.value = withDelay(index * 60, withSpring(0, { damping: 12, stiffness: 380 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style = useAnimatedStyle(() => ({
    opacity: scale.value,
    transform: [{ translateY: y.value }, { scale: scale.value }],
  }));
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`React ${emoji}`}
      style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}
    >
      <Animated.Text style={[styles.quickEmoji, style]}>{emoji}</Animated.Text>
    </Pressable>
  );
}

function PlusButton({ index, onPress }: { index: number; onPress: () => void }) {
  const { colors } = useTheme();
  const scale = useSharedValue(0);
  useEffect(() => {
    scale.value = withDelay(index * 60, withSpring(1, { damping: 9, stiffness: 380 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style = useAnimatedStyle(() => ({
    opacity: scale.value,
    transform: [{ scale: scale.value }],
  }));
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel="More reactions"
      style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}
    >
      <Animated.View
        style={[styles.plus, { backgroundColor: colors.field, borderColor: colors.line }, style]}
      >
        <Plus size={20} color={colors.textSoft} />
      </Animated.View>
    </Pressable>
  );
}

function PickerBody({
  onPick,
  onClose,
}: {
  onPick: (emoji: string) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);

  const sheetScale = useSharedValue(0.9);
  const sheetOpacity = useSharedValue(0);
  useEffect(() => {
    sheetScale.value = withSpring(1, { damping: 15, stiffness: 320 });
    sheetOpacity.value = withTiming(1, { duration: 160 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const sheetStyle = useAnimatedStyle(() => ({
    opacity: sheetOpacity.value,
    transform: [{ scale: sheetScale.value }],
  }));

  return (
    <Pressable style={styles.backdrop} onPress={onClose}>
      <Pressable
        style={[
          expanded ? styles.panel : styles.bar,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
        onPress={(e) => e.stopPropagation()}
      >
        <Animated.View style={sheetStyle}>
          {expanded ? (
            <View style={styles.panelInner}>
              <Row>
                <P style={styles.panelTitle}>Pick a reaction</P>
                <View style={styles.spacer} />
                <Pressable
                  onPress={onClose}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Close reactions"
                  style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}
                >
                  <X size={20} color={colors.textSoft} />
                </Pressable>
              </Row>
              <ScrollView
                contentContainerStyle={styles.grid}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {ALL.map((e) => (
                  <Pressable
                    key={e}
                    onPress={() => onPick(e)}
                    accessibilityRole="button"
                    accessibilityLabel={`React ${e}`}
                    style={({ pressed }) => [
                      styles.cell,
                      { opacity: pressed ? 0.6 : 1 },
                    ]}
                  >
                    <Text style={styles.cellEmoji}>{e}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : (
            <Row style={styles.quickRow}>
              {QUICK.map((e, i) => (
                <QuickEmoji key={e} emoji={e} index={i} onPress={() => onPick(e)} />
              ))}
              <PlusButton index={QUICK.length} onPress={() => setExpanded(true)} />
            </Row>
          )}
        </Animated.View>
      </Pressable>
    </Pressable>
  );
}

export function ReactionPicker({
  visible,
  onPick,
  onClose,
}: {
  visible: boolean;
  onPick: (emoji: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {visible ? <PickerBody onPick={onPick} onClose={onClose} /> : null}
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
  bar: {
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 8,
  },
  panel: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 14,
    maxHeight: '70%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 8,
  },
  panelInner: { gap: 10 },
  panelTitle: { fontSize: 15, fontWeight: '700' },
  spacer: { flex: 1 },
  quickRow: { gap: 2 },
  quickEmoji: { fontSize: 32, paddingHorizontal: 4, paddingVertical: 2 },
  plus: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  cellEmoji: { fontSize: 28 },
});
