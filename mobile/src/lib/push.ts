/* Push notifications for ReConnect AI (Expo Push, strictly opt-in).
   Nothing is registered — and the OS permission is never requested — until
   the user flips the switch in Settings. The send-push Edge Function only
   delivers to users whose notification_prefs row opts them in.

   NOTE: remote push does not work in Expo Go. Receiving pushes needs a
   development or production build plus an EAS project id (see mobile/README). */

import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { requireSupabase } from './supabase';
import { DbError } from './db';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export interface PushPrefs {
  push_enabled: boolean;
  push_messages: boolean;
  push_activity: boolean;
}

export const DEFAULT_PREFS: PushPrefs = {
  push_enabled: false,
  push_messages: true,
  push_activity: true,
};

export type EnableResult = 'registered' | 'denied' | 'nodevice' | 'noproject' | 'expogo' | 'web';

async function currentUserId(): Promise<string> {
  const { data, error } = await requireSupabase().auth.getUser();
  if (error || !data.user) throw new DbError('You must be signed in.');
  return data.user.id;
}

/** EAS project id from app.json (`extra.eas.projectId`, set by `eas init`). */
export function getProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  const fromExtra = extra?.eas?.projectId;
  if (fromExtra) return fromExtra;
  const easConfig = (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig;
  return easConfig?.projectId ?? null;
}

export async function getPushPrefs(): Promise<PushPrefs> {
  const uid = await currentUserId();
  const { data, error } = await requireSupabase()
    .from('notification_prefs')
    .select('push_enabled, push_messages, push_activity')
    .eq('user_id', uid)
    .maybeSingle();
  if (error) throw new DbError(error.message || 'Could not load notification settings.');
  return { ...DEFAULT_PREFS, ...((data as Partial<PushPrefs> | null) ?? {}) };
}

async function savePrefs(patch: Partial<PushPrefs>): Promise<PushPrefs> {
  const uid = await currentUserId();
  const current = await getPushPrefs().catch(() => DEFAULT_PREFS);
  const next = { ...current, ...patch };
  const { error } = await requireSupabase().from('notification_prefs').upsert(
    { user_id: uid, ...next, updated_at: new Date().toISOString() },
    { onConflict: 'user_id' },
  );
  if (error) throw new DbError(error.message || 'Could not save notification settings.');
  return next;
}

/** Requests the OS permission and registers this device for pushes. */
export async function enablePush(): Promise<EnableResult> {
  if (Platform.OS === 'web') return 'web';
  if (!Device.isDevice) return 'nodevice';
  if (Constants.appOwnership === 'expo') return 'expogo';
  const projectId = getProjectId();
  if (!projectId) return 'noproject';
  const uid = await currentUserId();

  let status = (await Notifications.getPermissionsAsync()).status;
  if (status !== 'granted') {
    status = (await Notifications.requestPermissionsAsync()).status;
  }
  if (status !== 'granted') return 'denied';

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('messages', {
      name: 'Messages & activity',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  const { error } = await requireSupabase().from('user_push_tokens').upsert(
    {
      user_id: uid,
      token,
      platform: Platform.OS === 'android' ? 'android' : 'ios',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,token' },
  );
  if (error) throw new DbError(error.message || 'Could not register this device.');
  await savePrefs({ push_enabled: true });
  return 'registered';
}

/** Removes this device's tokens and switches pushes off. Web (browser)
    subscriptions are left alone — disabling here must not sign out the
    user's browsers (and web disablePush likewise only removes web rows). */
export async function disablePush(): Promise<PushPrefs> {
  const uid = await currentUserId();
  const { error } = await requireSupabase()
    .from('user_push_tokens')
    .delete()
    .eq('user_id', uid)
    .neq('platform', 'web');
  if (error) throw new DbError(error.message || 'Could not update this device.');
  return savePrefs({ push_enabled: false });
}

export function setPushCategories(patch: {
  push_messages?: boolean;
  push_activity?: boolean;
}): Promise<PushPrefs> {
  return savePrefs(patch);
}

/** Where a tapped push should land. Returns null when it should be ignored. */
export function pushTarget(data: Record<string, unknown> | undefined): {
  pathname: '/(app)/messages' | '/(app)/connections' | '/(app)/memories' | '/(app)/notifications' | '/(app)';
  params?: Record<string, string>;
} | null {
  if (!data || typeof data !== 'object') return { pathname: '/(app)/notifications' };
  if (data.kind === 'message' && typeof data.conversationId === 'string') {
    return { pathname: '/(app)/messages', params: { conversation: data.conversationId } };
  }
  if (data.kind === 'activity') {
    switch (data.target) {
      case 'connections':
        return { pathname: '/(app)/connections' };
      case 'messages':
        return { pathname: '/(app)/messages' };
      case 'memories':
        return { pathname: '/(app)/memories' };
      case 'home':
        return { pathname: '/(app)' };
      default:
        return { pathname: '/(app)/notifications' };
    }
  }
  return { pathname: '/(app)/notifications' };
}
