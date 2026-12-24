/* Connections (native). Incoming, outgoing, connected, and declined
   reconnection requests — same capabilities as web Connections. */

import { useCallback, useState } from 'react';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { View } from 'react-native';
import { useAuth } from '../../src/context/useAuth';
import { useToast } from '../../src/context/ToastContext';
import {
  acceptRequest,
  blockUser,
  cancelRequest,
  declineRequest,
  getProfilesByIds,
  listMyRequests,
  subscribeToRequests,
} from '../../src/lib/db';
import type { ReconnectionRequest } from '../../src/lib/db';
import { getOrCreateConversation } from '../../src/lib/messages';
import { ReportDialog } from '../../src/components/ReportDialog';
import type { ReportTarget } from '../../src/components/ReportDialog';
import { ConfirmDialog } from '../../src/components/ConfirmDialog';
import { Ban, Check, Flag, MessageCircle, X } from 'lucide-react-native';
import {
  Avatar,
  Btn,
  Card,
  Chip,
  EmptyState,
  ErrorText,
  FilterPill,
  H2,
  LoadingView,
  Muted,
  P,
  PageHead,
  Row,
  Screen,
  errMessage,
  timeAgo,
} from '../../src/components/ui';

type Tab = 'incoming' | 'outgoing' | 'connected' | 'declined';

const TABS: { id: Tab; label: string }[] = [
  { id: 'incoming', label: 'Incoming' },
  { id: 'outgoing', label: 'Outgoing' },
  { id: 'connected', label: 'Connected' },
  { id: 'declined', label: 'Declined' },
];

