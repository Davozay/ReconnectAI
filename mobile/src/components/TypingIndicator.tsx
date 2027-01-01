/* Typing indicator bubble (native). Three bouncing dots, Messenger-style. */

import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../context/ThemeContext';

function Dot({ delay }: { delay: number }) {
  const { colors } = useTheme();
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withDelay(
      delay,
      withRepeat(
        withSequence(withTiming(-4, { duration: 280 }), withTiming(0, { duration: 280 })),
        -1,
        false,
      ),
    );
  }, [delay, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[styles.dot, { backgroundColor: colors.textFaint }, style]} />;
}

export function TypingIndicator({ label }: { label?: string }) {
  const { colors, fonts } = useTheme();
  return (
    <View
      style={[styles.bubble, { backgroundColor: colors.surfaceTint }]}
      accessibilityLabel={label ?? 'Typing'}
    >
      {label ? (
        <Text style={[styles.label, { color: colors.textFaint, fontFamily: fonts.body }]}>
          {label}
        </Text>
      ) : null}
      <View style={styles.dots}>
        <Dot delay={0} />
        <Dot delay={150} />
        <Dot delay={300} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 22,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  label: { fontSize: 13 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
