/* Full-post modal for ReConnect AI (native).
   Springs forward over the feed with the post's likes, comments, and saves. */

import { useEffect, useRef } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import type { TextInputInstance } from 'react-native';
import { Bookmark, Heart, MessageCircle, Send, X } from 'lucide-react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import type { Memory, MemoryComment } from '../lib/db';
import { useTheme } from '../context/ThemeContext';
import { MemoryArt } from './MemoryArt';
import { Avatar, Btn, Chip, Muted, P, Row, timeAgo } from './ui';

export function PostDetailModal({
  visible,
  memory,
  authorName,
  photoUrls = [],
  liked,
  likeCount,
  saved,
  commentCount,
  comments,
  draft,
  onDraftChange,
  onToggleLike,
  onToggleSave,
  onPostComment,
  onRemoveComment,
  onClose,
}: {
  visible: boolean;
  memory: Memory;
  authorName: string;
  photoUrls?: string[];
  liked: boolean;
  likeCount: number;
  saved: boolean;
  commentCount: number;
  comments: MemoryComment[];
  draft: string;
  onDraftChange: (v: string) => void;
  onToggleLike: () => void;
  onToggleSave: () => void;
  onPostComment: () => void;
  onRemoveComment: (id: string) => void;
  onClose: () => void;
}) {
  const { colors, fonts } = useTheme();
  const inputRef = useRef<TextInputInstance | null>(null);
  const closing = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // "Come forward" entrance: scale up + rise + fade, with a dimming backdrop.
  const sheetScale = useSharedValue(0.85);
  const sheetOpacity = useSharedValue(0);
  const sheetY = useSharedValue(48);
  const backdropOpacity = useSharedValue(0);
  const likeScale = useSharedValue(1);
  const saveScale = useSharedValue(1);

  useEffect(() => {
    closing.current = false;
    sheetScale.value = withSpring(1, { damping: 16, stiffness: 260 });
    sheetY.value = withSpring(0, { damping: 18, stiffness: 260 });
    sheetOpacity.value = withTiming(1, { duration: 220 });
    backdropOpacity.value = withTiming(1, { duration: 220 });
    return () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const requestClose = () => {
    if (closing.current) return;
    closing.current = true;
    sheetScale.value = withTiming(0.9, { duration: 180 });
    sheetY.value = withTiming(32, { duration: 180 });
    sheetOpacity.value = withTiming(0, { duration: 180 });
    backdropOpacity.value = withTiming(0, { duration: 180 });
    closeTimer.current = setTimeout(onClose, 190);
  };

  const sheetStyle = useAnimatedStyle(() => ({
    opacity: sheetOpacity.value,
    transform: [{ translateY: sheetY.value }, { scale: sheetScale.value }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));
  const likeIconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: likeScale.value }],
  }));
  const saveIconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: saveScale.value }],
  }));

  const pop = (v: typeof likeScale) => {
    v.value = withSequence(
      withTiming(0.6, { duration: 80 }),
      withSpring(1, { damping: 4.5, stiffness: 350 }),
    );
  };

  const tags = [...memory.title.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1]);
  const actionColor = colors.textSoft;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={requestClose}
    >
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, backdropStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={requestClose}
            accessibilityRole="button"
            accessibilityLabel="Close post"
          />
        </Animated.View>
        <Animated.View
          style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }, sheetStyle]}
        >
          <ScrollView
            contentContainerStyle={styles.sheetContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Row>
              <Avatar name={authorName} size={40} />
              <View style={styles.headText}>
                <P style={{ fontFamily: fonts.bodySemibold }}>{authorName}</P>
                <Muted>{timeAgo(memory.created_at)}</Muted>
              </View>
              <Chip label={memory.shared ? 'Shared' : 'Private'} tone={memory.shared ? 'green' : 'neutral'} />
              <Pressable
                onPress={requestClose}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Close post"
              >
                <X size={22} color={actionColor} />
              </Pressable>
            </Row>
            {memory.title ? (
              <P style={[styles.title, { fontFamily: fonts.displayBold }]}>{memory.title}</P>
            ) : null}
            <P>{memory.body}</P>
            {tags.length > 0 && (
              <Row style={styles.tags}>
                {tags.map((t) => (
                  <Chip key={t} label={`#${t}`} tone="indigo" />
                ))}
              </Row>
            )}
            {photoUrls.length > 0 ? (
              photoUrls.map((url) => (
                <Image key={url} source={{ uri: url }} style={styles.photo} resizeMode="cover" />
              ))
            ) : (
              <MemoryArt seed={memory.id} label={memory.title || 'memory'} height={200} />
            )}
            <Row style={styles.actions}>
              <Pressable
                onPress={() => {
                  pop(likeScale);
                  onToggleLike();
                }}
                style={styles.action}
              >
                <Animated.View style={likeIconStyle}>
                  <Heart
                    size={21}
                    color={liked ? colors.coralDeep : actionColor}
                    fill={liked ? colors.coralDeep : 'transparent'}
                  />
                </Animated.View>
                <Muted style={liked ? { color: colors.coralDeep } : undefined}>{likeCount}</Muted>
              </Pressable>
              <Pressable onPress={() => inputRef.current?.focus()} style={styles.action}>
                <MessageCircle size={21} color={actionColor} />
                <Muted>{commentCount}</Muted>
              </Pressable>
              <Pressable
                onPress={() => {
                  pop(saveScale);
                  onToggleSave();
                }}
                style={styles.action}
              >
                <Animated.View style={saveIconStyle}>
                  <Bookmark
                    size={21}
                    color={saved ? colors.accent : actionColor}
                    fill={saved ? colors.accent : 'transparent'}
                  />
                </Animated.View>
              </Pressable>
            </Row>
            <View style={styles.comments}>
              {comments.map((c) => (
                <Pressable key={c.id} onLongPress={() => onRemoveComment(c.id)}>
                  <View style={[styles.comment, { borderColor: colors.accentLine }]}>
                    <Muted>{timeAgo(c.created_at)}</Muted>
                    <P>{c.body}</P>
                  </View>
                </Pressable>
              ))}
              {comments.length === 0 && <Muted>No comments yet. Hold a comment to delete it.</Muted>}
              <Row>
                <TextInput
                  ref={inputRef}
                  value={draft}
                  onChangeText={onDraftChange}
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
                <Btn title="Post" size="sm" icon={Send} onPress={onPostComment} disabled={!draft.trim()} />
              </Row>
            </View>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', padding: 16 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    borderWidth: 1,
    borderRadius: 20,
    maxHeight: '90%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 12,
  },
  sheetContent: { padding: 16, gap: 10 },
  headText: { flex: 1 },
  title: { fontSize: 17 },
  tags: { flexWrap: 'wrap' },
  photo: { width: '100%', height: 300, borderRadius: 14 },
  actions: { paddingTop: 2 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6, paddingRight: 10 },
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
