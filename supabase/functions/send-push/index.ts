// send-push Edge Function: turns new messages + activity into pushes.
// Mobile gets Expo pushes; browsers get no-payload Web Push (arrival on a
// subscription IS the signal — each browser holds a messages subscription
// and an activity subscription, and the matching service worker shows a
// kind-specific notification with the right deep link).
//
// Wiring (Supabase Dashboard → Database → Webhooks, or supabase webhooks):
//   1. messages INSERT → POST this function URL (Authorization: Bearer <anon key>)
//   2. notifications INSERT → POST this function URL
// Optional shared secret: set PUSH_WEBHOOK_SECRET on the function and send it
// as an `x-webhook-secret` header from each webhook; mismatches get a 401.
// Web Push needs three more secrets: PUSH_VAPID_PUBLIC_KEY (base64url,
// 65-byte uncompressed P-256 point), PUSH_VAPID_PRIVATE_KEY (base64url,
// 32-byte scalar), and PUSH_VAPID_SUBJECT (a mailto: or https: URL).
// Without them, Expo pushes still send and web subscriptions are skipped.
//
// Push is strictly opt-in: a recipient gets a push only when their
// notification_prefs row has push_enabled=true plus the matching category.
// `new_message` notification rows are skipped here because the messages
// webhook already covers them (no double alerts).

import { createClient } from 'jsr:@supabase/supabase-js@2';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

interface WebhookPayload {
  type: string;
  table: string;
  record: Record<string, unknown>;
}

interface PushPrefs {
  push_enabled: boolean;
  push_messages: boolean;
  push_activity: boolean;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

async function displayName(supabase: AppSupabase, userId: string): Promise<string> {
  const { data } = await supabase
    .from('profiles')
    .select('display_name')
    .eq('user_id', userId)
    .maybeSingle();
  const name = str((data as { display_name?: unknown } | null)?.display_name).trim();
  return name || 'Someone';
}

// deno-lint-ignore no-explicit-any
type AppSupabase = ReturnType<typeof createClient<any, any, any>>;

async function prefsFor(supabase: AppSupabase, userId: string): Promise<PushPrefs | null> {
  const { data } = await supabase
    .from('notification_prefs')
    .select('push_enabled, push_messages, push_activity')
    .eq('user_id', userId)
    .maybeSingle();
  return (data as PushPrefs | null) ?? null;
}

async function tokensFor(supabase: AppSupabase, userId: string): Promise<string[]> {
  const { data } = await supabase
    .from('user_push_tokens')
    .select('token')
    .eq('user_id', userId)
    .neq('platform', 'web');
  return ((data as { token: string }[] | null) ?? []).map((r) => r.token);
}

function b64urlEncode(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Normalizes a WebCrypto ECDSA signature to raw R || S (64 bytes).
    Deno and browsers return ASN.1 DER; some runtimes already return raw. */
function signatureToRaw(sig: Uint8Array): Uint8Array {
  if (sig[0] === 0x30) {
    try {
      return derToRaw(sig);
    } catch {
      /* not actually DER — fall through to the raw check */
    }
  }
  if (sig.length === 64) return sig;
  throw new Error('bad signature');
}

/** ASN.1 DER → raw R || S (64 bytes) for VAPID. */
function derToRaw(der: Uint8Array): Uint8Array {
  let o = 0;
  if (der[o++] !== 0x30) throw new Error('bad signature');
  let len = der[o++];
  if (len & 0x80) {
    const n = len & 0x7f;
    len = 0;
    for (let i = 0; i < n; i++) len = (len << 8) | der[o++];
  }
  void len;
  if (der[o++] !== 0x02) throw new Error('bad signature');
  const rlen = der[o++];
  const r = der.slice(o, o + rlen);
  o += rlen;
  if (der[o++] !== 0x02) throw new Error('bad signature');
  const slen = der[o++];
  const s = der.slice(o, o + slen);
  const norm = (v: Uint8Array): Uint8Array => {
    let start = 0;
    while (start < v.length - 1 && v[start] === 0) start++;
    const out = new Uint8Array(32);
    out.set(v.slice(start), 32 - (v.length - start));
    return out;
  };
  const raw = new Uint8Array(64);
  raw.set(norm(r), 0);
  raw.set(norm(s), 32);
  return raw;
}

/** VAPID Authorization header for one endpoint, or null when unconfigured. */
async function vapidAuth(endpoint: string): Promise<string | null> {
  const pub = (Deno.env.get('PUSH_VAPID_PUBLIC_KEY') ?? '').trim();
  const priv = (Deno.env.get('PUSH_VAPID_PRIVATE_KEY') ?? '').trim();
  const subject = (Deno.env.get('PUSH_VAPID_SUBJECT') ?? '').trim();
  if (!pub || !priv || !subject) return null;
  let audience: string;
  try {
    audience = new URL(endpoint).origin;
  } catch {
    return null;
  }
  let pubBytes: Uint8Array;
  try {
    pubBytes = b64urlDecode(pub);
  } catch {
    return null;
  }
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) return null;
  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey(
      'jwk',
      {
        kty: 'EC',
        crv: 'P-256',
        x: b64urlEncode(pubBytes.slice(1, 33)),
        y: b64urlEncode(pubBytes.slice(33, 65)),
        d: priv,
      },
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign'],
    );
  } catch {
    return null;
  }
  const header = b64urlEncode(
    new TextEncoder().encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })),
  );
  const claims = b64urlEncode(
    new TextEncoder().encode(
      JSON.stringify({
        aud: audience,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: subject,
      }),
    ),
  );
  const signingInput = `${header}.${claims}`;
  let sigDer: Uint8Array;
  try {
    sigDer = new Uint8Array(
      await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        key,
        new TextEncoder().encode(signingInput),
      ),
    );
  } catch {
    return null;
  }
  return `vapid t=${signingInput}.${b64urlEncode(signatureToRaw(sigDer))}, k=${pub}`;
}

