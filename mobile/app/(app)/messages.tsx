/* Messages (native). Direct + group chats with realtime, reactions,
   read receipts, attachments, replies, search, and group management —
   same capabilities as web Messages, plus swipe/long-press replies. */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronLeft, Heart, ImagePlus, Info as InfoIcon, Plus, Send, ShieldCheck, X } from 'lucide-react-native';
import { useAuth } from '../../src/context/useAuth';
import { useTheme } from '../../src/context/ThemeContext';
import { useToast } from '../../src/context/ToastContext';
import { shieldIdentity } from '../../src/lib/shield';
import { scamCheck } from '../../src/lib/shield';
import type { ShieldWarning } from '../../src/lib/shield';
import {
  addGroupMember,
  archiveConversation,
  createGroup,
  deleteDirectConversation,
  deleteGroup,
  deleteMessage,
  editMessage,
  getMessagesByIds,
  getReads,
  leaveGroup,
  listAffiliationMates,
  listConversations,
  listGroupMembers,
  listMessages,
  listReactions,
  markRead,
  removeGroupMember,
  removeMyReaction,
  renameGroup,
  searchMessages,
  sendMessage,
  subscribeToConversation,
  subscribeToInbox,
  subscribeToTyping,
  toggleReaction,
} from '../../src/lib/messages';
import type {
  AffiliationKind,
  ConversationPreview,
  GroupCandidate,
  Message,
  Reaction,
} from '../../src/lib/messages';
import { getConnectionWith, getProfilesByIds, listMyLocations, listMySchools } from '../../src/lib/db';
import { getChatAttachmentUrl, getProfilePhotoUrl, uploadChatAttachment } from '../../src/lib/storage';
import { pickImageFromLibrary } from '../../src/lib/photo';
import { ReportDialog } from '../../src/components/ReportDialog';
import type { ReportTarget } from '../../src/components/ReportDialog';
import { SwipeAnimation } from '../../src/components/SwipeAnimation';
import { ReplySwipeable } from '../../src/components/ReplySwipeable';
import { TypingIndicator } from '../../src/components/TypingIndicator';
import { ReactionPicker } from '../../src/components/ReactionPicker';
import { ReactionListModal } from '../../src/components/ReactionListModal';
import type { ReactionRow } from '../../src/components/ReactionListModal';
import { ConfirmDialog } from '../../src/components/ConfirmDialog';
import { ActionSheetDialog } from '../../src/components/ActionSheetDialog';
import {
  Avatar,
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
  SearchBox,
  errMessage,
  timeAgo,
} from '../../src/components/ui';

function groupTitle(p: ConversationPreview): string {
  if (p.conversation.title) return p.conversation.title;
  if (p.conversation.affiliation_name) return p.conversation.affiliation_name;
  return `Group (${p.memberIds.length})`;
}

function rowName(p: ConversationPreview): string {
  return p.conversation.kind === 'group'
    ? groupTitle(p)
    : (p.peerProfile?.display_name ?? 'this chat');
}