export default function Connections() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { toast } = useToast();

  const [tab, setTab] = useState<Tab>('incoming');
  const [incoming, setIncoming] = useState<ReconnectionRequest[]>([]);
  const [outgoing, setOutgoing] = useState<ReconnectionRequest[]>([]);
  const [connected, setConnected] = useState<ReconnectionRequest[]>([]);
  const [declined, setDeclined] = useState<ReconnectionRequest[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [loadingList, setLoadingList] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [confirmBlock, setConfirmBlock] = useState<{ peerId: string; name: string } | null>(null);

  const reload = useCallback(async () => {
    setError('');
    try {
      const data = await listMyRequests();
      setIncoming(data.incoming);
      setOutgoing(data.outgoing);
      setConnected(data.connected);
      setDeclined(data.declined);
      const ids = [...new Set([...data.incoming, ...data.outgoing, ...data.connected, ...data.declined].flatMap((r) => [r.from_id, r.to_id]))];
      if (ids.length > 0) {
        const profiles = await getProfilesByIds(ids).catch(() => []);
        const map: Record<string, string> = {};
        for (const p of profiles) map[p.user_id] = p.display_name;
        setNames(map);
      }
    } catch (err) {
      setError(errMessage(err, 'Could not load connection requests.'));
    } finally {
      setLoadingList(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      setLoadingList(true);
      void reload();
      const off = subscribeToRequests(() => void reload());
      return off;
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

  const act = async (id: string, fn: (id: string) => Promise<unknown>, done: string) => {
    setBusy(id);
    try {
      await fn(id);
      toast(done);
      void reload();
    } catch (err) {
      toast(errMessage(err, 'Could not update that request.'));
    } finally {
      setBusy(null);
    }
  };

  const message = async (peerId: string) => {
    try {
      const conversationId = await getOrCreateConversation(peerId);
      router.push({ pathname: '/(app)/messages', params: { conversation: conversationId } });
    } catch (err) {
      toast(errMessage(err, 'Could not open that conversation.'));
    }
  };

  const block = (peerId: string, name: string) => {
    setConfirmBlock({ peerId, name });
  };

  const doBlock = async (peerId: string) => {
    try {
      await blockUser(peerId);
      toast('Blocked');
      void reload();
    } catch (err) {
      toast(errMessage(err, 'Could not block that user.'));
    }
  };

  const peerOf = (r: ReconnectionRequest) =>
    user && r.from_id === user.id ? r.to_id : r.from_id;

  const renderRow = (r: ReconnectionRequest) => {
    const peerId = peerOf(r);
    const name = names[peerId] ?? 'Friend';
    return (
      <Card key={r.id}>
        <Row>
          <Avatar name={name} />
          <View style={{ flex: 1 }}>
            <P style={{ fontWeight: '700' }}>{name}</P>
            <Muted>{timeAgo(r.created_at)}</Muted>
          </View>
        </Row>
        {r.message ? <Muted>“{r.message}”</Muted> : null}
        <Row style={{ flexWrap: 'wrap' }}>
          {tab === 'incoming' && (
            <>
              <Btn title="Accept" onPress={() => act(r.id, acceptRequest, `Connected with ${name}`)} busy={busy === r.id} size="sm" icon={Check} />
              <Btn title="Decline" onPress={() => act(r.id, declineRequest, 'Request declined')} variant="outline" size="sm" icon={X} />
            </>
          )}
          {tab === 'outgoing' && r.status === 'pending' && (
            <Btn title="Cancel" onPress={() => act(r.id, cancelRequest, 'Request cancelled')} variant="ghost" size="sm" icon={X} />
          )}
          {tab === 'outgoing' && r.status !== 'pending' && <Chip label={r.status} tone="neutral" />}
          {tab === 'connected' && <Btn title="Message" onPress={() => message(peerId)} variant="outline" size="sm" icon={MessageCircle} />}
          <Btn
            title="Report"
            onPress={() => setReportTarget({ type: 'user', id: peerId, name })}
            variant="ghost"
            size="sm"
            icon={Flag}
          />
          <Btn title="Block" onPress={() => block(peerId, name)} variant="ghost" size="sm" icon={Ban} />
        </Row>
      </Card>
    );
  };

  const rows =
    tab === 'incoming' ? incoming : tab === 'outgoing' ? outgoing : tab === 'connected' ? connected : declined;

  return (
    <Screen>
      <PageHead title="Connections" sub="Every request, accepted or still pending." />
      <Row style={{ flexWrap: 'wrap' }}>
        {TABS.map((t) => (
          <FilterPill
            key={t.id}
            title={`${t.label} (${
              t.id === 'incoming'
                ? incoming.length
                : t.id === 'outgoing'
                  ? outgoing.length
                  : t.id === 'connected'
                    ? connected.length
                    : declined.length
            })`}
            active={tab === t.id}
            onPress={() => setTab(t.id)}
          />
        ))}
      </Row>
      <ErrorText message={error} />
      {loadingList ? (
        <LoadingView label="Loading connections…" />
      ) : rows.length === 0 ? (
        <EmptyState
          title={
            tab === 'incoming'
              ? 'No incoming requests'
              : tab === 'outgoing'
                ? 'No outgoing requests'
                : tab === 'connected'
                  ? 'No connections yet'
                  : 'Nothing declined'
          }
          detail={tab === 'connected' ? 'Find old friends under Discover.' : undefined}
        />
      ) : (
        <>
          <H2>
            {tab === 'incoming' ? 'People who found you' : tab === 'outgoing' ? 'Your requests' : tab === 'connected' ? 'Your people' : 'Declined'}
          </H2>
          {rows.map(renderRow)}
        </>
      )}
      <ReportDialog
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onFiled={() => toast('Report filed — thank you')}
      />
      <ConfirmDialog
        visible={confirmBlock !== null}
        title={confirmBlock ? `Block ${confirmBlock.name}?` : ''}
        message="They will not be told. You can unblock them in Settings."
        confirmLabel="Block"
        danger
        onConfirm={() => {
          const b = confirmBlock;
          setConfirmBlock(null);
          if (b) void doBlock(b.peerId);
        }}
        onCancel={() => setConfirmBlock(null)}
      />
    </Screen>
  );
}