/** No-payload ping to a recipient's web subscriptions of one category. */
async function sendWebPush(
  supabase: AppSupabase,
  userId: string,
  category: 'messages' | 'activity',
): Promise<void> {
  const { data } = await supabase
    .from('user_push_tokens')
    .select('token, category')
    .eq('user_id', userId)
    .eq('platform', 'web');
  const endpoints = ((data as { token: string; category: string }[] | null) ?? [])
    .filter((r) => r.category === 'all' || r.category === category)
    .map((r) => r.token);
  if (endpoints.length === 0) return;
  for (const endpoint of endpoints) {
    const auth = await vapidAuth(endpoint).catch(() => null);
    if (!auth) {
      console.log('web push skipped: VAPID not configured');
      return;
    }
    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          TTL: '86400',
          Urgency: category === 'messages' ? 'high' : 'normal',
          Authorization: auth,
        },
      });
    } catch (err) {
      console.log('web push transport failed', err instanceof Error ? err.message : err);
      continue;
    }
    if (res.status === 404 || res.status === 410) {
      await supabase.from('user_push_tokens').delete().eq('user_id', userId).eq('token', endpoint);
    } else if (!res.ok) {
      console.log('web push failed', res.status);
    }
  }
}

interface ExpoTicket {
  status: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
}

async function sendExpoPush(
  supabase: AppSupabase,
  userId: string,
  title: string,
  body: string,
  data: Record<string, string>,
): Promise<void> {
  const tokens = await tokensFor(supabase, userId);
  if (tokens.length === 0) return;
  const res = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(
      tokens.map((to) => ({ to, sound: 'default', title, body, data })),
    ),
  });
  if (!res.ok) {
    console.log('expo push transport failed', res.status);
    return;
  }
  const payload = (await res.json()) as { data?: ExpoTicket[] };
  const tickets = payload.data ?? [];
  // Prune dead tokens so failures don't repeat forever.
  const dead = tokens.filter((_, i) => {
    const t = tickets[i];
    return (
      t?.status === 'error' &&
      (t.details?.error === 'DeviceNotRegistered' || t.message?.includes('not a valid'))
    );
  });
  for (const token of dead) {
    await supabase.from('user_push_tokens').delete().eq('user_id', userId).eq('token', token);
  }
}

