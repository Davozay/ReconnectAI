/* Deep links for tapped push notifications. Mounted once at the root;
   handles both taps while running and cold-start taps. */

import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { pushTarget } from '../lib/push';

export function PushLinking() {
  const router = useRouter();

  useEffect(() => {
    // expo-notifications has no web implementation — every emitter call throws.
    if (Platform.OS === 'web') return;
    const go = (data: Record<string, unknown> | undefined) => {
      const target = pushTarget(data);
      if (target) router.push(target as never);
    };
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      go(response.notification.request.content.data as Record<string, unknown>);
    });
    const last = Notifications.getLastNotificationResponse();
    if (last) {
      go(last.notification.request.content.data as Record<string, unknown>);
      Notifications.clearLastNotificationResponse();
    }
    return () => sub.remove();
  }, [router]);

  return null;
}
