/* Swipe-to-reply wrapper for one chat bubble. Their messages drag left to
   right, my messages drag right to left; releasing past the threshold fires
   onReply and the bubble springs back. Taps and long-presses on the child
   pass through untouched. */

import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Reply } from 'lucide-react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useTheme } from '../context/ThemeContext';

const TRIGGER = 56;
const CLAMP = 96;

interface ReplySwipeableProps {
  /** True for my own (right-aligned) bubbles: reply drag goes right to left. */
  mine: boolean;
  onReply: () => void;
  children: ReactNode;
}

export function ReplySwipeable({ mine, onReply, children }: ReplySwipeableProps) {
  const { colors } = useTheme();
  const translateX = useSharedValue(0);
  const startX = useSharedValue(0);

  const pan = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-12, 12])
    .onStart(() => {
      startX.value = translateX.value;
    })
    .onUpdate((event) => {
      const next = startX.value + event.translationX;
      // Only the reply direction moves: +X for theirs, -X for mine.
      if (mine) {
        translateX.value = Math.max(-CLAMP, Math.min(0, next));
      } else {
        translateX.value = Math.min(CLAMP, Math.max(0, next));
      }
    })
    .onEnd(() => {
      const past = mine ? translateX.value < -TRIGGER : translateX.value > TRIGGER;
      if (past) runOnJS(onReply)();
      translateX.value = withSpring(0, { damping: 30, stiffness: 320 });
    });

  const dragStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const iconStyle = useAnimatedStyle(() => {
    const progress = Math.min(Math.abs(translateX.value) / TRIGGER, 1);
    return {
      opacity: progress,
      transform: [{ scale: 0.6 + 0.4 * progress }],
    };
  });

  return (
    <View style={[styles.row, mine ? styles.rowMine : styles.rowTheirs]}>
      {!mine && (
        <Animated.View style={[styles.icon, styles.iconLeft, iconStyle]}>
          <Reply size={22} color={colors.textFaint} />
        </Animated.View>
      )}
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.bubble, dragStyle]}>{children}</Animated.View>
      </GestureDetector>
      {mine && (
        <Animated.View style={[styles.icon, styles.iconRight, iconStyle]}>
          <Reply size={22} color={colors.textFaint} />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowMine: { justifyContent: 'flex-end' },
  rowTheirs: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '85%' },
  icon: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconLeft: { left: 0 },
  iconRight: { right: 0 },
});
