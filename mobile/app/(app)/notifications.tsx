/* Notifications (native). Live inbox with deep links —
   same capabilities as web Notifications. */

import { useCallback, useState } from 'react';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { Pressable } from 'react-native';
import { useAuth } from '../../src/context/useAuth';
import { useToast } from '../../src/context/ToastContext';
import {
  listNotificationsPage,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeNotifications,
} from '../../src/lib/notifications';
import type { Notification } from '../../src/lib/notifications';
import { getProfilesByIds } from '../../src/lib/db';
import { cursorOf } from '../../src/lib/paging';
import type { PageCursor } from '../../src/lib/paging';
import { BellRing, CheckCheck } from 'lucide-react-native';
import {
  Avatar,
  Btn,
  Card,
  EmptyState,
  ErrorText,
  LoadingView,
  Muted,
  P,
  PageHead,
  Row,
  Screen,
  SwitchRow,
  errMessage,
  timeAgo,
} from '../../src/components/ui';

function textFor(n: Notification, actorName: string): string {
  switch (n.notification_type) {
    case 'reconnection_request':
      return `${actorName} sent you a reconnection request.`;
    case 'reconnection_accepted':
      return `${actorName} accepted your reconnection request.`;
    case 'new_message':
      return `${actorName} sent you a message.`;
    case 'message_reaction':
      return `${actorName} reacted to your message.`;
    case 'memory_like':
      return `${actorName} liked your memory.`;
    case 'memory_comment':
      return `${actorName} commented on your memory.`;
    case 'story_like':
      return `${actorName} liked your story.`;
    default:
      return `${actorName} interacted with you.`;
  }
}

export default function Notifications() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { toast } = useToast();

  const [items, setItems] = useState<Notification[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [cursor, setCursor] = useState<PageCursor | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);

  const loadNames = useCallback(async (rows: Notification[]) => {
    const ids = [...new Set(rows.map((n) => n.actor_id))];
    if (ids.length === 0) return;
    try {
      const profiles = await getProfilesByIds(ids);
      setNames((prev) => {
        const next = { ...prev };
        for (const p of profiles) next[p.user_id] = p.display_name;
        return next;
      });
    } catch {
      /* names stay blank */
    }
  }, []);

  const loadFirst = useCallback(async () => {
    setLoadingList(true);
    setError('');
    try {
      const page = await listNotificationsPage({ unreadOnly });
      setItems(page.rows);
      setHasMore(page.hasMore);
      setCursor(page.rows.length > 0 ? cursorOf(page.rows[page.rows.length - 1]) : null);
      void loadNames(page.rows);
    } catch (err) {
      setError(errMessage(err, 'Could not load notifications.'));
    } finally {
      setLoadingList(false);
    }
  }, [unreadOnly, loadNames]);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      void loadFirst();
      const off = subscribeNotifications(() => void loadFirst());
      return off;
    }, [user, loadFirst]),
  );

  if (!loading && !user) return <Redirect href="/(auth)/login" />;
  if (loading) {
    return (
      <Screen scroll={false}>
        <LoadingView />
      </Screen>
    );
  }

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await listNotificationsPage({ cursor, unreadOnly });
      setItems((prev) => [...prev, ...page.rows.filter((r) => !prev.some((p) => p.id === r.id))]);
      setHasMore(page.hasMore);
      if (page.rows.length > 0) setCursor(cursorOf(page.rows[page.rows.length - 1]));
      void loadNames(page.rows);
    } catch (err) {
      toast(errMessage(err, 'Could not load more.'));
    } finally {
      setLoadingMore(false);
    }
  };

  const open = async (n: Notification) => {
    try {
      if (!n.is_read) {
        await markNotificationRead(n.id);
        setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      }
    } catch {
      /* navigation still works */
    }
    switch (n.notification_type) {
      case 'reconnection_request':
      case 'reconnection_accepted':
        router.push('/(app)/connections');
        break;
      case 'new_message':
      case 'message_reaction':
        router.push('/(app)/messages');
        break;
      case 'memory_like':
      case 'memory_comment':
        router.push('/(app)/memories');
        break;
      case 'story_like':
        router.push('/(app)');
        break;
    }
  };

  const markAll = async () => {
    try {
      await markAllNotificationsRead();
      setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
      toast('All caught up');
    } catch (err) {
      toast(errMessage(err, 'Could not update notifications.'));
    }
  };

  return (
    <Screen>
      <PageHead title="Notifications" sub="Every hello, like, and request in one place." />
      <SwitchRow
        title="Unread only"
        detail=""
        value={unreadOnly}
        onChange={setUnreadOnly}
      />
      <Btn title="Mark all as read" onPress={markAll} variant="outline" size="sm" icon={CheckCheck} />
      <ErrorText message={error} />
      {loadingList ? (
        <LoadingView label="Loading notifications…" />
      ) : items.length === 0 ? (
        <EmptyState
          title={unreadOnly ? 'No unread notifications' : 'No notifications yet'}
          detail="Likes, comments, requests, and messages will land here."
          icon={BellRing}
        />
      ) : (
        items.map((n) => (
          <Pressable key={n.id} onPress={() => open(n)}>
            <Card style={!n.is_read ? { borderWidth: 2 } : undefined}>
              <Row>
                <Avatar name={names[n.actor_id] ?? '?'} />
                <P style={{ flex: 1 }}>{textFor(n, names[n.actor_id] ?? 'Someone')}</P>
              </Row>
              <Muted>{timeAgo(n.created_at)}</Muted>
            </Card>
          </Pressable>
        ))
      )}
      {hasMore && !loadingList && (
        <Btn title="Load more" onPress={loadMore} busy={loadingMore} variant="ghost" />
      )}
    </Screen>
  );
}
