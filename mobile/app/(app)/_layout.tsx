import { Tabs } from 'expo-router';
import { useTheme } from '../../src/context/ThemeContext';
import { useUnreadMessages } from '../../src/context/useUnreadMessages';
import { useUnreadNotifications } from '../../src/context/useUnreadNotifications';
import { AnimatedTabBar } from '../../src/components/AnimatedTabBar';

/* Same destinations as web MAIN_NAV (frontend/src/layouts/nav-items.ts).
   Icons live in AnimatedTabBar; badges flow through tabBarBadge. */

export default function AppTabs() {
  const { colors } = useTheme();
  const unreadMessages = useUnreadMessages();
  const unreadNotifications = useUnreadNotifications();

  return (
    <Tabs
      tabBar={(props) => <AnimatedTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="discover" options={{ title: 'Discover' }} />
      <Tabs.Screen name="detective" options={{ title: 'Detective' }} />
      <Tabs.Screen name="memories" options={{ title: 'Memories' }} />
      <Tabs.Screen
        name="messages"
        options={{
          title: 'Messages',
          tabBarBadge: unreadMessages > 0 ? unreadMessages : undefined,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarBadge: unreadNotifications > 0 ? unreadNotifications : undefined,
        }}
      />
      {/* Hub destinations (no tab bar entry) */}
      <Tabs.Screen name="connections" options={{ href: null }} />
      <Tabs.Screen name="communities" options={{ href: null }} />
      <Tabs.Screen name="communities/[id]" options={{ href: null }} />
      <Tabs.Screen name="notifications" options={{ href: null }} />
      <Tabs.Screen name="more" options={{ href: null }} />
      <Tabs.Screen name="settings" options={{ href: null }} />
      <Tabs.Screen name="moderation" options={{ href: null }} />
    </Tabs>
  );
}
