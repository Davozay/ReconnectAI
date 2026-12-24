 -- 0026: Message replies. A message can quote one earlier message in the
    -- same conversation (mobile swipe/long-press reply). Deleting the parent
    -- nulls the link; RLS needs no change (same-row column).
    alter table public.messages
      add column if not exists reply_to_message_id uuid
        references public.messages (id) on delete set null;

    create index if not exists messages_reply_to_idx
      on public.messages (reply_to_message_id);

    create or replace function public.messages_reply_same_conversation()
    returns trigger language plpgsql as $$
    begin
      if NEW.reply_to_message_id is null then return NEW; end if;
      if not exists (
        select 1 from public.messages parent
        where parent.id = NEW.reply_to_message_id
          and parent.conversation_id = NEW.conversation_id
      ) then
        raise exception 'Reply must quote a message from the same conversation.';
      end if;
      return NEW;
    end; $$;

    drop trigger if exists messages_reply_same_conversation on public.messages;
    create trigger messages_reply_same_conversation
      before insert or update on public.messages
      for each row execute function public.messages_reply_same_conversation();