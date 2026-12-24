/* Community details (native). Members, member memories, join/leave —
   same capabilities as web CommunityDetails. */

import { useCallback, useState } from 'react';
import { Redirect, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../../src/context/useAuth';
import { useToast } from '../../../src/context/ToastContext';
import {
  formatMemberCount,
  getCommunity,
  getMemberCounts,
  joinCommunity,
  leaveCommunity,
  listCommunityMembers,
  listMemberMemories,
  listMyCommunityIds,
} from '../../../src/lib/communities';
import type { Community } from '../../../src/lib/communities';
import { getProfilesByIds } from '../../../src/lib/db';
import type { Memory } from '../../../src/lib/db';
import { PostCard } from '../../../src/components/PostCard';
import { UserMinus, UserPlus } from 'lucide-react-native';
import {
  Avatar,
  Btn,
  Card,
  EmptyState,
  ErrorText,
  H2,
  LoadingView,
  Muted,
  P,
  PageHead,
  Row,
  Screen,
  errMessage,
  formatDate,
} from '../../../src/components/ui';
import { MemoryArt } from '../../../src/components/MemoryArt';

export default function CommunityDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, loading } = useAuth();
  const { toast } = useToast();

  const [community, setCommunity] = useState<Community | null>(null);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [memberCount, setMemberCount] = useState(0);
  const [joined, setJoined] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});
  const [memories, setMemories] = useState<Memory[]>([]);
  const [loadingPage, setLoadingPage] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!id) return;
    setError('');
    try {
      const row = await getCommunity(id);
      setCommunity(row);
      if (!row) return;
      const [counts, myIds, members] = await Promise.all([
        getMemberCounts([id]).catch(() => ({} as Record<string, number>)),
        listMyCommunityIds([id]).catch(() => new Set<string>()),
        listCommunityMembers(id).catch(() => []),
      ]);
      setMemberCount(counts[id] ?? 0);
      setJoined(myIds.has(id));
      const ids = members.map((m) => m.user_id);
      setMemberIds(ids);
      const [profiles, shared] = await Promise.all([
        ids.length > 0 ? getProfilesByIds(ids).catch(() => []) : Promise.resolve([]),
        listMemberMemories(ids).catch(() => [] as Memory[]),
      ]);
      const map: Record<string, string> = {};
      for (const p of profiles) map[p.user_id] = p.display_name;
      setNames(map);
      setMemories(shared);
    } catch (err) {
      setError(errMessage(err, 'Could not load that community.'));
    } finally {
      setLoadingPage(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      setLoadingPage(true);
      void reload();
    }, [user, reload]),
  );

  if (!loading && !user) return <Redirect href="/(auth)/login" />;
  if (loading || loadingPage) {
    return (
      <Screen scroll={false}>
        <LoadingView />
      </Screen>
    );
  }

  const toggleMembership = async () => {
    if (!community) return;
    setBusy(true);
    try {
      if (joined) await leaveCommunity(community.id);
      else await joinCommunity(community.id);
      setJoined(!joined);
      setMemberCount((c) => Math.max(0, c + (joined ? -1 : 1)));
      toast(joined ? `Left ${community.name}` : `Joined ${community.name}`);
      void reload();
    } catch (err) {
      toast(errMessage(err, 'Could not update your membership.'));
    } finally {
      setBusy(false);
    }
  };

  if (!community) {
    return (
      <Screen>
        <ErrorText message={error} />
        <EmptyState title="Community not found" detail="It may have been removed." />
      </Screen>
    );
  }

  return (
    <Screen>
      <MemoryArt
        seed={community.image_seed || community.id}
        label={`${formatMemberCount(memberCount)} · since ${formatDate(community.created_at)}`}
        height={150}
      />
      <PageHead title={community.name} sub={community.description || undefined} />
      <Btn
        title={joined ? 'Leave community' : 'Join community'}
        onPress={toggleMembership}
        busy={busy}
        variant={joined ? 'outline' : 'primary'}
        icon={joined ? UserMinus : UserPlus}
        block
      />
      <ErrorText message={error} />

      <H2>Members</H2>
      {memberIds.length === 0 ? (
        <Muted>{joined ? 'Just you so far.' : 'Join to see who is here.'}</Muted>
      ) : (
        memberIds.map((mid) => (
          <Card key={mid}>
            <Row>
              <Avatar name={names[mid] ?? '?'} />
              <P style={{ fontWeight: '700' }}>{names[mid] ?? 'Member'}</P>
            </Row>
          </Card>
        ))
      )}

      <H2>Recent shared memories</H2>
      {memories.length === 0 ? (
        <Muted>No shared memories from members yet.</Muted>
      ) : (
        memories.map((m) => (
          <PostCard key={m.id} memory={m} authorName={names[m.author_id] ?? 'Member'} />
        ))
      )}
    </Screen>
  );
}
