-- 0025: Per-user conversation archive + direct-chat delete.
--
-- Archive hides a conversation until a newer message arrives: clients hide
-- rows where archived_at >= conversations.last_message_at (kept fresh by
-- the 0007 touch trigger), so no unarchive UI is needed — any new message
-- brings the chat back. Messaging someone via get_or_create_conversation
-- also clears the caller's archived_at.
--
-- DM delete removes only the caller's participant row; the peer keeps full
-- history. If the caller messages the peer again, get_or_create_conversation
-- re-adds them to the same conversation instead of duplicating it.
-- Groups keep using leave_group (system message + empty-group cleanup).

alter table public.conversation_participants
  add column if not exists archived_at timestamptz null;

create index if not exists conversation_participants_archived_idx
  on public.conversation_participants (user_id, archived_at);

-- ------------------------------------------------------- archive / unarchive
create or replace function public.archive_conversation(conv_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.conversation_participants p
    where p.conversation_id = conv_id and p.user_id = auth.uid()
  ) then
    raise exception 'Conversation unavailable.';
  end if;
  update public.conversation_participants
  set archived_at = now()
  where conversation_id = conv_id and user_id = auth.uid();
end;
$$;

revoke all on function public.archive_conversation(uuid) from public, anon;
grant execute on function public.archive_conversation(uuid) to authenticated;

create or replace function public.unarchive_conversation(conv_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.conversation_participants
  set archived_at = null
  where conversation_id = conv_id and user_id = auth.uid();
end;
$$;

revoke all on function public.unarchive_conversation(uuid) from public, anon;
grant execute on function public.unarchive_conversation(uuid) to authenticated;

-- ------------------------------------------------------------- DM delete
create or replace function public.delete_direct_conversation(conv_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  conv_kind text;
begin
  perform pg_advisory_xact_lock(hashtext(conv_id::text));
  select c.kind into conv_kind from public.conversations c where c.id = conv_id;
  if conv_kind is null then
    raise exception 'Conversation unavailable.';
  end if;
  if conv_kind = 'group' then
    raise exception 'Use leave_group for groups.';
  end if;
  if not exists (
    select 1 from public.conversation_participants p
    where p.conversation_id = conv_id and p.user_id = auth.uid()
  ) then
    raise exception 'Conversation unavailable.';
  end if;
  delete from public.conversation_participants p
  where p.conversation_id = conv_id and p.user_id = auth.uid();
  delete from public.message_reads r
  where r.conversation_id = conv_id and r.user_id = auth.uid();
end;
$$;

revoke all on function public.delete_direct_conversation(uuid) from public, anon;
grant execute on function public.delete_direct_conversation(uuid) to authenticated;

-- ------------------------------------------- conversation creation (RPC only)
-- Same contract as 0007, plus: messaging someone clears the caller's
-- archived_at, and a caller who deleted a 1:1 chat rejoins the same
-- conversation instead of creating a duplicate.
create or replace function public.get_or_create_conversation(peer_id uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  conv_id uuid;
  lo text;
  hi text;
begin
  if peer_id is null or peer_id = auth.uid() then
    raise exception 'Conversation unavailable.';
  end if;
  -- Serialize per pair so two simultaneous calls cannot create duplicates.
  lo := least(auth.uid()::text, peer_id::text);
  hi := greatest(auth.uid()::text, peer_id::text);
  perform pg_advisory_xact_lock(hashtext(lo), hashtext(hi));

  -- Conversations must originate from an accepted reconnection request.
  if not exists (
    select 1 from public.reconnection_requests r
    where r.status = 'accepted'
      and ((r.from_id = auth.uid() and r.to_id = peer_id)
        or (r.from_id = peer_id and r.to_id = auth.uid()))
  ) then
    raise exception 'Conversation unavailable.';
  end if;

  -- Blocks cut contact in both directions (generic message: no existence leak).
  if exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = auth.uid() and b.blocked_id = peer_id)
       or (b.blocker_id = peer_id and b.blocked_id = auth.uid())
  ) then
    raise exception 'Conversation unavailable.';
  end if;

  -- Return the existing 1:1 conversation instead of duplicating it.
  select c.id into conv_id
  from public.conversations c
  where exists (
      select 1 from public.conversation_participants p
      where p.conversation_id = c.id and p.user_id = auth.uid()
    )
    and exists (
      select 1 from public.conversation_participants p
      where p.conversation_id = c.id and p.user_id = peer_id
    )
    and not exists (
      select 1 from public.conversation_participants p
      where p.conversation_id = c.id and p.user_id not in (auth.uid(), peer_id)
    )
  limit 1;
  if conv_id is not null then
    update public.conversation_participants
    set archived_at = null
    where conversation_id = conv_id and user_id = auth.uid() and archived_at is not null;
    return conv_id;
  end if;

  -- Caller deleted the 1:1 chat earlier: rejoin it (with its history)
  -- instead of duplicating. Groups are never matched here.
  select c.id into conv_id
  from public.conversations c
  where c.kind = 'direct'
    and exists (
      select 1 from public.conversation_participants p
      where p.conversation_id = c.id and p.user_id = peer_id
    )
    and not exists (
      select 1 from public.conversation_participants p
      where p.conversation_id = c.id and p.user_id not in (auth.uid(), peer_id)
    )
  order by c.created_at desc
  limit 1;
  if conv_id is not null then
    insert into public.conversation_participants (conversation_id, user_id)
    values (conv_id, auth.uid())
    on conflict do nothing;
    return conv_id;
  end if;

  insert into public.conversations default values returning id into conv_id;
  insert into public.conversation_participants (conversation_id, user_id)
  values (conv_id, auth.uid()), (conv_id, peer_id);
  return conv_id;
end;
$$;

revoke all on function public.get_or_create_conversation(uuid) from public, anon;
grant execute on function public.get_or_create_conversation(uuid) to authenticated;
