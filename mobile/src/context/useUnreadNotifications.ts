import { useEffect, useState } from 'react';
import { useAuth } from './useAuth';
import {
  subscribeNotifications,
  subscribeToReadEvents,
  unreadNotificationCount,
} from '../lib/notifications';

/** Live unread-notification count for badges and the bell dot. */
export function useUnreadNotifications(): number {
  const { user } = useAuth();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const refresh = () => {
      unreadNotificationCount()
        .then((c) => {
          if (active) setUnread(c);
        })
        .catch(() => {});
    };
    refresh();
    const offInsert = subscribeNotifications(() => refresh());
    const offRead = subscribeToReadEvents(() => refresh());
    return () => {
      active = false;
      offInsert();
      offRead();
    };
  }, [user]);

  return unread;
}
