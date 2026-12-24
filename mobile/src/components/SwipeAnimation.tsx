/* Swipeable contact row: drag right to reveal archive, left to reveal
   delete. Springs back on release; onArchive/onDelete fire when released
   past the icon-pop threshold. */

import type { ReactNode } from 'react';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Archive, Trash2 } from 'lucide-react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useTheme } from '../context/ThemeContext';

const screenWidth = Dimensions.get('screen').width;
const CLAMP = screenWidth / 3;
const TRIGGER = screenWidth / 5;

interface SwipeAnimationProps {
  name?: string;
  subtitle?: string;
  initial?: string;
  onArchive?: () => void;
  onDelete?: () => void;
  /** Custom card content; defaults to the name/subtitle contact block. */
  children?: ReactNode;
}

export function SwipeAnimation({
  name = 'Andrew',
  subtitle = 'Software Developer',
  initial = 'A',
  onArchive,
  onDelete,
  children,
}: SwipeAnimationProps) {
  const { colors } = useTheme();
  const translateX = useSharedValue(0);
  const startX = useSharedValue(0);

  const pan = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .onStart(() => {
      startX.value = translateX.value;
    })
    .onUpdate((event) => {
      const next = startX.value + event.translationX;
      if (next > 0 && next < CLAMP) {
        translateX.value = next;
      } else if (next < 0 && next > -CLAMP) {
        translateX.value = next;
      }
    })
    .onEnd(() => {
      if (translateX.value > TRIGGER) {
        if (onArchive) runOnJS(onArchive)();
      } else if (translateX.value < -TRIGGER) {
        if (onDelete) runOnJS(onDelete)();
      }
      translateX.value = withSpring(0, { damping: 50 });
    });

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));
  const archiveStyle = useAnimatedStyle(() => ({
    transform: [{ scale: withSpring(translateX.value > TRIGGER ? 1.6 : 1) }],
  }));
  const binStyle = useAnimatedStyle(() => ({
    transform: [{ scale: withSpring(translateX.value < -TRIGGER ? 1.6 : 1) }],
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={styles.row}>
        <Animated.View style={[styles.action, styles.archive]}>
          <Animated.View style={archiveStyle}>
            <Archive size={22} color="#fff" />
          </Animated.View>
        </Animated.View>
        <Animated.View style={[styles.action, styles.bin]}>
          <Animated.View style={binStyle}>
            <Trash2 size={22} color="#fff" />
          </Animated.View>
        </Animated.View>
        <Animated.View style={[styles.card, { backgroundColor: colors.surface }, cardStyle]}>
          {children ?? (
            <>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{initial}</Text>
              </View>
              <View>
                <Text style={[styles.name, { color: colors.text }]}>{name}</Text>
                <Text style={[styles.subtitle, { color: colors.textFaint }]}>{subtitle}</Text>
              </View>
            </>
          )}
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'relative',
    flexDirection: 'row',
    width: '100%',
    height: 100,
    elevation: 5,
  },
  action: {
    width: '50%',
    height: 100,
    elevation: 5,
    justifyContent: 'center',
    borderRadius: 10,
  },
  archive: {
    backgroundColor: 'green',
    alignItems: 'flex-start',
    paddingLeft: 30,
  },
  bin: {
    backgroundColor: 'red',
    alignItems: 'flex-end',
    paddingRight: 30,
  },
  card: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    elevation: 5,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 50,
    height: 50,
    backgroundColor: 'purple',
    borderRadius: 25,
    marginLeft: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { color: '#fff', fontSize: 30, fontWeight: '600' },
  name: { marginLeft: 20, fontSize: 20, fontWeight: '700' },
  subtitle: { marginLeft: 20 },
});