async function handleMessage(supabase: AppSupabase, record: Record<string, unknown>) {
  const conversationId = str(record['conversation_id']);
  const senderId = str(record['sender_id']);
  const content = str(record['content']).trim();
  const messageType = str(record['message_type']) || 'text';
  if (!conversationId || !senderId) return;

  const { data: parts } = await supabase
    .from('conversation_participants')
    .select('user_id')
    .eq('conversation_id', conversationId);
  const recipients = ((parts as { user_id: string }[] | null) ?? [])
    .map((p) => p.user_id)
    .filter((id) => id && id !== senderId);
  if (recipients.length === 0) return;

  const [sender, convo] = await Promise.all([
    displayName(supabase, senderId),
    supabase.from('conversations').select('kind,title').eq('id', conversationId).maybeSingle(),
  ]);
  const row = (convo.data as { kind?: string; title?: string } | null) ?? {};
  const body =
    messageType === 'image'
      ? '📷 sent a photo'
      : messageType === 'audio'
        ? '🎤 sent a voice note'
        : content.length > 140
          ? `${content.slice(0, 140)}…`
          : content || 'sent you a message';
  const title = row.kind === 'group' ? `${sender} in ${row.title || 'a group'}` : sender;

  for (const recipient of recipients) {
    const prefs = await prefsFor(supabase, recipient);
    if (!prefs?.push_enabled || !prefs.push_messages) continue;
    await sendExpoPush(supabase, recipient, title, body, {
      kind: 'message',
      conversationId,
    });
    await sendWebPush(supabase, recipient, 'messages');
  }
}

const ACTIVITY_TEXT: Record<string, (actor: string) => { title: string; body: string }> = {
  reconnection_request: (a) => ({ title: a, body: `${a} sent you a reconnection request.` }),
  reconnection_accepted: (a) => ({ title: a, body: `${a} accepted your reconnection request.` }),
  message_reaction: (a) => ({ title: a, body: `${a} reacted to your message.` }),
  memory_like: (a) => ({ title: a, body: `${a} liked your memory.` }),
  memory_comment: (a) => ({ title: a, body: `${a} commented on your memory.` }),
  story_like: (a) => ({ title: a, body: `${a} liked your story.` }),
};

const ACTIVITY_TARGET: Record<string, string> = {
  reconnection_request: 'connections',
  reconnection_accepted: 'connections',
  message_reaction: 'messages',
  memory_like: 'memories',
  memory_comment: 'memories',
  story_like: 'home',
};

async function handleNotification(supabase: AppSupabase, record: Record<string, unknown>) {
  const type = str(record['notification_type']);
  // new_message rows are covered by the messages webhook — skip to avoid doubles.
  if (!type || type === 'new_message' || !(type in ACTIVITY_TEXT)) return;
  const recipient = str(record['recipient_id']);
  const actorId = str(record['actor_id']);
  if (!recipient || !actorId) return;
  const prefs = await prefsFor(supabase, recipient);
  if (!prefs?.push_enabled || !prefs.push_activity) return;
  const actor = await displayName(supabase, actorId);
  const { title, body } = ACTIVITY_TEXT[type](actor);
  await sendExpoPush(supabase, recipient, title, body, {
    kind: 'activity',
    target: ACTIVITY_TARGET[type],
    relatedId: str(record['related_entity_id']),
  });
  await sendWebPush(supabase, recipient, 'activity');
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }
  const requiredSecret = (Deno.env.get('PUSH_WEBHOOK_SECRET') ?? '').trim();
  if (requiredSecret && req.headers.get('x-webhook-secret') !== requiredSecret) {
    return new Response('Unauthorized', { status: 401 });
  }
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !serviceKey) {
    return new Response('Server misconfigured', { status: 500 });
  }
  let payload: WebhookPayload;
  try {
    payload = (await req.json()) as WebhookPayload;
  } catch {
    return new Response('Bad request', { status: 400 });
  }
  if (payload.type !== 'INSERT' || !payload.record) {
    return new Response('Ignored', { status: 200 });
  }
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });
  try {
    if (payload.table === 'messages') {
      await handleMessage(supabase, payload.record);
    } else if (payload.table === 'notifications') {
      await handleNotification(supabase, payload.record);
    }
  } catch (err) {
    console.log('send-push failed', err instanceof Error ? err.message : err);
    return new Response('Failed', { status: 500 });
  }
  return new Response('OK', { status: 200 });
});
