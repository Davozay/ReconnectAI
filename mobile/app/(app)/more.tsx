/* More hub (native). The destinations that don't fit the tab bar:
   Connections, Communities, Notifications, Profile, Settings, Moderation. */

import { useCallback, useState } from 'react';
import { Link, Redirect, useFocusEffect } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  Bell,
  LogOut,
  Settings as SettingsIcon,
  ShieldAlert,
  UserRound,
  Users,
  UsersRound,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useAuth } from '../../src/context/useAuth';
import { useTheme } from '../../src/context/ThemeContext';
import { useIsModerator } from '../../src/context/useIsModerator';
import { useUnreadNotifications } from '../../src/context/useUnreadNotifications';
import { listMyRequests } from '../../src/lib/db';
import { Avatar, Btn, Card, Chip, LoadingView, Muted, P, PageHead, Row, Screen } from '../../src/components/ui';
import { ConfirmDialog } from '../../src/components/ConfirmDialog';

export default function More() {
  const { user, loading, signOut } = useAuth();
  const { colors } = useTheme();
  const { moderator } = useIsModerator();
  const unread = useUnreadNotifications();
  const [incoming, setIncoming] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      listMyRequests()
        .then((r) => setIncoming(r.incoming.length))
        .catch(() => {});
    }, [user]),
  );

  if (!loading && !user) return <Redirect href="/(auth)/login" />;
  if (loading) {
    return (
      <Screen scroll={false}>
        <LoadingView />
      </Screen>
    );
  }

  const items: { href: '/(app)/connections' | '/(app)/communities' | '/(app)/notifications' | '/(app)/profile' | '/(app)/settings'; title: string; detail: string; badge: number; icon: LucideIcon }[] = [
    { href: '/(app)/connections', title: 'Connections', detail: 'Requests and your people', badge: incoming, icon: Users },
    { href: '/(app)/communities', title: 'Communities', detail: 'Schools, places, and eras', badge: 0, icon: UsersRound },
    { href: '/(app)/notifications', title: 'Notifications', detail: 'Likes, comments, requests', badge: unread, icon: Bell },
    { href: '/(app)/profile', title: 'Profile', detail: 'Your story and history', badge: 0, icon: UserRound },
    { href: '/(app)/settings', title: 'Settings', detail: 'Appearance, privacy, safety', badge: 0, icon: SettingsIcon },
  ];

  return (
    <Screen>
      <PageHead title="More" sub="Everything else, one tap away." />
      <Card>
        <Row>
          <Avatar name={user?.name ?? '?'} size={48} />
          <View style={styles.headText}>
            <P style={styles.name}>{user?.name}</P>
            <Muted>{user?.email}</Muted>
          </View>
        </Row>
      </Card>
      {items.map((item) => (
        <Link key={item.href} href={item.href} asChild>
          <Pressable>
            <Card>
              <Row>
                <View style={[styles.iconTile, { backgroundColor: colors.accentSoft }]}>
                  <item.icon size={20} color={colors.accent} />
                </View>
                <View style={styles.headText}>
                  <P style={styles.itemTitle}>{item.title}</P>
                  <Muted>{item.detail}</Muted>
                </View>
                {item.badge > 0 && <Chip label={`${item.badge}`} tone="coral" />}
              </Row>
            </Card>
          </Pressable>
        </Link>
      ))}
      {moderator && (
        <Link href="/(app)/moderation" asChild>
          <Pressable>
            <Card>
              <Row>
                <View style={[styles.iconTile, { backgroundColor: colors.coralSoft }]}>
                  <ShieldAlert size={20} color={colors.coralDeep} />
                </View>
                <View style={styles.headText}>
                  <P style={styles.itemTitle}>Moderation</P>
                  <Muted>Review community reports</Muted>
                </View>
              </Row>
            </Card>
          </Pressable>
        </Link>
      )}
      <Btn
        title="Sign out"
        icon={LogOut}
        onPress={() => setConfirmSignOut(true)}
        busy={signingOut}
        variant="outline"
        block
      />
      <ConfirmDialog
        visible={confirmSignOut}
        title="Log out?"
        message="You can sign back in anytime."
        confirmLabel="Log out"
        danger
        onConfirm={() => {
          setConfirmSignOut(false);
          setSigningOut(true);
          void signOut().finally(() => setSigningOut(false));
        }}
        onCancel={() => setConfirmSignOut(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontWeight: '700', fontSize: 16 },
  itemTitle: { fontWeight: '700', fontSize: 16 },
  headText: { flex: 1, gap: 2 },
  iconTile: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
