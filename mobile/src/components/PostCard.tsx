/* Memory post card for ReConnect AI (native).
   Likes, saves, comments, and reporting — same capabilities as the web PostCard. */

import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Bookmark, Flag, Heart, MessageCircle, Send } from 'lucide-react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  addComment,
  deleteComment,
  getCommentCounts,
  getMyLikedIds,
  getMySavedIds,
  getLikeCounts,
  listComments,
  toggleMemoryLike,
  toggleMemorySave,
} from '../lib/db';
import type { Memory, MemoryComment } from '../lib/db';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { MemoryArt } from './MemoryArt';
import { Avatar, Btn, Card, Chip, Muted, P, Row, errMessage, timeAgo } from './ui';
import { ReportDialog } from './ReportDialog';
import type { ReportTarget } from './ReportDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { PostDetailModal } from './PostDetailModal';

export function PostCard({
  memory,
  authorName,
  photoUrls = [],
  onTagPress,
}: {
  memory: Memory;
  authorName: string;
  photoUrls?: string[];
  onTagPress?: (tag: string) => void;
}) {
  const { colors, fonts } = useTheme();
  const { toast } = useToast();
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [saved, setSaved] = useState(false);
  const [commentCount, setCommentCount] = useState(0);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<MemoryComment[]>([]);
  const [draft, setDraft] = useState('');
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [detailVisible, setDetailVisible] = useState(false);

  // Instagram-style micro-animations: icon pops + big-heart burst over the media.
  const likeScale = useSharedValue(1);
  const saveScale = useSharedValue(1);
  const burstScale = useSharedValue(0);
  const burstOpacity = useSharedValue(0);
  const burstY = useSharedValue(0);
  const likeBusy = useRef(false);
  const lastMediaTap = useRef(0);
  const mediaTapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (mediaTapTimer.current) clearTimeout(mediaTapTimer.current);
  }, []);

  const likeIconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: likeScale.value }],
  }));
  const saveIconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: saveScale.value }],
  }));
  const burstStyle = useAnimatedStyle(() => ({
    opacity: burstOpacity.value,
    transform: [{ translateY: burstY.value }, { scale: burstScale.value }],
  }));

  const popLike = () => {
    likeScale.value = withSequence(
      withTiming(0.6, { duration: 80 }),
      withSpring(1, { damping: 4.5, stiffness: 350 }),
    );
  };
  const dipLike = () => {
    likeScale.value = withSequence(
      withTiming(0.75, { duration: 80 }),
      withSpring(1, { damping: 10, stiffness: 400 }),
    );
  };
  const popSave = () => {
    saveScale.value = withSequence(
      withTiming(0.6, { duration: 80 }),
      withSpring(1, { damping: 4.5, stiffness: 350 }),
    );
  };
  const dipSave = () => {
    saveScale.value = withSequence(
      withTiming(0.75, { duration: 80 }),
      withSpring(1, { damping: 10, stiffness: 400 }),
    );
  };
  const fireBurst = () => {
    burstScale.value = 0;
    burstOpacity.value = 0;
    burstY.value = 0;
    burstScale.value = withSequence(
      withSpring(1, { damping: 9, stiffness: 300 }),
      withDelay(320, withTiming(1.35, { duration: 280 })),
    );
    burstOpacity.value = withSequence(
      withTiming(1, { duration: 120 }),
      withDelay(320, withTiming(0, { duration: 280 })),
    );
    burstY.value = withDelay(320, withTiming(-36, { duration: 300 }));
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      getLikeCounts([memory.id]),
      getMyLikedIds([memory.id]),
      getMySavedIds([memory.id]),
      getCommentCounts([memory.id]),
    ])
      .then(([likes, mine, saves, counts]) => {
        if (!active) return;
        setLikeCount(likes[memory.id] ?? 0);
        setLiked(mine.has(memory.id));
        setSaved(saves.has(memory.id));
        setCommentCount(counts[memory.id] ?? 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [memory.id]);

  const loadComments = async (): Promise<boolean> => {
    try {
      setComments(await listComments(memory.id));
      return true;
    } catch (err) {
      toast(errMessage(err, 'Could not load comments.'));
      return false;
    }
  };

  const openComments = async () => {
    if (!commentsOpen && !(await loadComments())) return;
    setCommentsOpen((v) => !v);
  };

  const openDetail = () => {
    setDetailVisible(true);
    void loadComments();
  };

  const doToggleLike = async () => {
    // Animate instantly (like Instagram) — don't wait for the network.
    if (!liked) {
      popLike();
      fireBurst();
    } else {
      dipLike();
    }
    likeBusy.current = true;
    try {
      const next = await toggleMemoryLike(memory.id);
      setLiked(next === 'liked');
      setLikeCount((c) => c + (next === 'liked' ? 1 : -1));
    } catch (err) {
      toast(errMessage(err, 'Could not update that like.'));
    } finally {
      likeBusy.current = false;
    }
  };

  // Single-tap the photo/artwork opens the post, double-tap likes it — like Instagram.
  const onMediaTap = () => {
    const now = Date.now();
    if (now - lastMediaTap.current < 300) {
      lastMediaTap.current = 0;
      if (mediaTapTimer.current) {
        clearTimeout(mediaTapTimer.current);
        mediaTapTimer.current = null;
      }
      if (likeBusy.current) return;
      if (!liked) void doToggleLike();
      else fireBurst();
    } else {
      lastMediaTap.current = now;
      if (mediaTapTimer.current) clearTimeout(mediaTapTimer.current);
      mediaTapTimer.current = setTimeout(() => {
        mediaTapTimer.current = null;
        openDetail();
      }, 320);
    }
  };

  const doToggleSave = async (quiet = false) => {
    if (!saved) popSave();
    else dipSave();
    try {
      const next = await toggleMemorySave(memory.id);
      setSaved(next === 'saved');
      // The detail modal sits above the toast banner, so it stays quiet
      // (the filled icon already confirms the save).
      if (!quiet) toast(next === 'saved' ? 'Saved' : 'Removed from saved');
    } catch (err) {
      toast(errMessage(err, 'Could not update that save.'));
    }
  };

  const postComment = async () => {
    if (!draft.trim()) return;
    try {
      const row = await addComment(memory.id, draft.trim());
      setComments((prev) => [...prev, row]);
      setCommentCount((c) => c + 1);
      setDraft('');
    } catch (err) {
      toast(errMessage(err, 'Could not post that comment.'));
    }
  };

  const [confirmComment, setConfirmComment] = useState<string | null>(null);

  const removeComment = (id: string) => {
    setConfirmComment(id);
  };

  const doRemoveComment = async (id: string) => {
    try {
      await deleteComment(id);
      setComments((prev) => prev.filter((c) => c.id !== id));
      setCommentCount((c) => Math.max(0, c - 1));
    } catch (err) {
      toast(errMessage(err, 'Could not delete that comment.'));
    }
  };

  const tags = [...memory.title.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1]);
  const actionColor = colors.textSoft;

  return (
    <>
    <Card>
      <Pressable
        onPress={openDetail}
        style={styles.opener}
        accessibilityRole="button"
        accessibilityLabel="Open post"
      >
        <Row>
          <Avatar name={authorName} size={40} />
          <View style={styles.headText}>
            <P style={{ fontFamily: fonts.bodySemibold }}>{authorName}</P>
            <Muted>{timeAgo(memory.created_at)}</Muted>
          </View>
          <Chip label={memory.shared ? 'Shared' : 'Private'} tone={memory.shared ? 'green' : 'neutral'} />
        </Row>
        {memory.title ? <P style={[styles.title, { fontFamily: fonts.displayBold }]}>{memory.title}</P> : null}
        <P>{memory.body}</P>
      </Pressable>
      {tags.length > 0 && onTagPress ? (
        <Row style={styles.tags}>
          {tags.map((t) => (
            <Pressable key={t} onPress={() => onTagPress(t)}>
              <Chip label={`#${t}`} tone="indigo" />
            </Pressable>
          ))}
        </Row>
      ) : null}
      <View style={styles.mediaWrap}>
        <Pressable onPress={onMediaTap}>
          {photoUrls.length > 0 ? (
            photoUrls.map((url) => (
              <Image key={url} source={{ uri: url }} style={styles.photo} resizeMode="cover" />
            ))
          ) : (
            <MemoryArt seed={memory.id} label={memory.title || 'memory'} height={140} />
          )}
        </Pressable>
        <Animated.View style={[styles.burst, burstStyle]} pointerEvents="none">
          <View style={styles.burstHalo}>
            <Heart size={84} color="#FFFFFF" fill="#FFFFFF" />
          </View>
        </Animated.View>
      </View>
      <Row style={styles.actions}>
        <Pressable onPress={doToggleLike} style={styles.action}>
          <Animated.View style={likeIconStyle}>
            <Heart
              size={19}
              color={liked ? colors.coralDeep : actionColor}
              fill={liked ? colors.coralDeep : 'transparent'}
            />
          </Animated.View>
          <Muted style={liked ? { color: colors.coralDeep } : undefined}>{likeCount}</Muted>
        </Pressable>
        <Pressable onPress={openComments} style={styles.action}>
          <MessageCircle size={19} color={actionColor} />
          <Muted>{commentCount}</Muted>
        </Pressable>
        <Pressable onPress={() => void doToggleSave()} style={styles.action}>
          <Animated.View style={saveIconStyle}>
            <Bookmark
              size={19}
              color={saved ? colors.accent : actionColor}
              fill={saved ? colors.accent : 'transparent'}
            />
          </Animated.View>
        </Pressable>
        <View style={styles.spacer} />
        <Pressable
          onPress={() =>
            setReport({ type: 'post', id: memory.id, name: `“${memory.title || 'memory'}”` })
          }
          style={styles.action}
        >
          <Flag size={18} color={actionColor} />
        </Pressable>
      </Row>
      {commentsOpen && (
        <View style={styles.comments}>
          {comments.map((c) => (
            <Pressable key={c.id} onLongPress={() => removeComment(c.id)}>
              <View style={[styles.comment, { borderColor: colors.accentLine }]}>
                <Muted>{timeAgo(c.created_at)}</Muted>
                <P>{c.body}</P>
              </View>
            </Pressable>
          ))}
          {comments.length === 0 && <Muted>No comments yet. Hold a comment to delete it.</Muted>}
          <Row>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Write a comment…"
              placeholderTextColor={colors.textFaint}
              style={[
                styles.draft,
                {
                  backgroundColor: colors.field,
                  borderColor: colors.line,
                  color: colors.text,
                  fontFamily: fonts.body,
                },
              ]}
            />
            <Btn title="Post" size="sm" icon={Send} onPress={postComment} disabled={!draft.trim()} />
          </Row>
        </View>
      )}
      <PostDetailModal
        visible={detailVisible}
        memory={memory}
        authorName={authorName}
        photoUrls={photoUrls}
        liked={liked}
        likeCount={likeCount}
        saved={saved}
        commentCount={commentCount}
        comments={comments}
        draft={draft}
        onDraftChange={setDraft}
        onToggleLike={() => void doToggleLike()}
        onToggleSave={() => void doToggleSave(true)}
        onPostComment={() => void postComment()}
        onRemoveComment={removeComment}
        onClose={() => setDetailVisible(false)}
      />
      <ReportDialog target={report} onClose={() => setReport(null)} onFiled={() => toast('Report filed — thank you')} />
      <ConfirmDialog
        visible={confirmComment !== null}
        title="Delete this comment?"
        message="This cannot be undone."
        confirmLabel="Delete"
        danger
        onConfirm={() => {
          const id = confirmComment;
          setConfirmComment(null);
          if (id) void doRemoveComment(id);
        }}
        onCancel={() => setConfirmComment(null)}
      />
    </Card>
    </>
  );
}

const styles = StyleSheet.create({
  opener: { gap: 10 },
  headText: { flex: 1 },
  title: { fontSize: 16 },
  tags: { flexWrap: 'wrap' },
  photo: { width: '100%', height: 220, borderRadius: 14 },
  mediaWrap: { position: 'relative' },
  burst: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  burstHalo: {
    width: 148,
    height: 148,
    borderRadius: 74,
    backgroundColor: 'rgba(0,0,0,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { paddingTop: 2 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6, paddingRight: 8 },
  spacer: { flex: 1 },
  comments: { gap: 8, marginTop: 4 },
  comment: { borderLeftWidth: 2, paddingLeft: 10, gap: 2 },
  draft: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 14,
    fontSize: 14,
  },
});
