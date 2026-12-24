/* Home feed (native). Community memories with composer, stories,
   trending tags, and suggested people — same capabilities as web Feed. */

import { useCallback, useEffect, useState } from 'react';
import { Redirect, useFocusEffect } from 'expo-router';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Heart, ImagePlus, Plus, Send, Trash2, X } from 'lucide-react-native';
import { useAuth } from '../../src/context/useAuth';
import { useTheme } from '../../src/context/ThemeContext';
import { useToast } from '../../src/context/ToastContext';
import {
  addMemoryPhoto,
  createMemory,
  getProfilesByIds,
  listMyRequests,
  listSharedMemoriesByTag,
  listSharedMemoriesPage,
} from '../../src/lib/db';
import type { Memory, Profile } from '../../src/lib/db';
import { cursorOf } from '../../src/lib/paging';
import type { PageCursor } from '../../src/lib/paging';
import { listMemoryPhotos } from '../../src/lib/db';
import { getMemoryPhotoUrl, uploadMemoryPhoto } from '../../src/lib/storage';
import type { LocalImage } from '../../src/lib/storage';
import { pickImageFromLibrary } from '../../src/lib/photo';
import {
  deleteStory,
  getMyStoryLikedIds,
  getStoryLikeCounts,
  listLiveStories,
  listMyViewedIds,
  markStoryViewed,
  postStory,
  subscribeToStories,
  toggleStoryLike,
} from '../../src/lib/stories';
import type { Story } from '../../src/lib/stories';
import { deleteStoryMedia, getStoryMediaUrl, uploadStoryMedia } from '../../src/lib/storage';
import { filterSuggestedPeople } from '../../src/lib/suggested';
import { getDiscoverableProfiles, sendRequest } from '../../src/lib/db';
import { listTrendingTags, memoryHasTag } from '../../src/lib/trending';
import type { TrendingTag } from '../../src/lib/trending';
import { PostCard } from '../../src/components/PostCard';
import { ConfirmDialog } from '../../src/components/ConfirmDialog';
import {
  Avatar,
  Btn,
  Card,
  Chip,
  EmptyState,
  ErrorText,
  Field,
  FilterPill,
  H2,
  LoadingView,
  Muted,
  P,
  PageHead,
  Row,
  Screen,
  SwitchRow,
  errMessage,
} from '../../src/components/ui';

