-- Push notification tokens + preferences (migration 0024).
-- Tokens identify devices; prefs gate everything (push is strictly opt-in:
-- nothing is sent unless push_enabled is true). The send-push Edge Function
-- reads both with the service role; clients only touch their own rows.

create table if not exists public.user_push_tokens (
  user_id uuid not null references auth.users (id) on delete cascade,
  token text not null check (char_length(token) between 1 and 512),
  platform text not null default 'ios' check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, token)
);

create table if not exists public.notification_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  push_enabled boolean not null default false,
  push_messages boolean not null default true,
  push_activity boolean not null default true,
  updated_at timestamptz not null default now()
);

create index if not exists user_push_tokens_user_idx
  on public.user_push_tokens (user_id);

alter table public.user_push_tokens enable row level security;
alter table public.notification_prefs enable row level security;

drop policy if exists user_push_tokens_owner_all on public.user_push_tokens;
create policy user_push_tokens_owner_all on public.user_push_tokens
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists notification_prefs_owner_all on public.notification_prefs;
create policy notification_prefs_owner_all on public.notification_prefs
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
