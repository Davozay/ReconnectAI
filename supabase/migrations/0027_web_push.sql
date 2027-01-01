-- 0027: Web Push subscriptions (browser notifications).
-- Same tables/prefs as mobile push (0024): web subscriptions live in
-- user_push_tokens with platform='web' and token=<endpoint URL>. Each
-- browser holds two subscriptions (messages + activity) so the send-push
-- function can route no-payload pushes to the service worker that owns
-- the matching deep link.

alter table public.user_push_tokens
  drop constraint if exists user_push_tokens_platform_check;

alter table public.user_push_tokens
  add constraint user_push_tokens_platform_check
  check (platform in ('ios', 'android', 'web'));

alter table public.user_push_tokens
  add column if not exists category text not null default 'all';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'user_push_tokens_category_check'
  ) then
    alter table public.user_push_tokens
      add constraint user_push_tokens_category_check
      check (category in ('all', 'messages', 'activity'));
  end if;
end
$$;
