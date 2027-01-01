-- 0028: Accepted connections can read each other's profile photos.
-- 0004 only opened avatars to the owner and to everyone when the owner is
-- discoverable — but discovery defaults off, so two connected friends with
-- private profiles could never see each other's display pictures (in chat
-- headers, the inbox, or anywhere else). Discovery stays about being
-- *found* by strangers; this is about people you already accepted.
-- Blocks cut visibility in both directions (matching messaging rules).

drop policy if exists "profile_photos_connection_read" on storage.objects;
create policy "profile_photos_connection_read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'profile-photos'
    and exists (
      select 1 from public.reconnection_requests r
      where r.status = 'accepted'
        and (
          (r.from_id = auth.uid() and r.to_id::text = (storage.foldername(name))[1])
          or (r.to_id = auth.uid() and r.from_id::text = (storage.foldername(name))[1])
        )
    )
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = auth.uid() and b.blocked_id::text = (storage.foldername(name))[1])
        or (b.blocked_id = auth.uid() and b.blocker_id::text = (storage.foldername(name))[1])
    )
  );