export default function Messages() {
  const router = useRouter();
  const params = useLocalSearchParams<{ conversation?: string }>();
  const { user, loading } = useAuth();
  const { colors, fonts } = useTheme();
  const { toast } = useToast();

  const [previews, setPreviews] = useState<ConversationPreview[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [peerAvatars, setPeerAvatars] = useState<Record<string, string>>({});

  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [reads, setReads] = useState<{ user_id: string; last_read_at: string }[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [reactFor, setReactFor] = useState<string | null>(null);
  const [reactionsFor, setReactionsFor] = useState<string | null>(null);
  const [attachUrls, setAttachUrls] = useState<Record<string, string>>({});
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchHits, setSearchHits] = useState<Message[]>([]);
  const [warnings, setWarnings] = useState<ShieldWarning[] | null>(null);
  const [checkingScam, setCheckingScam] = useState(false);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  const [members, setMembers] = useState<string[]>([]);
  const [memberNames, setMemberNames] = useState<Record<string, string>>({});
  const [rename, setRename] = useState('');
  const [mates, setMates] = useState<GroupCandidate[]>([]);

  const [groupOpen, setGroupOpen] = useState(false);
  const [groupTitleInput, setGroupTitleInput] = useState('');
  const [affKind, setAffKind] = useState<AffiliationKind | null>(null);
  const [affName, setAffName] = useState('');
  const [myAffs, setMyAffs] = useState<{ kind: AffiliationKind; name: string }[]>([]);
  const [sheetFor, setSheetFor] = useState<Message | null>(null);
  const [confirmMessage, setConfirmMessage] = useState<Message | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  /** Quoted parents that are too old for the loaded page, by message id. */
  const [quotedById, setQuotedById] = useState<Record<string, Message>>({});
  const attemptedParents = useRef<Set<string>>(new Set());

  /* Typing indicators: ids of others currently typing in the open thread.
     Entries auto-expire so a missed "stopped" signal never sticks. */
  const [typingIds, setTypingIds] = useState<string[]>([]);
  const typingTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const updateTyper = useCallback((id: string, typing: boolean) => {
    const prev = typingTimers.current.get(id);
    if (prev) {
      clearTimeout(prev);
      typingTimers.current.delete(id);
    }
    if (typing) {
      setTypingIds((curr) => (curr.includes(id) ? curr : [...curr, id]));
      typingTimers.current.set(
        id,
        setTimeout(() => {
          typingTimers.current.delete(id);
          setTypingIds((curr) => curr.filter((x) => x !== id));
        }, 5000),
      );
    } else {
      setTypingIds((curr) => curr.filter((x) => x !== id));
    }
  }, []);
  const typingHandle = useRef<{ sendTyping: (typing: boolean) => void } | null>(null);
  const typingStopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingSentAt = useRef(0);
  const typingActive = useRef(false);
  const myId = user?.id ?? null;

  const active = useMemo(
    () => previews.find((p) => p.conversation.id === activeId) ?? null,
    [previews, activeId],
  );

  const reloadInbox = useCallback(async () => {
    try {
      const rows = await listConversations();
      setPreviews(rows);
      // Peer display pictures (failures stay silent: initials render instead).
      for (const r of rows) {
        const path = r.peerProfile?.avatar_storage_path;
        if (r.conversation.kind === 'group' || !path) continue;
        const peerId = r.peerId;
        getProfilePhotoUrl(path)
          .then((url) =>
            setPeerAvatars((prev) => (prev[peerId] ? prev : { ...prev, [peerId]: url })),
          )
          .catch(() => {});
      }
    } catch (err) {
      toast(errMessage(err, 'Could not load conversations.'));
    } finally {
      setLoadingList(false);
    }
  }, [toast]);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      setLoadingList(true);
      void reloadInbox();
      const off = subscribeToInbox(() => void reloadInbox());
      return off;
    }, [user, reloadInbox]),
  );

  useEffect(() => {
    if (typeof params.conversation === 'string' && params.conversation) {
      setActiveId(params.conversation);
    }
  }, [params.conversation]);

  const loadThread = useCallback(
    async (conversationId: string, before?: { at: string; id: string }) => {
      setLoadingThread(true);
      try {
        const { messages: rows, hasMore: more } = await listMessages(conversationId, {
          before: before?.at,
          beforeId: before?.id,
        });
        setMessages((prev) => (before ? [...rows, ...prev] : rows));
        setHasMore(more);
        const [reacts, receipts] = await Promise.all([
          listReactions(rows.map((m) => m.id)).catch(() => [] as Reaction[]),
          getReads(conversationId).catch(() => []),
        ]);
        setReactions((prev) => (before ? [...reacts, ...prev] : reacts));
        setReads(receipts);
        const withAttachments = rows.filter((m) => m.message_type === 'image' && m.attachment_path);
        if (withAttachments.length > 0) {
          const urls = await Promise.all(
            withAttachments.map(async (m) => {
              try {
                return [m.id, await getChatAttachmentUrl(m.attachment_path)] as const;
              } catch {
                return [m.id, ''] as const;
              }
            }),
          );
          setAttachUrls((prev) => {
            const next = { ...prev };
            for (const [id, url] of urls) if (url) next[id] = url;
            return next;
          });
        }
        await markRead(conversationId).catch(() => {});
      } catch (err) {
        toast(errMessage(err, 'Could not load messages.'));
      } finally {
        setLoadingThread(false);
      }
    },
    [toast],
  );

  const openConversation = useCallback(
    (id: string) => {
      setActiveId(id);
      setMessages([]);
      setReactions([]);
      setSearchHits([]);
      setQuery('');
      setWarnings(null);
      setEditingId(null);
      setReplyTo(null);
      setQuotedById({});
      attemptedParents.current = new Set();
      router.setParams({ conversation: id });
      void loadThread(id);
    },
    [loadThread, router],
  );

  const [confirmArchive, setConfirmArchive] = useState<ConversationPreview | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ConversationPreview | null>(null);

  const doArchive = useCallback(
    async (p: ConversationPreview) => {
      try {
        await archiveConversation(p.conversation.id);
        setPreviews((prev) => prev.filter((x) => x.conversation.id !== p.conversation.id));
        toast('Archived — it returns when they message you.');
      } catch (err) {
        toast(errMessage(err, 'Could not archive that conversation.'));
      }
    },
    [toast],
  );

  const doDelete = useCallback(
    async (p: ConversationPreview) => {
      const isGroup = p.conversation.kind === 'group';
      try {
        if (isGroup) {
          await leaveGroup(p.conversation.id);
        } else {
          await deleteDirectConversation(p.conversation.id);
        }
        setPreviews((prev) =>
          prev.filter((x) => x.conversation.id !== p.conversation.id),
        );
        toast(isGroup ? 'Left the group.' : 'Conversation deleted.');
      } catch (err) {
        toast(
          errMessage(
            err,
            isGroup ? 'Could not leave that group.' : 'Could not delete that conversation.',
          ),
        );
      }
    },
    [toast],
  );

  useEffect(() => {
    if (!activeId) return;
    const off = subscribeToConversation(activeId, {
      onInsert: (m) => {
        updateTyper(m.sender_id, false);
        setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        if (m.message_type === 'image' && m.attachment_path) {
          getChatAttachmentUrl(m.attachment_path)
            .then((url) => setAttachUrls((prev) => ({ ...prev, [m.id]: url })))
            .catch(() => {});
        }
        void markRead(activeId).catch(() => {});
        void reloadInbox();
      },
      onUpdate: (m) =>
        setMessages((prev) => prev.map((x) => (x.id === m.id ? m : x))),
      onReactions: () =>
        listReactions(messages.map((m) => m.id))
          .then(setReactions)
          .catch(() => {}),
      onReads: () => getReads(activeId).then(setReads).catch(() => {}),
    });
    return off;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  useEffect(() => {
    if (!activeId || !myId) return;
    const selfId = myId;
    const handle = subscribeToTyping(activeId, selfId, ({ user_id, typing }) => {
      if (user_id === selfId) return;
      updateTyper(user_id, typing);
    });
    typingHandle.current = handle;
    return () => {
      handle.sendTyping(false);
      handle.unsubscribe();
      typingHandle.current = null;
      typingActive.current = false;
      if (typingStopTimer.current) {
        clearTimeout(typingStopTimer.current);
        typingStopTimer.current = null;
      }
      for (const t of typingTimers.current.values()) clearTimeout(t);
      typingTimers.current.clear();
      setTypingIds([]);
    };
  }, [activeId, myId, updateTyper]);

  const loadMembers = useCallback(async () => {
    if (!activeId) return;
    try {
      const ids = await listGroupMembers(activeId);
      setMembers(ids);
      const profiles = await getProfilesByIds(ids).catch(() => []);
      const map: Record<string, string> = {};
      for (const p of profiles) map[p.user_id] = p.display_name;
      setMemberNames(map);
    } catch (err) {
      toast(errMessage(err, 'Could not load members.'));
    }
  }, [activeId, toast]);

  useEffect(() => {
    if (infoOpen && active?.conversation.kind === 'group') void loadMembers();
  }, [infoOpen, active, loadMembers]);

  /* Group threads need member names up front so reply quotes show who wrote
     the original — loaded once per conversation (the info modal refreshes). */
  const membersFor = useRef<string | null>(null);
  useEffect(() => {
    if (active?.conversation.kind === 'group' && activeId && membersFor.current !== activeId) {
      membersFor.current = activeId;
      void loadMembers();
    }
  }, [active, activeId, loadMembers]);

  /* Fetch quoted parents that scrolled out of the loaded page. Attempted ids
     are remembered so missing/deleted parents are not refetched forever. */
  useEffect(() => {
    if (!activeId) return;
    const missing = [
      ...new Set(
        messages
          .map((m) => m.reply_to_message_id ?? null)
          .filter((id): id is string => !!id),
      ),
    ].filter(
      (id) =>
        !attemptedParents.current.has(id) &&
        !messages.some((m) => m.id === id) &&
        !quotedById[id],
    );
    if (missing.length === 0) return;
    for (const id of missing) attemptedParents.current.add(id);
    getMessagesByIds(missing)
      .then((found) => {
        setQuotedById((prev) => {
          const next = { ...prev };
          for (const m of found) next[m.id] = m;
          return next;
        });
      })
      .catch(() => {});
  }, [activeId, messages, quotedById]);

  if (!loading && !user) return <Redirect href="/(auth)/login" />;
  if (loading) {
    return (
      <Screen scroll={false}>
        <LoadingView />
      </Screen>
    );
  }

  const back = () => {
    setActiveId(null);
    setReplyTo(null);
    router.setParams({ conversation: undefined });
    void reloadInbox();
  };

  const sendTypingStop = () => {
    if (typingStopTimer.current) {
      clearTimeout(typingStopTimer.current);
      typingStopTimer.current = null;
    }
    if (typingActive.current) {
      typingActive.current = false;
      typingHandle.current?.sendTyping(false);
    }
  };

  const onDraftChange = (text: string) => {
    setDraft(text);
    const handle = typingHandle.current;
    if (!handle) return;
    if (typingStopTimer.current) {
      clearTimeout(typingStopTimer.current);
      typingStopTimer.current = null;
    }
    if (!text.trim()) {
      if (typingActive.current) {
        typingActive.current = false;
        handle.sendTyping(false);
      }
      return;
    }
    // One "typing" ping per burst, refreshed while they keep typing; the
    // stop signal follows 3s after the last keystroke.
    const now = Date.now();
    if (!typingActive.current || now - typingSentAt.current > 2500) {
      typingActive.current = true;
      typingSentAt.current = now;
      handle.sendTyping(true);
    }
    typingStopTimer.current = setTimeout(() => {
      typingActive.current = false;
      typingStopTimer.current = null;
      handle.sendTyping(false);
    }, 3000);
  };

  const send = async () => {
    if (!activeId || !draft.trim() || sending) return;
    setSending(true);
    try {
      await sendMessage({
        conversation_id: activeId,
        content: draft.trim(),
        reply_to_message_id: replyTo?.id ?? null,
      });
      setDraft('');
      setReplyTo(null);
      sendTypingStop();
    } catch (err) {
      toast(errMessage(err, 'Could not send that message.'));
    } finally {
      setSending(false);
    }
  };

  const sendLike = async () => {
    if (!activeId || sending) return;
    setSending(true);
    try {
      await sendMessage({ conversation_id: activeId, content: '❤️' });
      sendTypingStop();
    } catch (err) {
      toast(errMessage(err, 'Could not send that like.'));
    } finally {
      setSending(false);
    }
  };

  const attach = async () => {
    if (!activeId) return;
    try {
      const picked = await pickImageFromLibrary();
      if (!picked) return;
      const uploaded = await uploadChatAttachment(picked);
      await sendMessage({
        conversation_id: activeId,
        attachment_path: uploaded.path,
        reply_to_message_id: replyTo?.id ?? null,
      });
      setReplyTo(null);
    } catch (err) {
      toast(errMessage(err, 'Could not send that photo.'));
    }
  };

  const saveEdit = async () => {
    if (!editingId || !editText.trim()) return;
    try {
      const updated = await editMessage(editingId, editText.trim());
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setEditingId(null);
    } catch (err) {
      toast(errMessage(err, 'Could not edit that message.'));
    }
  };

  const remove = (m: Message) => {
    setConfirmMessage(m);
  };

  const doRemove = async (m: Message) => {
    try {
      await deleteMessage(m.id);
      setMessages((prev) => prev.filter((x) => x.id !== m.id));
    } catch (err) {
      toast(errMessage(err, 'Could not delete that message.'));
    }
  };

  const react = async (messageId: string, emoji: string) => {
    try {
      await toggleReaction(messageId, emoji);
      setReactions(await listReactions(messages.map((m) => m.id)));
      setReactFor(null);
    } catch (err) {
      toast(errMessage(err, 'Could not update that reaction.'));
    }
  };

  const removeMyEmoji = async (messageId: string) => {
    try {
      await removeMyReaction(messageId);
      setReactions(await listReactions(messages.map((m) => m.id)));
      setReactionsFor(null);
    } catch (err) {
      toast(errMessage(err, 'Could not remove that reaction.'));
    }
  };

  const runSearch = async () => {
    if (!activeId || !query.trim()) return;
    setSearching(true);
    try {
      setSearchHits(await searchMessages(activeId, query.trim()));
    } catch (err) {
      toast(errMessage(err, 'Could not search messages.'));
    } finally {
      setSearching(false);
    }
  };

  const checkScam = async () => {
    const lastPeer = [...messages].reverse().find((m) => user && m.sender_id !== user.id && !m.deleted_at && m.content);
    if (!lastPeer) {
      toast('No incoming messages to check yet');
      return;
    }
    const identity = shieldIdentity(user ? { id: user.id, name: user.name, email: user.email, emailConfirmed: user.emailConfirmed } : null);
    if (!identity) return;
    setCheckingScam(true);
    try {
      const res = await scamCheck(identity, lastPeer.content);
      setWarnings(res.warnings);
      if (res.warnings.length === 0) toast('No scam signals in their latest message');
    } catch (err) {
      toast(errMessage(err, 'Scam check is unavailable.'));
    } finally {
      setCheckingScam(false);
    }
  };

  const makeGroup = async () => {
    try {
      const id = await createGroup(
        affKind && affName.trim() ? { kind: affKind, name: affName.trim() } : null,
        groupTitleInput.trim() || undefined,
      );
      setGroupOpen(false);
      setGroupTitleInput('');
      setAffKind(null);
      setAffName('');
      toast('Group created');
      await reloadInbox();
      openConversation(id);
    } catch (err) {
      toast(errMessage(err, 'Could not create that group.'));
    }
  };

  const openGroupSheet = async () => {
    setGroupOpen(true);
    try {
      const [schools, places] = await Promise.all([listMySchools(), listMyLocations()]);
      setMyAffs([
        ...schools.map((s) => ({ kind: 'school' as const, name: s.school_name })),
        ...places.map((p) => ({ kind: 'place' as const, name: p.place_name })),
      ]);
    } catch {
      setMyAffs([]);
    }
  };

  const loadMates = async (kind: AffiliationKind, name: string) => {
    try {
      setMates(await listAffiliationMates(kind, name));
    } catch (err) {
      toast(errMessage(err, 'Could not load people for that group.'));
    }
  };

  /* ----- thread view ----- */
  if (activeId && active) {
    const peerName =
      active.conversation.kind === 'group' ? groupTitle(active) : (active.peerProfile?.display_name ?? 'Chat');
    const lastOwn = [...messages].reverse().find((m) => user && m.sender_id === user.id);
    const peerSeen =
      lastOwn &&
      reads.some((r) => (!user || r.user_id !== user.id) && r.last_read_at >= lastOwn.created_at);
    const isGroupThread = active.conversation.kind === 'group';
    const typingNames = typingIds.map((id) =>
      isGroupThread ? (memberNames[id] ?? 'Someone') : peerName,
    );
    const groupTypingLabel =
      typingNames.length === 1
        ? `${typingNames[0]} is typing`
        : typingNames.length === 2
          ? `${typingNames[0]} and ${typingNames[1]} are typing`
          : `${typingNames[0]}, ${typingNames[1]} +${typingNames.length - 2} are typing`;
    const headerTyping =
      typingIds.length === 0 ? null : isGroupThread ? `${groupTypingLabel}…` : 'typing…';
    // One row per person: legacy rows may still hold several reactions
    // from one user (stacking predates the single-pick rule).
    const reactionRows: ReactionRow[] = [];
    if (reactionsFor) {
      const seen = new Set<string>();
      for (const r of reactions) {
        if (r.message_id !== reactionsFor || seen.has(r.user_id)) continue;
        seen.add(r.user_id);
        const mine = user != null && r.user_id === user.id;
        reactionRows.push({
          userId: r.user_id,
          name: mine
            ? 'You'
            : isGroupThread
              ? (memberNames[r.user_id] ?? 'Someone')
              : peerName,
          emoji: r.emoji,
          mine,
        });
      }
    }
    return (
      <Screen scroll={false}>
        <View style={[styles.chatHeader, { borderBottomColor: colors.line }]}>
          <Pressable
            onPress={back}
            accessibilityLabel="Back to messages"
            hitSlop={8}
            style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}
          >
            <ChevronLeft size={28} color={colors.text} />
          </Pressable>
          <Pressable onPress={() => setInfoOpen(true)} style={styles.chatHeaderPeer}>
            <Avatar
              name={peerName}
              size={40}
              uri={
                active.conversation.kind === 'group'
                  ? undefined
                  : (peerAvatars[active.peerId] ?? undefined)
              }
            />
            <View style={styles.chatHeaderText}>
              <Text
                numberOfLines={1}
                style={[styles.chatHeaderName, { color: colors.text, fontFamily: fonts.bodyBold }]}
              >
                {peerName}
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.chatHeaderSub, { color: colors.textFaint, fontFamily: fonts.body }]}
              >
                {headerTyping ??
                  (active.conversation.kind !== 'group' && active.peerProfile
                    ? [active.peerProfile.hometown, active.peerProfile.nickname]
                        .filter(Boolean)
                        .join(' · ') || 'Chat'
                    : `${active.memberIds.length} members`)}
              </Text>
            </View>
          </Pressable>
          <Pressable
            onPress={() => setInfoOpen(true)}
            accessibilityLabel="Conversation info"
            hitSlop={8}
            style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}
          >
            <InfoIcon size={24} color={colors.text} />
          </Pressable>
        </View>

        <SearchBox
          value={query}
          onChangeText={setQuery}
          placeholder="Search this conversation…"
          onSubmit={runSearch}
        />
        {searchHits.length > 0 && (
          <Card>
            <H2>{searchHits.length} result{searchHits.length === 1 ? '' : 's'}</H2>
            {searchHits.map((m) => (
              <Muted key={m.id}>
                {timeAgo(m.created_at)} — {m.content.slice(0, 120)}
              </Muted>
            ))}
            <Btn title="Clear" onPress={() => { setSearchHits([]); setQuery(''); }} variant="ghost" />
          </Card>
        )}

        <Btn
          title="Check latest message for scams"
          onPress={checkScam}
          busy={checkingScam}
          variant="outline"
          size="sm"
          icon={ShieldCheck}
        />
        {warnings && warnings.length > 0 && (
          <Card>
            <H2>⚠ Possible scam signals</H2>
            {warnings.map((w) => (
              <View key={w.code} style={{ gap: 2 }}>
                <P style={{ fontWeight: '700' }}>{w.title}</P>
                <Muted>{w.detail}</Muted>
              </View>
            ))}
          </Card>
        )}

        {loadingThread && messages.length === 0 ? (
          <LoadingView label="Loading messages…" />
        ) : (
          <ScrollView style={styles.thread} contentContainerStyle={styles.threadContent}>
            {hasMore && (
              <Btn
                title="Load older"
                onPress={() => {
                  const first = messages[0];
                  if (first) void loadThread(activeId, { at: first.created_at, id: first.id });
                }}
                variant="ghost"
              />
            )}
            {messages
              .filter((m) => !m.deleted_at)
              .map((m) => {
                const mine = user != null && m.sender_id === user.id;
                const reacts = reactions.filter((r) => r.message_id === m.id);
                const photoUrl = m.message_type === 'image' && attachUrls[m.id] ? attachUrls[m.id] : null;
                const parentId = m.reply_to_message_id ?? null;
                const parent = parentId
                  ? (messages.find((x) => x.id === parentId) ?? quotedById[parentId] ?? null)
                  : null;
                const parentName = !parent
                  ? null
                  : parent.sender_id === user?.id
                    ? 'You'
                    : active.conversation.kind === 'group'
                      ? (memberNames[parent.sender_id] ?? 'Someone')
                      : peerName;
                const parentSnippet =
                  !parent || parent.deleted_at
                    ? 'Original message unavailable'
                    : parent.content || '📷 Photo';
                const quote = parentId ? (
                  <View
                    style={[
                      styles.quote,
                      mine
                        ? styles.quoteMine
                        : { backgroundColor: colors.field, borderLeftColor: colors.primary },
                    ]}
                  >
                    {parentName ? (
                      <Text
                        style={[
                          styles.quoteName,
                          { color: mine ? '#fff' : colors.primary, fontFamily: fonts.bodyBold },
                        ]}
                      >
                        {parentName}
                      </Text>
                    ) : null}
                    <Text
                      numberOfLines={2}
                      style={[
                        styles.quoteText,
                        {
                          color: mine ? 'rgba(255,255,255,0.9)' : colors.textFaint,
                          fontFamily: fonts.body,
                        },
                      ]}
                    >
                      {parentSnippet}
                    </Text>
                  </View>
                ) : null;
                return (
                  <ReplySwipeable key={m.id} mine={mine} onReply={() => setReplyTo(m)}>
                    <Pressable
                      onLongPress={() => setSheetFor(m)}
                      style={[styles.messageWrap, mine ? styles.messageMine : styles.messageTheirs]}
                    >
                      {photoUrl && !m.content ? (
                        <>
                          {quote}
                          <Image source={{ uri: photoUrl }} style={styles.chatImage} />
                        </>
                      ) : mine ? (
                        <LinearGradient
                          colors={['#7B2FF7', '#0095F6']}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={[styles.bubble, styles.bubbleMine]}
                        >
                          {quote}
                          {photoUrl ? (
                            <Image source={{ uri: photoUrl }} style={styles.chatImageInBubble} />
                          ) : null}
                          {m.content ? <P style={styles.bubbleMineText}>{m.content}</P> : null}
                        </LinearGradient>
                      ) : (
                        <View
                          style={[
                            styles.bubble,
                            styles.bubbleTheirs,
                            { backgroundColor: colors.surfaceTint },
                          ]}
                        >
                          {quote}
                          {photoUrl ? (
                            <Image source={{ uri: photoUrl }} style={styles.chatImageInBubble} />
                          ) : null}
                          {m.content ? <P>{m.content}</P> : null}
                        </View>
                      )}
                      <Text
                        style={[
                          styles.bubbleTime,
                          { color: colors.textFaint, fontFamily: fonts.body },
                        ]}
                      >
                        {timeAgo(m.created_at)}
                        {m.edited_at ? ' · edited' : ''}
                      </Text>
                      {reacts.length > 0 && (
                        <Pressable
                          onPress={() => setReactionsFor(m.id)}
                          accessibilityRole="button"
                          accessibilityLabel="View reactions"
                          style={({ pressed }) => [
                            styles.reactPill,
                            { backgroundColor: colors.surface, borderColor: colors.line },
                            { opacity: pressed ? 0.7 : 1 },
                          ]}
                        >
                          <Text style={styles.reactPillText}>
                            {[...new Set(reacts.map((r) => r.emoji))]
                              .map((e) => `${e} ${reacts.filter((r) => r.emoji === e).length}`)
                              .join('  ')}
                          </Text>
                        </Pressable>
                      )}
                    </Pressable>
                  </ReplySwipeable>
                );
              })}
            {typingIds.length > 0 && (
              <View style={[styles.messageWrap, styles.messageTheirs]}>
                <TypingIndicator
                  label={isGroupThread ? groupTypingLabel : undefined}
                />
              </View>
            )}
            {peerSeen && <Muted>Seen ✓✓</Muted>}
          </ScrollView>
        )}

        {!editingId && replyTo && (
          <View
            style={[
              styles.replyBar,
              { borderColor: colors.line, backgroundColor: colors.field },
            ]}
          >
            <View style={styles.replyBarText}>
              <Text
                style={[
                  styles.replyBarName,
                  { color: colors.primary, fontFamily: fonts.bodyBold },
                ]}
              >
                Replying to{' '}
                {replyTo.sender_id === user?.id
                  ? 'yourself'
                  : active.conversation.kind === 'group'
                    ? (memberNames[replyTo.sender_id] ?? 'them')
                    : peerName}
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.replyBarSnippet,
                  { color: colors.textFaint, fontFamily: fonts.body },
                ]}
              >
                {replyTo.content || '📷 Photo'}
              </Text>
            </View>
            <Pressable
              onPress={() => setReplyTo(null)}
              accessibilityLabel="Cancel reply"
              hitSlop={8}
              style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}
            >
              <X size={20} color={colors.textFaint} />
            </Pressable>
          </View>
        )}

        {editingId ? (
          <Card>
            <H2>Edit message</H2>
            <Field label="" value={editText} onChangeText={setEditText} multiline />
            <Row>
              <Btn title="Save" onPress={saveEdit} />
              <Btn title="Cancel" onPress={() => setEditingId(null)} variant="ghost" />
            </Row>
          </Card>
        ) : (
          <View style={styles.composer}>
            <Pressable
              onPress={attach}
              accessibilityLabel="Send a photo"
              style={({ pressed }) => [
                styles.iconButton,
                {
                  borderColor: colors.line,
                  backgroundColor: colors.field,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <ImagePlus size={22} color={colors.text} />
            </Pressable>
            <TextInput
              value={draft}
              onChangeText={onDraftChange}
              placeholder="Message…"
              placeholderTextColor={colors.textFaint}
              style={[
                styles.draft,
                {
                  borderColor: colors.line,
                  backgroundColor: colors.field,
                  color: colors.text,
                  fontFamily: fonts.body,
                },
              ]}
              multiline
            />
            {draft.trim() ? (
              <Pressable
                onPress={send}
                disabled={sending}
                accessibilityLabel="Send message"
                style={({ pressed }) => [
                  styles.iconButton,
                  styles.sendButton,
                  {
                    backgroundColor: '#0095F6',
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                {sending ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Send size={20} color="#fff" />
                )}
              </Pressable>
            ) : (
              <Pressable
                onPress={sendLike}
                disabled={sending}
                accessibilityLabel="Send a like"
                style={({ pressed }) => [
                  styles.iconButton,
                  styles.likeButton,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                {sending ? (
                  <ActivityIndicator size="small" color={colors.text} />
                ) : (
                  <Heart size={26} color={colors.text} />
                )}
              </Pressable>
            )}
          </View>
        )}

        <ActionSheetDialog
          visible={sheetFor !== null}
          title="Message"
          message={sheetFor?.content || 'Photo'}
          actions={
            sheetFor == null
              ? []
              : user && sheetFor.sender_id === user.id
                ? [
                    { label: 'Reply', onPress: () => setReplyTo(sheetFor) },
                    ...(sheetFor.message_type === 'text'
                      ? [
                          {
                            label: 'Edit',
                            onPress: () => {
                              setEditingId(sheetFor.id);
                              setEditText(sheetFor.content);
                            },
                          },
                        ]
                      : []),
                    { label: 'Delete', danger: true, onPress: () => remove(sheetFor) },
                    { label: 'React', onPress: () => setReactFor(sheetFor.id) },
                  ]
                : [
                    { label: 'Reply', onPress: () => setReplyTo(sheetFor) },
                    { label: 'React', onPress: () => setReactFor(sheetFor.id) },
                    {
                      label: 'Report',
                      danger: true,
                      onPress: () =>
                        setReport({ type: 'message', id: sheetFor.id, name: 'message' }),
                    },
                  ]
          }
          onCancel={() => setSheetFor(null)}
        />
        <ConfirmDialog
          visible={confirmMessage !== null}
          title="Delete this message?"
          message="It disappears for everyone."
          confirmLabel="Delete"
          danger
          onConfirm={() => {
            const m = confirmMessage;
            setConfirmMessage(null);
            if (m) void doRemove(m);
          }}
          onCancel={() => setConfirmMessage(null)}
        />
        <ReactionPicker
          visible={reactFor !== null}
          onPick={(e) => reactFor && react(reactFor, e)}
          onClose={() => setReactFor(null)}
        />
        <ReactionListModal
          visible={reactionsFor !== null}
          items={reactionRows}
          onRemove={() => reactionsFor && removeMyEmoji(reactionsFor)}
          onClose={() => setReactionsFor(null)}
        />

        <Modal visible={infoOpen} transparent animationType="fade" onRequestClose={() => setInfoOpen(false)}>
          <View style={styles.backdrop}>
            <Card>
              <H2>{peerName}</H2>
              {active.conversation.kind === 'group' ? (
                <>
                  <Muted>Affiliation: {active.conversation.affiliation_name ?? 'custom group'}</Muted>
                  <Field label="Rename group" value={rename} onChangeText={setRename} placeholder={groupTitle(active)} />
                  <Btn
                    title="Rename"
                    onPress={async () => {
                      if (!rename.trim()) return;
                      try {
                        await renameGroup(activeId, rename.trim());
                        setRename('');
                        toast('Group renamed');
                        void reloadInbox();
                      } catch (err) {
                        toast(errMessage(err, 'Could not rename that group.'));
                      }
                    }}
                    disabled={!rename.trim()}
                    variant="ghost"
                  />
                  <H2>Members ({members.length})</H2>
                  {members.map((mid) => (
                    <Row key={mid}>
                      <Avatar name={memberNames[mid] ?? '?'} size={32} />
                      <P style={{ flex: 1 }}>{memberNames[mid] ?? mid.slice(0, 8)}</P>
                      {user && mid !== user.id && (
                        <Btn
                          title="Remove"
                          onPress={async () => {
                            try {
                              await removeGroupMember(activeId, mid);
                              void loadMembers();
                            } catch (err) {
                              toast(errMessage(err, 'Could not remove them.'));
                            }
                          }}
                          variant="ghost"
                        />
                      )}
                    </Row>
                  ))}
                  {active.conversation.affiliation_type && active.conversation.affiliation_name && (
                    <>
                      <Btn
                        title="Find schoolmates to add"
                        onPress={() =>
                          loadMates(
                            active.conversation.affiliation_type as AffiliationKind,
                            active.conversation.affiliation_name as string,
                          )
                        }
                        variant="ghost"
                      />
                      {mates.map((mate) => (
                        <Row key={mate.user_id}>
                          <P style={{ flex: 1 }}>{mate.display_name}</P>
                          <Btn
                            title="Add"
                            onPress={async () => {
                              try {
                                await addGroupMember(activeId, mate.user_id);
                                toast(`Added ${mate.display_name}`);
                                void loadMembers();
                              } catch (err) {
                                toast(errMessage(err, 'Could not add them.'));
                              }
                            }}
                            variant="ghost"
                          />
                        </Row>
                      ))}
                    </>
                  )}
                  <Row>
                    <Btn
                      title="Leave group"
                      onPress={async () => {
                        try {
                          await leaveGroup(activeId);
                          setInfoOpen(false);
                          back();
                        } catch (err) {
                          toast(errMessage(err, 'Could not leave that group.'));
                        }
                      }}
                      variant="danger"
                    />
                    <Btn
                      title="Delete group"
                      onPress={async () => {
                        try {
                          await deleteGroup(activeId);
                          setInfoOpen(false);
                          back();
                        } catch (err) {
                          toast(errMessage(err, 'Could not delete that group.'));
                        }
                      }}
                      variant="danger"
                    />
                  </Row>
                </>
              ) : (
                <>
                  <Muted>
                    {active.peerProfile?.bio || 'No bio yet.'}
                  </Muted>
                  <PeerConnection peerId={active.peerId} />
                </>
              )}
              <Btn title="Close" onPress={() => setInfoOpen(false)} variant="ghost" />
            </Card>
          </View>
        </Modal>

        <ReportDialog target={report} onClose={() => setReport(null)} onFiled={() => toast('Report filed — thank you')} />
      </Screen>
    );
  }

  /* ----- inbox view ----- */
  return (
    <Screen>
      <PageHead title="Messages" sub="Private chats with your connections." />
      <Btn title="New group" onPress={openGroupSheet} variant="outline" size="sm" icon={Plus} />
      {loadingList ? (
        <LoadingView label="Loading conversations…" />
      ) : previews.length === 0 ? (
        <EmptyState
          title="No conversations yet"
          detail="Connect with someone, then message them from Connections."
        />
      ) : (
        previews.map((p) => {
          const name =
            p.conversation.kind === 'group' ? groupTitle(p) : (p.peerProfile?.display_name ?? 'Chat');
          return (
            <SwipeAnimation
              key={p.conversation.id}
              onArchive={() => setConfirmArchive(p)}
              onDelete={() => setConfirmDelete(p)}
            >
              <Pressable
                onPress={() => openConversation(p.conversation.id)}
                style={{ flex: 1 }}
              >
                <Card>
                  <Row>
                    <Avatar
                      name={name}
                      uri={
                        p.conversation.kind === 'group'
                          ? undefined
                          : (peerAvatars[p.peerId] ?? undefined)
                      }
                    />
                    <View style={{ flex: 1 }}>
                      <P style={{ fontWeight: '700' }}>{name}</P>
                      <Muted numberOfLines={1}>
                        {p.lastMessage
                          ? `${p.lastMessage.message_type === 'image' ? '📷 Photo' : p.lastMessage.content.slice(0, 80)} · ${timeAgo(p.lastMessage.created_at)}`
                          : 'No messages yet'}
                      </Muted>
                    </View>
                    {p.unreadCount > 0 && <Chip label={`${p.unreadCount}`} />}
                  </Row>
                </Card>
              </Pressable>
            </SwipeAnimation>
          );
        })
      )}

      <ConfirmDialog
        visible={confirmArchive !== null}
        title="Archive this conversation?"
        message={
          confirmArchive
            ? `“${rowName(confirmArchive)}” will hide until they message you again.`
            : ''
        }
        confirmLabel="Archive"
        onConfirm={() => {
          const p = confirmArchive;
          setConfirmArchive(null);
          if (p) void doArchive(p);
        }}
        onCancel={() => setConfirmArchive(null)}
      />
      <ConfirmDialog
        visible={confirmDelete !== null}
        title={confirmDelete?.conversation.kind === 'group' ? 'Leave this group?' : 'Delete this conversation?'}
        message={
          confirmDelete == null
            ? ''
            : confirmDelete.conversation.kind === 'group'
              ? `You will leave “${rowName(confirmDelete)}”.`
              : `“${rowName(confirmDelete)}” will disappear from your inbox. They keep their history.`
        }
        confirmLabel={confirmDelete?.conversation.kind === 'group' ? 'Leave' : 'Delete'}
        danger
        onConfirm={() => {
          const p = confirmDelete;
          setConfirmDelete(null);
          if (p) void doDelete(p);
        }}
        onCancel={() => setConfirmDelete(null)}
      />

      <Modal visible={groupOpen} transparent animationType="fade" onRequestClose={() => setGroupOpen(false)}>
        <View style={styles.backdrop}>
          <Card>
            <H2>New group</H2>
            <Field label="Group title (optional)" value={groupTitleInput} onChangeText={setGroupTitleInput} placeholder="e.g. Maplewood '98 crew" />
            <Muted>Attach to one of your schools or places to find mates to add:</Muted>
            {myAffs.map((a) => (
              <Pressable
                key={`${a.kind}-${a.name}`}
                onPress={() => {
                  setAffKind(a.kind);
                  setAffName(a.name);
                }}
              >
                <Chip label={`${affKind === a.kind && affName === a.name ? '✓ ' : ''}${a.name} (${a.kind})`} />
              </Pressable>
            ))}
            <Btn title="Create group" onPress={makeGroup} />
            <Btn title="Cancel" onPress={() => setGroupOpen(false)} variant="ghost" />
          </Card>
        </View>
      </Modal>
    </Screen>
  );
}

function PeerConnection({ peerId }: { peerId: string }) {
  const [status, setStatus] = useState('Checking connection…');
  useEffect(() => {
    if (!peerId) {
      setStatus('No direct peer.');
      return;
    }
    getConnectionWith(peerId)
      .then((c) => setStatus(c ? `Connected since ${timeAgo(c.created_at)}` : 'Not connected.'))
      .catch(() => setStatus('Could not check connection.'));
  }, [peerId]);
  return <Muted>{status}</Muted>;
}

const styles = StyleSheet.create({
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingBottom: 10,
    borderBottomWidth: 1,
  },
  chatHeaderPeer: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  chatHeaderText: { flex: 1 },
  chatHeaderName: { fontSize: 17 },
  chatHeaderSub: { fontSize: 13 },
  thread: { flex: 1 },
  threadContent: { gap: 8, paddingVertical: 8 },
  messageWrap: { maxWidth: '100%', gap: 2 },
  messageMine: { alignItems: 'flex-end' },
  messageTheirs: { alignItems: 'flex-start' },
  bubble: { borderRadius: 22, paddingVertical: 8, paddingHorizontal: 14, gap: 6, overflow: 'hidden' },
  bubbleMine: { borderBottomRightRadius: 4 },
  bubbleTheirs: { borderBottomLeftRadius: 4 },
  bubbleMineText: { color: '#fff' },
  bubbleTime: { fontSize: 11, paddingHorizontal: 8 },
  quote: {
    borderLeftWidth: 3,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    gap: 2,
  },
  quoteMine: { backgroundColor: 'rgba(255,255,255,0.22)', borderLeftColor: '#fff' },
  quoteName: { fontSize: 12 },
  quoteText: { fontSize: 13 },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  replyBarText: { flex: 1, gap: 1 },
  replyBarName: { fontSize: 12 },
  replyBarSnippet: { fontSize: 13 },
  reactPill: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 2,
    paddingHorizontal: 8,
    marginHorizontal: 8,
  },
  reactPillText: { fontSize: 13 },
  chatImage: { width: 220, height: 160, borderRadius: 18 },
  chatImageInBubble: { width: 200, height: 140, borderRadius: 14 },
  draft: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#e2def2',
    borderRadius: 22,
    paddingVertical: 10,
    paddingHorizontal: 16,
    fontSize: 15,
    minHeight: 44,
    maxHeight: 100,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingTop: 8,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  sendButton: {
    borderWidth: 0,
  },
  likeButton: {
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 16 },
});
