/* Generative "memory photo" (native SVG port of web MemoryArt).
   Deterministic abstract art derived from a seed string — same palettes,
   same RNG, so a seed looks alike on web and mobile. */

import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../context/ThemeContext';

const PALETTES: [string, string][] = [
  ['#6255e8', '#b7aefc'],
  ['#ff766b', '#ffc9c4'],
  ['#0ea5e9', '#a5e3fc'],
  ['#16a34a', '#a9e8c3'],
  ['#d946ef', '#f3b8fd'],
  ['#f59e0b', '#fde3ae'],
];

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function MemoryArt({
  seed,
  label,
  height = 148,
}: {
  seed: string;
  label?: string;
  height?: number;
}) {
  const { fonts } = useTheme();
  const h = hashSeed(seed);
  const rand = mulberry32(h);
  const [deep, soft] = PALETTES[h % PALETTES.length];
  const circles = Array.from({ length: 5 }, (_, i) => ({
    cx: 8 + rand() * 84,
    cy: 8 + rand() * 84,
    r: 10 + rand() * 26,
    o: 0.25 + rand() * 0.45,
    dark: i % 2 === 0,
  }));
  const sunX = 12 + rand() * 60;
  const sunY = 10 + rand() * 30;

  return (
    <View style={[styles.frame, { height }]} aria-hidden={true}>
      <Svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" style={styles.svg}>
        <Defs>
          <LinearGradient id={`art-g-${h}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor={soft} />
            <Stop offset="100%" stopColor={deep} />
          </LinearGradient>
        </Defs>
        <Rect width="100" height="100" fill={`url(#art-g-${h})`} />
        <Circle cx={sunX} cy={sunY} r="9" fill="#ffffff" opacity="0.85" />
        {circles.map((c, i) => (
          <Circle
            key={i}
            cx={c.cx}
            cy={c.cy}
            r={c.r}
            fill={c.dark ? deep : '#ffffff'}
            opacity={c.o}
          />
        ))}
        <Ellipse cx="50" cy="108" rx="70" ry="26" fill={deep} opacity="0.35" />
      </Svg>
      {label ? (
        <View style={styles.label}>
          <Text style={[styles.labelText, { fontFamily: fonts.displayBold }]} numberOfLines={1}>
            {label}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#eef0f4',
  },
  svg: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  label: {
    position: 'absolute',
    left: 10,
    bottom: 8,
    backgroundColor: 'rgba(10,10,15,0.45)',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
    maxWidth: '80%',
  },
  labelText: { color: '#fff', fontSize: 12 },
});
