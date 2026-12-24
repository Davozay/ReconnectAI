/* Discover (native). Searchable opt-in directory with connect,
   block, and report — same capabilities as web Discover. */

import { useCallback, useState } from 'react';
import { Redirect, useFocusEffect } from 'expo-router';
import { View } from 'react-native';
import { Ban, Flag, UserPlus } from 'lucide-react-native';
import { useAuth } from '../../src/context/useAuth';
import { useToast } from '../../src/context/ToastContext';
import {
  blockUser,
  getDiscoverableProfiles,
  listMyRequests,
  searchDiscoverableProfiles,
  sendRequest,
} from '../../src/lib/db';
import type { Profile } from '../../src/lib/db';
import { DISCOVER_PAGE_SIZE } from '../../src/lib/db';
import { ReportDialog } from '../../src/components/ReportDialog';
import type { ReportTarget } from '../../src/components/ReportDialog';
import { ConfirmDialog } from '../../src/components/ConfirmDialog';
import {
  Avatar,
  Btn,
  Card,
  EmptyState,
  ErrorText,
  LoadingView,
  Muted,
  P,
  PageHead,
  Row,
  Screen,
  SearchBox,
  errMessage,
} from '../../src/components/ui';

export default function Discover() {
  const { user, loading } = useAuth();
  const { toast } = useToast();

  const [query, setQuery] = useState('');
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [requested, setRequested] = useState<Set<string>>(new Set());
  const [connectedIds, setConnectedIds] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [confirmBlock, setConfirmBlock] = useState<Profile | null>(null);

  const loadRequestState = useCallback(async () => {
    try {
      const requests = await listMyRequests();
      setRequested(new Set(requests.outgoing.filter((r) => r.status === 'pending').map((r) => r.to_id)));
      if (user) {
        setConnectedIds(
          new Set(
            requests.connected.map((r) => (r.from_id === user.id ? r.to_id : r.from_id)),
          ),
        );
      }
    } catch {
      /* badges stay empty */
    }
  }, [user]);

  const search = useCallback(
    async (q: string, from = 0, append = false) => {
      if (append) setLoadingMore(true);
      else setLoadingList(true);
      setError('');
      try {
        if (!q.trim() && from === 0) {
          const rows = await getDiscoverableProfiles(30);
          setProfiles(user ? rows.filter((p) => p.user_id !== user.id) : rows);
          setHasMore(false);
          setOffset(rows.length);
        } else {
          const page = await searchDiscoverableProfiles({
            query: q,
            limit: DISCOVER_PAGE_SIZE,
            offset: from,
          });
          setProfiles((prev) =>
            append
              ? [...prev, ...page.rows.filter((r) => !prev.some((p) => p.user_id === r.user_id))]
              : page.rows,
          );
          setHasMore(page.hasMore);
          setOffset(from + page.rows.length);
        }
      } catch (err) {
        setError(errMessage(err, 'Could not load discovery results.'));
      } finally {
        setLoadingList(false);
        setLoadingMore(false);
      }
    },
    [user],
  );

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      void search(query);
      void loadRequestState();
    }, [user, search, loadRequestState, query]),
  );

  if (!loading && !user) return <Redirect href="/(auth)/login" />;
  if (loading) {
    return (
      <Screen scroll={false}>
        <LoadingView />
      </Screen>
    );
  }

  const connect = async (profile: Profile) => {
    setSending(profile.user_id);
    try {
      await sendRequest(profile.user_id);
      setRequested((prev) => new Set(prev).add(profile.user_id));
      toast(`Request sent to ${profile.display_name}`);
    } catch (err) {
      toast(errMessage(err, 'Could not send that request.'));
    } finally {
      setSending(null);
    }
  };

  const block = (profile: Profile) => {
    setConfirmBlock(profile);
  };

  const doBlock = async (profile: Profile) => {
    try {
      await blockUser(profile.user_id);
      setProfiles((prev) => prev.filter((p) => p.user_id !== profile.user_id));
      toast('Blocked');
    } catch (err) {
      toast(errMessage(err, 'Could not block that user.'));
    }
  };

  return (
    <Screen>
      <PageHead title="Discover" sub="Only people who opted in to discovery appear here." />
      <SearchBox
        value={query}
        onChangeText={setQuery}
        placeholder="Name, hometown, nickname, bio…"
        onSubmit={() => search(query)}
      />
      <Btn title="Search" onPress={() => search(query)} variant="outline" size="sm" block />
      <ErrorText message={error} />
      {loadingList ? (
        <LoadingView label="Searching…" />
      ) : profiles.length === 0 ? (
        <EmptyState title="Nobody found" detail="Try a different search, or check back later." />
      ) : (
        profiles.map((p) => {
          const isConnected = connectedIds.has(p.user_id);
          const isRequested = requested.has(p.user_id);
          return (
            <Card key={p.user_id}>
              <Row>
                <Avatar name={p.display_name} />
                <View style={{ flex: 1 }}>
                  <P style={{ fontWeight: '700' }}>{p.display_name}</P>
                  <Muted>
                    {[p.hometown, p.nickname ? `“${p.nickname}”` : ''].filter(Boolean).join(' · ') ||
                      'No details yet'}
                  </Muted>
                </View>
              </Row>
              {p.bio ? <Muted>{p.bio}</Muted> : null}
              <Row>
                {isConnected ? (
                  <Muted>Connected</Muted>
                ) : isRequested ? (
                  <Muted>Request pending</Muted>
                ) : (
                  <Btn
                    title="Connect"
                    onPress={() => connect(p)}
                    busy={sending === p.user_id}
                    variant="outline"
                    size="sm"
                    icon={UserPlus}
                  />
                )}
                <Btn
                  title="Report"
                  onPress={() => setReportTarget({ type: 'user', id: p.user_id, name: p.display_name })}
                  variant="ghost"
                  size="sm"
                  icon={Flag}
                />
                <Btn title="Block" onPress={() => block(p)} variant="ghost" size="sm" icon={Ban} />
              </Row>
            </Card>
          );
        })
      )}
      {hasMore && !loadingList && (
        <Btn
          title="Load more"
          onPress={() => search(query, offset, true)}
          busy={loadingMore}
          variant="ghost"
        />
      )}
      <ReportDialog
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onFiled={() => toast('Report filed — thank you')}
      />
      <ConfirmDialog
        visible={confirmBlock !== null}
        title={confirmBlock ? `Block ${confirmBlock.display_name}?` : ''}
        message="They will not be told. You can unblock them in Settings."
        confirmLabel="Block"
        danger
        onConfirm={() => {
          const p = confirmBlock;
          setConfirmBlock(null);
          if (p) void doBlock(p);
        }}
        onCancel={() => setConfirmBlock(null)}
      />
    </Screen>
  );
}
