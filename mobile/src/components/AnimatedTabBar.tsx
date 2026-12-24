/* Floating glass tab bar: dark blur pill, sliding purple indicator,
   scale/opacity follower on each tab, bounce on press. Wired as the Tabs
   tabBar in app/(app)/_layout.tsx. Hidden while a chat thread is open so
   it never covers the composer. */

import { useEffect } from 'react';
import { Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BookHeart,
  Compass,
  Home,
  Menu,
  MessagesSquare,
  ScanSearch,
  UserRound,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import type { ComponentProps } from 'react';
import { Tabs } from 'expo-router';
import type { SharedValue } from 'react-native-reanimated';

/** Props expo-router passes to a custom tabBar (vendored nav types). */
type BottomTabBarProps = Parameters<
  Exclude<ComponentProps<typeof Tabs>['tabBar'], undefined>
>[0];
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../context/ThemeContext';

const { width } = Dimensions.get('window');
const BAR_MARGIN = 16;
const BAR_HEIGHT = 78;
const INDICATOR_HEIGHT = 58;

const ICONS: Record<string, LucideIcon> = {
  index: Home,
  discover: Compass,
  detective: ScanSearch,
  memories: BookHeart,
  messages: MessagesSquare,
  more: Menu,
  profile: UserRound,
};

export function AnimatedTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const { colors, fonts } = useTheme();
  const insets = useSafeAreaInsets();
  const translateX = useSharedValue(0);
  const bounce = useSharedValue(1);

  // Hub screens (href: null in _layout) arrive as tabBarItemStyle
  // { display: 'none' } — expo strips href and hides them that way.
  const routes = state.routes.filter((r) => {
    const o = descriptors[r.key].options as {
      hidden?: boolean;
      tabBarItemStyle?: { display?: string };
    };
    return o.hidden !== true && o.tabBarItemStyle?.display !== 'none';
  });
  const focused = state.routes[state.index];
  const activeSlot = routes.findIndex((r) => r.key === focused.key);
  const tabWidth = (width - BAR_MARGIN * 2) / Math.max(routes.length, 1);

  useEffect(() => {
    if (activeSlot !== -1) {
      translateX.value = withSpring(activeSlot * tabWidth, { damping: 20, stiffness: 300 });
    }
  }, [activeSlot, tabWidth, translateX]);

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }, { scale: bounce.value }],
  }));

  const threadOpen =
    focused.name === 'messages' &&
    typeof (focused.params as { conversation?: unknown } | undefined)?.conversation ===
      'string';

  if (threadOpen || routes.length === 0) return null;

  const press = (routeKey: string, isFocused: boolean) => {
    bounce.value = withSequence(
      withTiming(0.95, { duration: 100 }),
      withTiming(1.05, { duration: 100 }),
      withTiming(1, { duration: 100 }),
    );
    const event = emitter.emit({
      type: 'tabPress',
      target: routeKey,
      canPreventDefault: true,
    });
    if (!isFocused && !event.defaultPrevented) {
      navigateToTab(routeKey);
    }
  };

  return (
    <View style={[styles.wrapper, { bottom: insets.bottom + 12 }]}>
      <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={styles.container}>
        <Animated.View
          style={[
            styles.indicator,
            {
              width: tabWidth - 16,
              height: INDICATOR_HEIGHT,
              borderRadius: INDICATOR_HEIGHT / 2,
              backgroundColor: colors.primary,
              shadowColor: colors.primary,
            },
            indicatorStyle,
          ]}
        />
        {routes.map((route, slot) => {
          const options = descriptors[route.key].options;
          const isFocused = route.key === focused.key;
          const Icon = ICONS[route.name] ?? Menu;
          return (
            <TabButton
              key={route.key}
              icon={Icon}
              label={options.title ?? route.name}
              badge={options.tabBarBadge}
              isFocused={isFocused}
              slot={slot}
              tabWidth={tabWidth}
              translateX={translateX}
              labelFont={fonts.bodySemibold}
              onPress={() => press(route.key, isFocused)}
            />
          );
        })}
      </View>
    </View>
  );
}

function TabButton({
  icon: Icon,
  label,
  badge,
  isFocused,
  slot,
  tabWidth,
  translateX,
  labelFont,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  badge: number | string | undefined;
  isFocused: boolean;
  slot: number;
  tabWidth: number;
  translateX: SharedValue<number>;
  labelFont: string;
  onPress: () => void;
}) {
  const follower = useAnimatedStyle(() => {
    const distance = Math.abs(translateX.value - slot * tabWidth);
    return {
      transform: [
        { scale: interpolate(distance, [0, tabWidth], [1.1, 0.85], Extrapolation.CLAMP) },
      ],
      opacity: interpolate(distance, [0, tabWidth], [1, 0.6], Extrapolation.CLAMP),
    };
  });

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: isFocused }}
      accessibilityLabel={label}
      style={styles.tab}
    >
      <Animated.View style={[styles.tabInner, follower]}>
        <View>
          <Icon size={24} color="#FFFFFF" />
          {badge != null && badge !== 0 && badge !== '' && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {typeof badge === 'number' && badge > 99 ? '99+' : badge}
              </Text>
            </View>
          )}
        </View>
        <Text style={[styles.label, { fontFamily: labelFont }]} numberOfLines={1}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: BAR_MARGIN,
    right: BAR_MARGIN,
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 8,
  },
  container: {
    flexDirection: 'row',
    height: '100%',
    backgroundColor: 'rgba(20,20,32,0.45)',
    borderRadius: BAR_HEIGHT / 2,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
  },
  indicator: {
    position: 'absolute',
    left: 8,
    opacity: 0.9,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
    elevation: 4,
  },
  tab: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    height: '100%',
    zIndex: 1,
  },
  tabInner: {
    alignItems: 'center',
    gap: 2,
  },
  label: {
    fontSize: 10,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  badge: {
    position: 'absolute',
    top: -7,
    right: -12,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#FF3B30',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
