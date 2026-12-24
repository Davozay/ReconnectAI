/* Memories (native). Your private + shared memories with photos —
   same capabilities as web Memories. */

import { useCallback, useState } from 'react';
import { Redirect, useFocusEffect } from 'expo-router';
import { Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useAuth } from '../../src/context/useAuth';
import { useToast } from '../../src/context/ToastContext';
import {
  addMemoryPhoto,
  createMemory,
  deleteMemory,
  deleteMemoryPhoto,
  listMemoryPhotos,
  listMyMemoriesPage,
  updateMemory,
} from '../../src/lib/db';
import type { Memory } from '../../src/lib/db';
import { cursorOf } from '../../src/lib/paging';
import type { PageCursor } from '../../src/lib/paging';
import {
  deleteMemoryPhotoObject,
  getMemoryPhotoUrl,
  uploadMemoryPhoto,
} from '../../src/lib/storage';
import { pickImageFromLibrary } from '../../src/lib/photo';
import { ImagePlus, Pencil, Send, Share2, Trash2 } from 'lucide-react-native';
import {
  Btn,
  Card,
  Chip,
  EmptyState,
  ErrorText,
  Field,
  H2,
  LoadingView,
  Muted,
  P,
  PageHead,
  Row,
  Screen,
  SwitchRow,
  errMessage,
  formatDate,
} from '../../src/components/ui';
import { ConfirmDialog } from '../../src/components/ConfirmDialog';

