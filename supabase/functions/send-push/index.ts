// send-push Edge Function: turns new messages + activity into Expo pushes.
//
// Wiring (Supabase Dashboard → Database → Webhooks, or supabase webhooks):
//   1. messages INSERT → POST this function URL (Authorization: Bearer <anon key>)
//   2. notifications INSERT → POST this function URL
// Optional shared secret: set PUSH_WEBHOOK_SECRET on the function and send it
// as an `x-webhook-secret` header from each webhook; mismatches get a 401.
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
    .eq('user_id', userId);
  return ((data as { token: string }[] | null) ?? []).map((r) => r.token);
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
