/* Communities (native). Browse, create, join, and leave childhood
   communities — same capabilities as web Communities. */

import { useCallback, useState } from 'react';
import { Link, Redirect, useFocusEffect } from 'expo-router';
import { useAuth } from '../../src/context/useAuth';
import { useToast } from '../../src/context/ToastContext';
import {
  createCommunity,
  formatMemberCount,
  getMemberCounts,
  joinCommunity,
  leaveCommunity,
  listCommunities,
  listMyCommunityIds,
} from '../../src/lib/communities';
import type { Community } from '../../src/lib/communities';
import { ArrowRight, Plus } from 'lucide-react-native';
import {
  Btn,
  Card,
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
  errMessage,
} from '../../src/components/ui';
import { MemoryArt } from '../../src/components/MemoryArt';

export default function Communities() {
  const { user, loading } = useAuth();
  const { toast } = useToast();

  const [communities, setCommunities] = useState<Community[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [mine, setMine] = useState<Set<string>>(new Set());
  const [loadingList, setLoadingList] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  const reload = useCallback(async () => {
    setError('');
    try {
      const rows = await listCommunities();
      setCommunities(rows);
      const ids = rows.map((c) => c.id);
      const [memberCounts, myIds] = await Promise.all([
        getMemberCounts(ids).catch(() => ({} as Record<string, number>)),
        listMyCommunityIds(ids).catch(() => new Set<string>()),
      ]);
      setCounts(memberCounts);
      setMine(myIds);
    } catch (err) {
      setError(errMessage(err, 'Could not load communities.'));
    } finally {
      setLoadingList(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      setLoadingList(true);
      void reload();
    }, [user, reload]),
  );

  if (!loading && !user) return <Redirect href="/(auth)/login" />;
  if (loading) {
    return (
      <Screen scroll={false}>
        <LoadingView />
      </Screen>
    );
  }

  const toggleMembership = async (community: Community) => {
    const joined = mine.has(community.id);
    setBusy(community.id);
    try {
      if (joined) await leaveCommunity(community.id);
      else await joinCommunity(community.id);
      setMine((prev) => {
        const next = new Set(prev);
        if (joined) next.delete(community.id);
        else next.add(community.id);
        return next;
      });
      setCounts((prev) => ({
        ...prev,
        [community.id]: Math.max(0, (prev[community.id] ?? 0) + (joined ? -1 : 1)),
      }));
      toast(joined ? `Left ${community.name}` : `Joined ${community.name}`);
    } catch (err) {
      toast(errMessage(err, joined ? 'Could not leave that community.' : 'Could not join that community.'));
    } finally {
      setBusy(null);
    }
  };

  const create = async () => {
    if (!name.trim()) return;
    setCreating(true);
    try {
      const community = await createCommunity({ name: name.trim(), description: description.trim() });
      setCommunities((prev) => [community, ...prev]);
      setName('');
      setDescription('');
      toast(`Created ${community.name}`);
      void reload();
    } catch (err) {
      toast(errMessage(err, 'Could not create that community.'));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Screen>
      <PageHead title="Communities" sub="Schools, neighborhoods, and eras — join the ones you belong to." />

      <Card>
        <H2>Start a community</H2>
        <Field label="Name" value={name} onChangeText={setName} placeholder="e.g. Maplewood Elementary '98" />
        <Field
          label="Description (optional)"
          value={description}
          onChangeText={setDescription}
          placeholder="What ties this group together?"
          multiline
        />
        <Btn title="Create community" onPress={create} busy={creating} disabled={!name.trim()} block icon={Plus} />
      </Card>

      <ErrorText message={error} />
      {loadingList ? (
        <LoadingView label="Loading communities…" />
      ) : communities.length === 0 ? (
        <EmptyState title="No communities yet" detail="Start the first one above." />
      ) : (
        communities.map((c) => (
          <Card key={c.id}>
            <MemoryArt seed={c.image_seed || c.id} label={formatMemberCount(counts[c.id] ?? 0)} height={110} />
            <Link href={{ pathname: '/(app)/communities/[id]', params: { id: c.id } }}>
              <P style={{ fontWeight: '700', fontSize: 16 }}>{c.name}</P>
            </Link>
            {c.description ? <Muted>{c.description}</Muted> : null}
            <Row>
              <Btn
                title={mine.has(c.id) ? 'Leave' : 'Join'}
                onPress={() => toggleMembership(c)}
                busy={busy === c.id}
                variant={mine.has(c.id) ? 'outline' : 'primary'}
                size="sm"
              />
              <Link href={{ pathname: '/(app)/communities/[id]', params: { id: c.id } }} asChild>
                <Btn title="View" onPress={() => {}} variant="ghost" size="sm" icon={ArrowRight} />
              </Link>
            </Row>
          </Card>
        ))
      )}
    </Screen>
  );
}