export default function Memories() {
  const { user, loading } = useAuth();
  const { toast } = useToast();

  const [memories, setMemories] = useState<Memory[]>([]);
  const [cursor, setCursor] = useState<PageCursor | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [shared, setShared] = useState(false);
  const [posting, setPosting] = useState(false);

  const [editing, setEditing] = useState<Memory | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editShared, setEditShared] = useState(false);
  const [editBusy, setEditBusy] = useState(false);

  const [thumbs, setThumbs] = useState<Record<string, { id: string; url: string }[]>>({});
  const [viewer, setViewer] = useState<string | null>(null);
  const [confirmMemory, setConfirmMemory] = useState<Memory | null>(null);

  const loadThumbs = useCallback(async (rows: Memory[]) => {
    const entries = await Promise.all(
      rows.map(async (m) => {
        try {
          const photos = await listMemoryPhotos(m.id);
          const urls = await Promise.all(
            photos.map(async (p) => ({ id: p.id, url: await getMemoryPhotoUrl(p.storage_path) })),
          );
          return [m.id, urls] as [string, { id: string; url: string }[]];
        } catch {
          return [m.id, []] as [string, { id: string; url: string }[]];
        }
      }),
    );
    setThumbs((prev) => {
      const next = { ...prev };
      for (const [id, urls] of entries) next[id] = urls;
      return next;
    });
  }, []);

  const loadFirst = useCallback(async () => {
    setLoadingList(true);
    setError('');
    try {
      const page = await listMyMemoriesPage();
      setMemories(page.rows);
      setHasMore(page.hasMore);
      setCursor(page.rows.length > 0 ? cursorOf(page.rows[page.rows.length - 1]) : null);
      void loadThumbs(page.rows);
    } catch (err) {
      setError(errMessage(err, 'Could not load your memories.'));
    } finally {
      setLoadingList(false);
    }
  }, [loadThumbs]);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      void loadFirst();
    }, [user, loadFirst]),
  );

  if (!loading && !user) return <Redirect href="/(auth)/login" />;
  if (loading) {
    return (
      <Screen scroll={false}>
        <LoadingView />
      </Screen>
    );
  }

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await listMyMemoriesPage(12, cursor);
      setMemories((prev) => [...prev, ...page.rows.filter((r) => !prev.some((p) => p.id === r.id))]);
      setHasMore(page.hasMore);
      if (page.rows.length > 0) setCursor(cursorOf(page.rows[page.rows.length - 1]));
      void loadThumbs(page.rows);
    } catch (err) {
      toast(errMessage(err, 'Could not load more.'));
    } finally {
      setLoadingMore(false);
    }
  };

  const publish = async () => {
    if (!body.trim()) return;
    setPosting(true);
    try {
      const created = await createMemory({ title: title.trim(), body: body.trim(), shared });
      setMemories((prev) => [created, ...prev]);
      setTitle('');
      setBody('');
      toast(shared ? 'Shared to the community' : 'Saved privately');
    } catch (err) {
      toast(errMessage(err, 'Could not save that memory.'));
    } finally {
      setPosting(false);
    }
  };

  const openEdit = (m: Memory) => {
    setEditing(m);
    setEditTitle(m.title);
    setEditBody(m.body);
    setEditShared(m.shared);
  };

  const saveEdit = async () => {
    if (!editing || !editBody.trim()) return;
    setEditBusy(true);
    try {
      const updated = await updateMemory(editing.id, {
        title: editTitle.trim(),
        body: editBody.trim(),
        shared: editShared,
      });
      setMemories((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setEditing(null);
      toast('Memory updated');
    } catch (err) {
      toast(errMessage(err, 'Could not update that memory.'));
    } finally {
      setEditBusy(false);
    }
  };

  const remove = (m: Memory) => {
    setConfirmMemory(m);
  };

  const doRemove = async (m: Memory) => {
    try {
      await deleteMemory(m.id);
      setMemories((prev) => prev.filter((x) => x.id !== m.id));
      toast('Memory deleted');
    } catch (err) {
      toast(errMessage(err, 'Could not delete that memory.'));
    }
  };

  const attachPhoto = async (m: Memory) => {
    try {
      const picked = await pickImageFromLibrary();
      if (!picked) return;
      const uploaded = await uploadMemoryPhoto(picked);
      const row = await addMemoryPhoto({
        memory_id: m.id,
        storage_path: uploaded.path,
        content_type: picked.mimeType ?? 'image/jpeg',
        bytes: picked.fileSize ?? 0,
        width: uploaded.width,
        height: uploaded.height,
      });
      const url = await getMemoryPhotoUrl(row.storage_path);
      setThumbs((prev) => ({ ...prev, [m.id]: [...(prev[m.id] ?? []), { id: row.id, url }] }));
      toast('Photo attached');
    } catch (err) {
      toast(errMessage(err, 'Could not attach that photo.'));
    }
  };

  const removePhoto = async (memoryId: string, photoId: string) => {
    try {
      const deleted = await deleteMemoryPhoto(photoId);
      if (deleted) await deleteMemoryPhotoObject(deleted.storage_path).catch(() => {});
      setThumbs((prev) => ({
        ...prev,
        [memoryId]: (prev[memoryId] ?? []).filter((t) => t.id !== photoId),
      }));
    } catch (err) {
      toast(errMessage(err, 'Could not delete that photo.'));
    }
  };

  return (
    <Screen>
      <PageHead title="Memories" sub="Your private journal — share only what you choose." />
      <Card>
        <H2>New memory</H2>
        <Field label="Title (optional)" value={title} onChangeText={setTitle} placeholder="e.g. The treehouse summer" />
        <Field label="Your story" value={body} onChangeText={setBody} placeholder="Write it down before it fades…" multiline />
        <SwitchRow
          title="Share with the community"
          detail={shared ? 'Everyone can see this memory.' : 'Only you can see this memory.'}
          value={shared}
          onChange={setShared}
        />
        <Btn
          title="Save memory"
          onPress={publish}
          busy={posting}
          disabled={!body.trim()}
          block
          icon={Send}
        />
      </Card>

      <ErrorText message={error} />
      {loadingList ? (
        <LoadingView label="Loading memories…" />
      ) : memories.length === 0 ? (
        <EmptyState title="No memories yet" detail="Write your first one above." />
      ) : (
        memories.map((m) => (
          <Card key={m.id}>
            <Row>
              <H2>{m.title || 'Untitled'}</H2>
              <Chip label={m.shared ? 'Shared' : 'Private'} />
            </Row>
            <Muted>{formatDate(m.created_at)}</Muted>
            <P>{m.body}</P>
            {(thumbs[m.id] ?? []).length > 0 && (
              <View style={styles.thumbs}>
                {(thumbs[m.id] ?? []).map((t) => (
                  <Pressable key={t.id} onPress={() => setViewer(t.url)} onLongPress={() => removePhoto(m.id, t.id)}>
                    <Image source={{ uri: t.url }} style={styles.thumb} />
                  </Pressable>
                ))}
              </View>
            )}
            <Muted>Hold a photo to delete it.</Muted>
            <Row style={styles.actions}>
              <Btn title="Photo" onPress={() => attachPhoto(m)} variant="outline" size="sm" icon={ImagePlus} />
              <Btn title="Edit" onPress={() => openEdit(m)} variant="ghost" size="sm" icon={Pencil} />
              <Btn
                title={m.shared ? 'Unshare' : 'Share'}
                onPress={async () => {
                  try {
                    const updated = await updateMemory(m.id, { shared: !m.shared });
                    setMemories((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
                  } catch (err) {
                    toast(errMessage(err, 'Could not update sharing.'));
                  }
                }}
                variant="ghost"
                size="sm"
                icon={Share2}
              />
              <Btn title="Delete" onPress={() => remove(m)} variant="danger" size="sm" icon={Trash2} />
            </Row>
          </Card>
        ))
      )}
      {hasMore && !loadingList && (
        <Btn title="Load more" onPress={loadMore} busy={loadingMore} variant="ghost" />
      )}

      <Modal visible={editing !== null} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        <View style={styles.backdrop}>
          <Card>
            <H2>Edit memory</H2>
            <Field label="Title" value={editTitle} onChangeText={setEditTitle} />
            <Field label="Story" value={editBody} onChangeText={setEditBody} multiline />
            <SwitchRow
              title="Shared with the community"
              detail=""
              value={editShared}
              onChange={setEditShared}
            />
            <Btn title="Save changes" onPress={saveEdit} busy={editBusy} disabled={!editBody.trim()} />
            <Btn title="Cancel" onPress={() => setEditing(null)} variant="ghost" />
          </Card>
        </View>
      </Modal>

      <Modal visible={viewer !== null} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <View style={styles.backdrop}>
          {viewer && <Image source={{ uri: viewer }} style={styles.viewer} resizeMode="contain" />}
          <Btn title="Close" onPress={() => setViewer(null)} />
        </View>
      </Modal>
      <ConfirmDialog
        visible={confirmMemory !== null}
        title="Delete this memory?"
        message="Its photos go with it. This cannot be undone."
        confirmLabel="Delete"
        danger
        onConfirm={() => {
          const m = confirmMemory;
          setConfirmMemory(null);
          if (m) void doRemove(m);
        }}
        onCancel={() => setConfirmMemory(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actions: { flexWrap: 'wrap', rowGap: 8 },
  thumb: { width: 96, height: 96, borderRadius: 10 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 16,
    gap: 12,
  },
  viewer: { width: '100%', height: '70%', borderRadius: 12 },
});
