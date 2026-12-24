/* Boot loading screen for ReConnect AI (native port of web SplashScreen).
   Ambient glow → rings slide in and interlock → pulse flash → wordmark
   reveal with glowing AI. Holds a minimum display time so fast boots read
   as a brand moment, stays on the finished logo if loading runs long, then
   fades out once `ready` flips (session restored). Reduced-motion users get
   the static final logo with a brief hold. */

import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Stop } from 'react-native-svg';
import { useTheme } from '../context/ThemeContext';

const SEQUENCE_MS = 2600;
const HOLD_MS = 3000;
const REDUCED_HOLD_MS = 500;
const EASE = Easing.bezier(0.22, 1, 0.36, 1);

export function LoadingScreen({ ready, onExited }: { ready: boolean; onExited: () => void }) {
  const { theme, fonts } = useTheme();
  const dark = theme === 'dark';
  const progress = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const breathe = useRef(new Animated.Value(0.5)).current;
  const [minElapsed, setMinElapsed] = useState(false);
  const [reduced, setReduced] = useState(false);
  const exited = useRef(false);

  useEffect(() => {
    let active = true;
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (!active) return;
        setReduced(v);
        if (v) {
          progress.setValue(1);
          breathe.setValue(0.45);
        } else {
          Animated.timing(progress, {
            toValue: 1,
            duration: SEQUENCE_MS,
            easing: EASE,
            useNativeDriver: true,
          }).start();
          loop = Animated.loop(
            Animated.sequence([
              Animated.timing(breathe, {
                toValue: 0.58,
                duration: 2250,
                easing: Easing.inOut(Easing.ease),
                useNativeDriver: true,
              }),
              Animated.timing(breathe, {
                toValue: 0.42,
                duration: 2250,
                easing: Easing.inOut(Easing.ease),
                useNativeDriver: true,
              }),
            ]),
          );
          loop.start();
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      loop?.stop();
    };
  }, [progress, breathe]);

  useEffect(() => {
    const t = setTimeout(() => setMinElapsed(true), reduced ? REDUCED_HOLD_MS : HOLD_MS);
    return () => clearTimeout(t);
  }, [reduced]);

  useEffect(() => {
    if (ready && minElapsed && !exited.current) {
      exited.current = true;
      Animated.timing(fade, {
        toValue: 0,
        duration: 450,
        easing: Easing.ease,
        useNativeDriver: true,
      }).start(() => onExited());
    }
  }, [ready, minElapsed, fade, onExited]);

  // Timeline mirrors the web keyframes: rings 0.5–1.3s, pulse 1.3–1.8s, word 1.8–2.6s.
  const at = (fromMs: number, toMs: number) =>
    ({
      inputRange: [fromMs / SEQUENCE_MS, toMs / SEQUENCE_MS],
      extrapolate: 'clamp' as const,
    }) as const;
  const ringIn = at(500, 1300);
  const ringAX = progress.interpolate({ ...ringIn, outputRange: [-76, 0] });
  const ringAO = progress.interpolate({ ...ringIn, outputRange: [0, 1] });
  const ringBX = progress.interpolate({ ...ringIn, outputRange: [76, 0] });
  const pulseO = progress.interpolate({
    inputRange: [1300 / SEQUENCE_MS, 1475 / SEQUENCE_MS, 1800 / SEQUENCE_MS],
    outputRange: [0, 0.9, 0],
    extrapolate: 'clamp',
  });
  const pulseS = progress.interpolate({
    inputRange: [1300 / SEQUENCE_MS, 1475 / SEQUENCE_MS, 1800 / SEQUENCE_MS],
    outputRange: [0.4, 1, 1.6],
    extrapolate: 'clamp',
  });
  const wordIn = at(1800, 2600);
  const wordY = progress.interpolate({ ...wordIn, outputRange: [14, 0] });
  const wordO = progress.interpolate({ ...wordIn, outputRange: [0, 1] });

  const aiColor = dark ? '#ff8a80' : '#e85a4f';

  return (
    <Animated.View
      style={[styles.root, { backgroundColor: dark ? '#070a14' : '#f4f2fc', opacity: fade }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading ReConnect AI"
    >
      <Animated.View
        style={[
          styles.glow,
          styles.glowLeft,
          {
            opacity: breathe,
            backgroundColor: dark ? 'rgba(124,93,250,0.30)' : 'rgba(98,85,232,0.16)',
          },
        ]}
      />
      <Animated.View
        style={[
          styles.glow,
          styles.glowRight,
          {
            opacity: breathe,
            backgroundColor: dark ? 'rgba(255,118,107,0.26)' : 'rgba(232,90,79,0.15)',
          },
        ]}
      />

      <View style={styles.ringsBox}>
        <Animated.View
          style={[styles.ringLayer, { opacity: ringAO, transform: [{ translateX: ringAX }] }]}
        >
          <Svg viewBox="0 0 240 140" style={styles.ringsSvg}>
            <Defs>
              <LinearGradient id="splash-grad-a" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#38bdf8" />
                <Stop offset="100%" stopColor="#6255e8" />
              </LinearGradient>
            </Defs>
            <Circle cx="88" cy="70" r="44" fill="none" stroke="url(#splash-grad-a)" strokeWidth="13" />
          </Svg>
        </Animated.View>
        <Animated.View
          style={[styles.ringLayer, { opacity: ringAO, transform: [{ translateX: ringBX }] }]}
        >
          <Svg viewBox="0 0 240 140" style={styles.ringsSvg}>
            <Defs>
              <LinearGradient id="splash-grad-b" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#ff766b" />
                <Stop offset="100%" stopColor="#f472b6" />
              </LinearGradient>
            </Defs>
            <Circle cx="152" cy="70" r="44" fill="none" stroke="url(#splash-grad-b)" strokeWidth="13" />
          </Svg>
        </Animated.View>
        {/* Weave: short arc of the left ring redrawn on top so crossings interlock. */}
        <Animated.View
          style={[styles.ringLayer, { opacity: ringAO, transform: [{ translateX: ringAX }] }]}
        >
          <Svg viewBox="0 0 240 140" style={styles.ringsSvg}>
            <Defs>
              <LinearGradient id="splash-grad-weave" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0%" stopColor="#38bdf8" />
                <Stop offset="100%" stopColor="#6255e8" />
              </LinearGradient>
            </Defs>
            <Circle
              cx="88"
              cy="70"
              r="44"
              fill="none"
              stroke="url(#splash-grad-weave)"
              strokeWidth="13"
              strokeLinecap="round"
              strokeDasharray="23 253.5"
              transform="rotate(302 88 70)"
            />
          </Svg>
        </Animated.View>
        <Animated.View
          style={[styles.ringLayer, { opacity: pulseO, transform: [{ scale: pulseS }] }]}
        >
          <Svg viewBox="0 0 240 140" style={styles.ringsSvg}>
            <Defs>
              <RadialGradient id="splash-pulse-grad">
                <Stop offset="0%" stopColor="#c482ff" stopOpacity="0.85" />
                <Stop offset="55%" stopColor="#ff82aa" stopOpacity="0.45" />
                <Stop offset="100%" stopColor="#ff82aa" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Circle cx="120" cy="70" r="34" fill="url(#splash-pulse-grad)" />
          </Svg>
        </Animated.View>
      </View>

      <Animated.Text
        style={[
          styles.word,
          {
            color: dark ? '#ffffff' : '#17171e',
            fontFamily: fonts.displayHeavy,
            opacity: wordO,
            transform: [{ translateY: wordY }],
          },
        ]}
      >
        ReConnect{' '}
        <Text
          style={{
            color: aiColor,
            fontFamily: fonts.displayHeavy,
            textShadowColor: dark ? 'rgba(255,118,107,0.55)' : 'rgba(232,90,79,0.35)',
            textShadowRadius: 12,
          }}
        >
          AI
        </Text>
      </Animated.Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20 },
  glow: { position: 'absolute', top: '50%', width: 360, height: 360, borderRadius: 180, marginTop: -180 },
  glowLeft: { left: -150 },
  glowRight: { right: -150 },
  ringsBox: { width: 280, height: 163 },
  ringLayer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  ringsSvg: { flex: 1 },
  word: { fontSize: 40, letterSpacing: -0.8 },
});