export default function Feed() {
  const { user, loading } = useAuth();
  const { colors } = useTheme();
  const { toast } = useToast();

  const [posts, setPosts] = useState<Memory[]>([]);
  const [cursor, setCursor] = useState<PageCursor | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});
  const [photoUrls, setPhotoUrls] = useState<Record<string, string[]>>({});
  const [error, setError] = useState('');

  const [tag, setTag] = useState<string | null>(null);
  const [trending, setTrending] = useState<TrendingTag[]>([]);
  const [people, setPeople] = useState<Profile[]>([]);
  const [requesting, setRequesting] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [shared, setShared] = useState(true);
  const [photo, setPhoto] = useState<LocalImage | null>(null);
  const [posting, setPosting] = useState(false);

  const [stories, setStories] = useState<Story[]>([]);
  const [storyUrls, setStoryUrls] = useState<Record<string, string>>({});
  const [viewed, setViewed] = useState<Set<string>>(new Set());
  const [viewer, setViewer] = useState<Story | null>(null);
  const [storyLiked, setStoryLiked] = useState(false);
  const [storyLikes, setStoryLikes] = useState(0);
  const [confirmStory, setConfirmStory] = useState<Story | null>(null);

  const loadNames = useCallback(async (memories: Memory[]) => {
    const ids = [...new Set(memories.map((m) => m.author_id))];
    if (ids.length === 0) return;
    try {
      const profiles = await getProfilesByIds(ids);
      setNames((prev) => {
        const next = { ...prev };
        for (const p of profiles) next[p.user_id] = p.display_name;
        return next;
      });
    } catch {
      /* names stay blank */
    }
  }, []);

  const loadPhotos = useCallback(async (memories: Memory[]) => {
    const entries = await Promise.all(
      memories.map(async (m) => {
        try {
          const rows = await listMemoryPhotos(m.id);
          const urls = await Promise.all(rows.slice(0, 3).map((r) => getMemoryPhotoUrl(r.storage_path)));
          return [m.id, urls] as [string, string[]];
        } catch {
          return [m.id, []] as [string, string[]];
        }
      }),
    );
    setPhotoUrls((prev) => {
      const next = { ...prev };
      for (const [id, urls] of entries) next[id] = urls;
      return next;
    });
  }, []);

  const loadFirstPage = useCallback(
    async (activeTag: string | null) => {
      setLoadingPosts(true);
      setError('');
      try {
        const page = activeTag
          ? await listSharedMemoriesByTag(activeTag)
          : await listSharedMemoriesPage();
        const rows = activeTag ? page.rows.filter((m) => memoryHasTag(m, activeTag)) : page.rows;
        setPosts(rows);
        setHasMore(page.hasMore);
        setCursor(page.rows.length > 0 ? cursorOf(page.rows[page.rows.length - 1]) : null);
        void loadNames(rows);
        void loadPhotos(rows);
      } catch (err) {
        setError(errMessage(err, 'Could not load the feed.'));
      } finally {
        setLoadingPosts(false);
      }
    },
    [loadNames, loadPhotos],
  );

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = tag
        ? await listSharedMemoriesByTag(tag, { cursor })
        : await listSharedMemoriesPage(12, cursor);
      const rows = tag ? page.rows.filter((m) => memoryHasTag(m, tag)) : page.rows;
      setPosts((prev) => [...prev, ...rows.filter((r) => !prev.some((p) => p.id === r.id))]);
      setHasMore(page.hasMore);
      if (page.rows.length > 0) setCursor(cursorOf(page.rows[page.rows.length - 1]));
      void loadNames(rows);
      void loadPhotos(rows);
    } catch (err) {
      toast(errMessage(err, 'Could not load more.'));
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, loadingMore, tag, loadNames, loadPhotos, toast]);

  const loadRails = useCallback(async () => {
    try {
      const [tags, directory, requests] = await Promise.all([
        listTrendingTags().catch(() => [] as TrendingTag[]),
        getDiscoverableProfiles(30).catch(() => [] as Profile[]),
        listMyRequests().catch(() => null),
      ]);
      setTrending(tags);
      if (requests && user) {
        setPeople(
          filterSuggestedPeople(directory, requests, user.id, [], 10),
        );
      }
    } catch {
      /* rails stay empty */
    }
  }, [user]);

  const loadStories = useCallback(async () => {
    try {
      const rows = await listLiveStories();
      setStories(rows);
      const [urls, seen] = await Promise.all([
        Promise.all(
          rows.map(async (s) => {
            try {
              return [s.id, await getStoryMediaUrl(s.media_path)] as const;
            } catch {
              return [s.id, ''] as const;
            }
          }),
        ),
        listMyViewedIds().catch(() => new Set<string>()),
      ]);
      const map: Record<string, string> = {};
      for (const [id, url] of urls) if (url) map[id] = url;
      setStoryUrls(map);
      setViewed(seen);
    } catch {
      /* stories stay empty */
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      void loadFirstPage(tag);
      void loadRails();
      void loadStories();
      const off = subscribeToStories(() => void loadStories());
      return off;
    }, [user, tag, loadFirstPage, loadRails, loadStories]),
  );

  useEffect(() => {
    if (!viewer) return;
    getStoryLikeCounts([viewer.id])
      .then((c) => setStoryLikes(c[viewer.id] ?? 0))
      .catch(() => {});
    getMyStoryLikedIds([viewer.id])
      .then((s) => setStoryLiked(s.has(viewer.id)))
      .catch(() => {});
    markStoryViewed(viewer.id).catch(() => {});
    setViewed((prev) => new Set(prev).add(viewer.id));
  }, [viewer]);

  if (!loading && !user) return <Redirect href="/(auth)/login" />;
  if (loading) {
    return (
      <Screen scroll={false}>
        <LoadingView />
      </Screen>
    );
  }

  const attachPhoto = async () => {
    try {
      const picked = await pickImageFromLibrary();
      if (picked) setPhoto(picked);
    } catch (err) {
      toast(errMessage(err));
    }
  };

  const publish = async () => {
    if (!body.trim()) return;
    setPosting(true);
    try {
      const memory = await createMemory({ title: title.trim(), body: body.trim(), shared });
      if (photo) {
        const uploaded = await uploadMemoryPhoto(photo);
        await addMemoryPhoto({
          memory_id: memory.id,
          storage_path: uploaded.path,
          content_type: photo.mimeType ?? 'image/jpeg',
          bytes: photo.fileSize ?? 0,
          width: uploaded.width,
          height: uploaded.height,
        });
      }
      setTitle('');
      setBody('');
      setPhoto(null);
      toast(shared ? 'Shared to the community feed' : 'Saved privately');
      void loadFirstPage(tag);
    } catch (err) {
      toast(errMessage(err, 'Could not post that memory.'));
    } finally {
      setPosting(false);
    }
  };

  const connect = async (profile: Profile) => {
    setRequesting(profile.user_id);
    try {
      await sendRequest(profile.user_id);
      toast(`Request sent to ${profile.display_name}`);
      setPeople((prev) => prev.filter((p) => p.user_id !== profile.user_id));
    } catch (err) {
      toast(errMessage(err, 'Could not send that request.'));
    } finally {
      setRequesting(null);
    }
  };

  const shareStory = async () => {
    try {
      const picked = await pickImageFromLibrary();
      if (!picked) return;
      const uploaded = await uploadStoryMedia(picked);
      await postStory(uploaded.path);
      toast('Story shared for 24 hours');
      void loadStories();
    } catch (err) {
      toast(errMessage(err, 'Could not share that story.'));
    }
  };

  const removeStory = async (story: Story) => {
    try {
      const deleted = await deleteStory(story.id);
      if (deleted) await deleteStoryMedia(deleted.media_path).catch(() => {});
      setViewer(null);
      void loadStories();
    } catch (err) {
      toast(errMessage(err, 'Could not delete that story.'));
    }
  };

  const likeStory = async () => {
    if (!viewer) return;
    try {
      const next = await toggleStoryLike(viewer.id);
      setStoryLiked(next === 'liked');
      setStoryLikes((c) => c + (next === 'liked' ? 1 : -1));
    } catch (err) {
      toast(errMessage(err, 'Could not update that like.'));
    }
  };

  return (
    <Screen>
      <PageHead title="Home" sub="Memories from people reconnecting around you." />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.rail}>
        <Pressable onPress={shareStory} style={styles.storyAdd}>
          <View style={[styles.storyAddCircle, { borderColor: colors.accent }]}>
            <Plus size={24} color={colors.accent} />
          </View>
          <Muted>Your story</Muted>
        </Pressable>
        {stories.map((s) => {
          const url = storyUrls[s.id];
          const seen = viewed.has(s.id);
          const mine = user && s.author_id === user.id;
          const thumb = url ? (
            <Image source={{ uri: url }} style={styles.storyThumbInner} />
          ) : (
            <View style={[styles.storyThumbInner, { backgroundColor: colors.accent }]} />
          );
          return (
            <Pressable key={s.id} onPress={() => (url ? setViewer(s) : null)} style={styles.story}>
              {seen ? (
                <View style={[styles.storyRing, { backgroundColor: colors.line }]}>{thumb}</View>
              ) : (
                <LinearGradient
                  colors={[colors.ring1, colors.ring2]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.storyRing}
                >
                  {thumb}
                </LinearGradient>
              )}
              <Muted>{mine ? 'You' : names[s.author_id] ?? 'Story'}</Muted>
            </Pressable>
          );
        })}
      </ScrollView>

      <Card>
        <H2>Share a memory</H2>
        <Field label="Title (optional)" value={title} onChangeText={setTitle} placeholder="e.g. Summer at Maplewood" />
        <Field
          label="Your story"
          value={body}
          onChangeText={setBody}
          placeholder="What do you remember? Use #tags for places and schools."
          multiline
        />
        {photo && <Image source={{ uri: photo.uri }} style={styles.preview} resizeMode="cover" />}
        <Row>
          <Btn
            title={photo ? 'Change photo' : 'Add photo'}
            onPress={attachPhoto}
            variant="outline"
            size="sm"
            icon={ImagePlus}
          />
          {photo && (
            <Btn title="Remove" onPress={() => setPhoto(null)} variant="ghost" size="sm" icon={X} />
          )}
        </Row>
        <SwitchRow
          title="Share with the community"
          detail={shared ? 'Everyone can see this memory.' : 'Only you can see this memory.'}
          value={shared}
          onChange={setShared}
        />
        <Btn
          title="Post memory"
          onPress={publish}
          busy={posting}
          disabled={!body.trim()}
          block
          icon={Send}
        />
      </Card>

      {trending.length > 0 && (
        <View style={styles.section}>
          <H2>Trending</H2>
          <Row style={styles.wrap}>
            {tag && <FilterPill title="Clear filter" active={false} onPress={() => setTag(null)} />}
            {trending.map((t) => (
              <FilterPill
                key={t.tag}
                title={`#${t.display} · ${t.memoryCount}`}
                active={tag === t.tag}
                onPress={() => setTag(tag === t.tag ? null : t.tag)}
              />
            ))}
          </Row>
        </View>
      )}

      {tag && <H2>Memories tagged #{tag}</H2>}
      <ErrorText message={error} />
      {loadingPosts ? (
        <LoadingView label="Loading memories…" />
      ) : posts.length === 0 ? (
        <EmptyState
          title={tag ? `No memories tagged #${tag}` : 'No memories yet'}
          detail={tag ? 'Try another tag or clear the filter.' : 'Be the first to share one above.'}
        />
      ) : (
        posts.map((m) => (
          <PostCard
            key={m.id}
            memory={m}
            authorName={names[m.author_id] ?? 'Friend'}
            photoUrls={photoUrls[m.id] ?? []}
            onTagPress={setTag}
          />
        ))
      )}
      {hasMore && !loadingPosts && (
        <Btn title="Load more" onPress={loadMore} busy={loadingMore} variant="ghost" />
      )}

      {people.length > 0 && (
        <View style={styles.section}>
          <H2>Suggested for you</H2>
          {people.slice(0, 5).map((p) => (
            <Card key={p.user_id}>
              <Row>
                <Avatar name={p.display_name} />
                <View style={styles.personText}>
                  <P style={styles.personName}>{p.display_name}</P>
                  <Muted>
                    {[p.hometown, p.nickname ? `“${p.nickname}”` : ''].filter(Boolean).join(' · ')}
                  </Muted>
                </View>
                <Btn
                  title="Connect"
                  onPress={() => connect(p)}
                  busy={requesting === p.user_id}
                  variant="ghost"
                />
              </Row>
            </Card>
          ))}
        </View>
      )}

      <Modal visible={viewer !== null} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <View style={styles.viewerBackdrop}>
          {viewer && storyUrls[viewer.id] && (
            <Image source={{ uri: storyUrls[viewer.id] }} style={styles.viewerImage} resizeMode="contain" />
          )}
          <Row style={styles.viewerActions}>
            <Btn
              title={`${storyLikes}`}
              onPress={likeStory}
              variant="ghost"
              icon={Heart}
            />
            {viewer && user && viewer.author_id === user.id && (
              <Btn
                title="Delete"
                onPress={() => viewer && setConfirmStory(viewer)}
                variant="danger"
                icon={Trash2}
              />
            )}
            <Btn title="Close" onPress={() => setViewer(null)} icon={X} />
          </Row>
        </View>
      </Modal>
      <ConfirmDialog
        visible={confirmStory !== null}
        title="Delete this story?"
        message="This removes it for everyone."
        confirmLabel="Delete"
        danger
        onConfirm={() => {
          const s = confirmStory;
          setConfirmStory(null);
          if (s) void removeStory(s);
        }}
        onCancel={() => setConfirmStory(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  rail: { flexDirection: 'row', marginHorizontal: -4 },
  storyAdd: { alignItems: 'center', gap: 4, padding: 4, width: 76 },
  storyAddCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  story: { alignItems: 'center', gap: 4, padding: 4, width: 76 },
  storyRing: {
    width: 66,
    height: 66,
    borderRadius: 33,
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyThumbInner: { width: 60, height: 60, borderRadius: 30 },
  preview: { width: '100%', height: 200, borderRadius: 12 },
  section: { gap: 10, marginTop: 4 },
  wrap: { flexWrap: 'wrap' },
  personText: { flex: 1 },
  personName: { fontWeight: '700' },
  viewerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    padding: 16,
    gap: 12,
  },
  viewerImage: { width: '100%', height: '70%', borderRadius: 12 },
  viewerActions: { justifyContent: 'center' },
});
