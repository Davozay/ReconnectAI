/* Moderation (native). Moderator-only report queue —
   same capabilities as web Moderation. */

import { useCallback, useState } from 'react';
import { Link, Redirect, useFocusEffect } from 'expo-router';
import { useAuth } from '../../src/context/useAuth';
import { useIsModerator } from '../../src/context/useIsModerator';
import { useToast } from '../../src/context/ToastContext';
import {
  getProfilesByIds,
  listAllReports,
  updateReportStatus,
} from '../../src/lib/db';
import type { UserReport } from '../../src/lib/db';
import { getMessagesByIds } from '../../src/lib/messages';
import type { Message } from '../../src/lib/messages';
import { ShieldCheck } from 'lucide-react-native';
import {
  Avatar,
  Btn,
  Card,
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
  formatDate,
} from '../../src/components/ui';

type Filter = UserReport['status'] | 'all';
const FILTERS: Filter[] = ['open', 'reviewing', 'resolved', 'dismissed', 'all'];

export default function Moderation() {
  const { user, loading } = useAuth();
  const { moderator, loading: modLoading } = useIsModerator();
  const { toast } = useToast();

  const [reports, setReports] = useState<UserReport[]>([]);
  const [filter, setFilter] = useState<Filter>('open');
  const [names, setNames] = useState<Record<string, string>>({});
  const [messages, setMessages] = useState<Record<string, Message>>({});
  const [loadingList, setLoadingList] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setError('');
    try {
      const rows = await listAllReports(filter);
      setReports(rows);
      const reporterIds = [...new Set(rows.map((r) => r.reporter_id))];
      if (reporterIds.length > 0) {
        const profiles = await getProfilesByIds(reporterIds).catch(() => []);
        const map: Record<string, string> = {};
        for (const p of profiles) map[p.user_id] = p.display_name;
        setNames(map);
      }
      const messageIds = rows.filter((r) => r.target_type === 'message').map((r) => r.target_id);
      if (messageIds.length > 0) {
        const found = await getMessagesByIds(messageIds).catch(() => [] as Message[]);
        const map: Record<string, Message> = {};
        for (const m of found) map[m.id] = m;
        setMessages(map);
      } else {
        setMessages({});
      }
    } catch (err) {
      setError(errMessage(err, 'Could not load reports.'));
    } finally {
      setLoadingList(false);
    }
  }, [filter]);

  useFocusEffect(
    useCallback(() => {
      if (!user || !moderator) return;
      setLoadingList(true);
      void reload();
    }, [user, moderator, reload]),
  );

  if (!loading && !user) return <Redirect href="/(auth)/login" />;
  if (loading || modLoading) {
    return (
      <Screen scroll={false}>
        <LoadingView />
      </Screen>
    );
  }
  if (!moderator) {
    return (
      <Screen>
        <Card>
          <Muted>
            This area is for ReConnect moderators.{' '}
            <Link href="/(app)/settings">Back to Settings</Link>
          </Muted>
        </Card>
      </Screen>
    );
  }

  const setStatus = async (report: UserReport, status: UserReport['status']) => {
    setSaving(report.id);
    try {
      await updateReportStatus(report.id, status);
      setReports((prev) =>
        filter === 'all' || filter === status
          ? prev.map((r) => (r.id === report.id ? { ...r, status } : r))
          : prev.filter((r) => r.id !== report.id),
      );
      toast(`Marked ${status}`);
    } catch (err) {
      toast(errMessage(err, 'Could not update that report.'));
    } finally {
      setSaving(null);
    }
  };

  return (
    <Screen>
      <PageHead title="Moderation" sub="Review what the community reports." />
      <Row style={{ flexWrap: 'wrap' }}>
        {FILTERS.map((f) => (
          <FilterPill
            key={f}
            title={f[0].toUpperCase() + f.slice(1)}
            active={filter === f}
            onPress={() => setFilter(f)}
          />
        ))}
      </Row>
      <ErrorText message={error} />
      {loadingList ? (
        <LoadingView label="Loading reports…" />
      ) : reports.length === 0 ? (
        <EmptyState title={`No ${filter} reports`} detail="The community is behaving." icon={ShieldCheck} />
      ) : (
        reports.map((r) => (
          <Card key={r.id}>
            <Row>
              <Avatar name={names[r.reporter_id] ?? '?'} size={36} />
              <P style={{ flex: 1, fontWeight: '700' }}>
                {r.category} · {r.target_type}
              </P>
            </Row>
            <Muted>
              Filed by {names[r.reporter_id] ?? r.reporter_id.slice(0, 8)} · {formatDate(r.created_at)}
            </Muted>
            {r.details ? <P>{r.details}</P> : null}
            {r.target_type === 'message' && messages[r.target_id] && (
              <Card>
                <H2>Reported message</H2>
                <P>{messages[r.target_id].content || '(photo)'}</P>
              </Card>
            )}
            <Muted>Target: {r.target_id}</Muted>
            <Row style={{ flexWrap: 'wrap' }}>
              {(['reviewing', 'resolved', 'dismissed'] as const).map((s) => (
                <Btn
                  key={s}
                  title={s[0].toUpperCase() + s.slice(1)}
                  onPress={() => setStatus(r, s)}
                  busy={saving === r.id}
                  variant={r.status === s ? 'primary' : 'ghost'}
                />
              ))}
            </Row>
          </Card>
        ))
      )}
    </Screen>
  );
}
