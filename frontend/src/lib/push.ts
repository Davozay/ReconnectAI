/* Push notifications for ReConnect AI (Web Push, strictly opt-in).
   Nothing is registered — and the browser permission is never requested —
   until the user flips the switch in Settings. The send-push Edge Function
   only delivers to users whose notification_prefs row opts them in.

   Two subscriptions per browser (messages + activity, one service worker
   each) so kind-specific notifications land on the right deep link without
   payload encryption: arrival on a subscription IS the signal. */

import { requireSupabase } from './supabase';
import { DbError } from './db';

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

export type EnableResult = 'registered' | 'denied' | 'unsupported' | 'unconfigured';

const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '').trim();

interface SubscriptionSlot {
  file: string;
  scope: string;
  category: 'messages' | 'activity';
}

const SLOTS: SubscriptionSlot[] = [
  { file: '/sw-msg.js', scope: '/push/messages/', category: 'messages' },
  { file: '/sw-act.js', scope: '/push/activity/', category: 'activity' },
];

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = window.atob(base64.replace(/-/g, '+').replace(/_/g, '/') + padding);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** False on browsers without Web Push (notably iOS Safari outside installed apps). */
export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window &&
    window.isSecureContext
  );
}

async function currentUserId(): Promise<string> {
  const { data, error } = await requireSupabase().auth.getUser();
  if (error || !data.user) throw new DbError('You must be signed in.');
  return data.user.id;
}

export async function getPushPrefs(): Promise<PushPrefs> {
  const uid = await currentUserId();
  const { data, error } = await requireSupabase()
    .from('notification_prefs')
    .select('push_enabled, push_messages, push_activity')
    .eq('user_id', uid)
    .maybeSingle();
  if (error) throw new DbError(error.message || 'Could not load notification settings.', error.code);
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

/** Requests the browser permission and registers both subscriptions. */
export async function enablePush(): Promise<EnableResult> {
  if (!pushSupported()) return 'unsupported';
  if (!VAPID_PUBLIC_KEY) return 'unconfigured';
  const uid = await currentUserId();

  let permission = Notification.permission;
  if (permission === 'default') permission = await Notification.requestPermission();
  if (permission !== 'granted') return 'denied';

  const key = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
  for (const slot of SLOTS) {
    const reg = await navigator.serviceWorker.register(slot.file, { scope: slot.scope });
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const { error } = await requireSupabase().from('user_push_tokens').upsert(
      {
        user_id: uid,
        token: sub.endpoint,
        platform: 'web',
        category: slot.category,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,token' },
    );
    if (error) throw new DbError(error.message || 'Could not register this browser.');
  }
  await savePrefs({ push_enabled: true });
  return 'registered';
}

/** Removes this browser's subscriptions and switches pushes off. */
export async function disablePush(): Promise<PushPrefs> {
  const uid = await currentUserId();
  if ('serviceWorker' in navigator) {
    for (const slot of SLOTS) {
      try {
        const reg = await navigator.serviceWorker.getRegistration(slot.scope);
        const sub = await reg?.pushManager.getSubscription();
        await sub?.unsubscribe();
      } catch {
        /* rows below are the source of truth */
      }
    }
  }
  const { error } = await requireSupabase()
    .from('user_push_tokens')
    .delete()
    .eq('user_id', uid)
    .eq('platform', 'web');
  if (error) throw new DbError(error.message || 'Could not update this browser.');
  return savePrefs({ push_enabled: false });
}

export function setPushCategories(patch: {
  push_messages?: boolean;
  push_activity?: boolean;
}): Promise<PushPrefs> {
  return savePrefs(patch);
}
