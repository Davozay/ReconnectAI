/* Settings (native). Appearance, discovery, blocks, scam self-check,
   your reports, and account — same capabilities as web Settings. */

import { useCallback, useState } from 'react';
import { Redirect, useFocusEffect } from 'expo-router';
import { Linking } from 'react-native';
import { useAuth } from '../../src/context/useAuth';
import { useTheme } from '../../src/context/ThemeContext';
import type { ThemePreference } from '../../src/context/ThemeContext';
import { useToast } from '../../src/context/ToastContext';
import {
  DbError,
  getMyProfile,
  getProfilesByIds,
  listMyBlocks,
  listMyReports,
  unblockUser,
  upsertMyProfile,
} from '../../src/lib/db';
import type { UserReport } from '../../src/lib/db';
import { getShieldStatus, scamCheck, shieldIdentity } from '../../src/lib/shield';
import type { ShieldStatus, ShieldWarning } from '../../src/lib/shield';
import {
  DEFAULT_PREFS,
  disablePush,
  enablePush,
  getPushPrefs,
  setPushCategories,
} from '../../src/lib/push';
import type { PushPrefs } from '../../src/lib/push';
import { validatePassword } from '../../src/lib/password';
import { Bell, KeyRound, LogOut, ScanSearch } from 'lucide-react-native';
import {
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
  Notice,
  P,
  PageHead,
  Row,
  Screen,
  SwitchRow,
  errMessage,
  formatDate,
} from '../../src/components/ui';
import { ConfirmDialog } from '../../src/components/ConfirmDialog';

const THEMES: { id: ThemePreference; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

export default function Settings() {
  const { user, loading, signOut, updatePassword } = useAuth();
  const { preference, setPreference } = useTheme();
  const { toast } = useToast();

  const [loadingPage, setLoadingPage] = useState(true);
  const [error, setError] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [discoverable, setDiscoverable] = useState(false);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [blockedNames, setBlockedNames] = useState<Record<string, string>>({});
  const [myReports, setMyReports] = useState<UserReport[]>([]);
  const [shield, setShield] = useState<ShieldStatus | null>(null);

  const [checkText, setCheckText] = useState('');
  const [checkWarnings, setCheckWarnings] = useState<ShieldWarning[] | null>(null);
  const [checking, setChecking] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const [pushPrefs, setPushPrefsState] = useState<PushPrefs>(DEFAULT_PREFS);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNote, setPushNote] = useState('');
  const [pushAvailable, setPushAvailable] = useState(true);
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  const reload = useCallback(async () => {
    setError('');
    try {
      const [mine, blocks, reports, status, prefs] = await Promise.all([
        getMyProfile().catch(() => null),
        listMyBlocks().catch(() => [] as string[]),
        listMyReports().catch(() => [] as UserReport[]),
        getShieldStatus().catch(() => null),
        getPushPrefs().catch((err: unknown) => {
          // Missing push tables (migration 0024 not applied yet).
          if (err instanceof DbError && err.code === '42P01') setPushAvailable(false);
          return null;
        }),
      ]);
      if (prefs) {
        setPushPrefsState(prefs);
        setPushAvailable(true);
      } else {
        setPushPrefsState(DEFAULT_PREFS);
      }
      if (mine) {
        setDisplayName(mine.display_name);
        setDiscoverable(mine.discoverable);
      }
      setBlocked(blocks);
      setMyReports(reports);
      setShield(status);
      if (blocks.length > 0) {
        const profiles = await getProfilesByIds(blocks).catch(() => []);
        const map: Record<string, string> = {};
        for (const p of profiles) map[p.user_id] = p.display_name;
        setBlockedNames(map);
      }
    } catch (err) {
      setError(errMessage(err, 'Could not load settings.'));
    } finally {
      setLoadingPage(false);
    }
  }, []);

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

  const toggleDiscoverable = async (value: boolean) => {
    setDiscoverable(value);
    try {
      await upsertMyProfile({ display_name: displayName || user?.name || 'Friend', discoverable: value });
      toast(value ? 'You are discoverable' : 'Discovery off');
    } catch (err) {
      setDiscoverable(!value);
      toast(errMessage(err, 'Could not update discovery.'));
    }
  };

  const unblock = async (targetId: string) => {
    try {
      await unblockUser(targetId);
      setBlocked((prev) => prev.filter((id) => id !== targetId));
      toast('Unblocked');
    } catch (err) {
      toast(errMessage(err, 'Could not unblock that user.'));
    }
  };

  const runCheck = async () => {
    if (!checkText.trim()) return;
    const identity = shieldIdentity(
      user ? { id: user.id, name: user.name, email: user.email, emailConfirmed: user.emailConfirmed } : null,
    );
    if (!identity) return;
    setChecking(true);
    try {
      const res = await scamCheck(identity, checkText.trim());
      setCheckWarnings(res.warnings);
      if (res.warnings.length === 0) toast('No scam signals found');
    } catch (err) {
      toast(errMessage(err, 'Scam check is unavailable.'));
    } finally {
      setChecking(false);
    }
  };

  const togglePush = async (value: boolean) => {
    if (pushBusy) return;
    setPushNote('');
    setPushBusy(true);
    try {
      if (!value) {
        setPushPrefsState(await disablePush());
        toast('Push notifications off');
        return;
      }
      const result = await enablePush();
      if (result === 'registered') {
        setPushPrefsState(await getPushPrefs());
        toast('Push notifications on');
      } else if (result === 'denied') {
        setPushNote('Permission denied — allow notifications in system Settings, then try again.');
      } else if (result === 'nodevice') {
        setPushNote('Push needs a physical device — simulators cannot receive them.');
      } else if (result === 'expogo') {
        setPushNote('Expo Go cannot receive pushes — install a development build (`npx expo run:ios`) instead.');
      } else if (result === 'web') {
        setPushNote('Push is not available in the web app — use the iOS/Android build instead.');
      } else {
        setPushNote('No EAS project linked yet — run `npx eas init` in mobile/ and rebuild to enable push.');
      }
    } catch (err) {
      setPushNote(errMessage(err, 'Could not update push settings.'));
    } finally {
      setPushBusy(false);
    }
  };

  const toggleCategory = async (patch: { push_messages?: boolean; push_activity?: boolean }) => {
    try {
      setPushPrefsState(await setPushCategories(patch));
    } catch (err) {
      toast(errMessage(err, 'Could not save that preference.'));
    }
  };

  const changePassword = async () => {
    const { valid, failed } = validatePassword(newPassword);
    if (!valid) {
      toast(`Password needs: ${failed.map((r) => r.label).join(', ')}`);
      return;
    }
    setChangingPassword(true);
    try {
      await updatePassword(newPassword);
      setNewPassword('');
      toast('Password updated');
    } catch (err) {
      toast(errMessage(err, 'Could not update your password.'));
    } finally {
      setChangingPassword(false);
    }
  };

  return (
    <Screen>
      <PageHead title="Settings" sub="Appearance, privacy, safety, and account." />
      <ErrorText message={error} />

      <Card>
        <H2>Appearance</H2>
        <Row>
          {THEMES.map((t) => (
            <FilterPill
              key={t.id}
              title={t.label}
              active={preference === t.id}
              onPress={() => setPreference(t.id)}
            />
          ))}
        </Row>
        <Muted>
          {preference === 'system' ? 'Following your device.' : preference === 'dark' ? 'Easy on the eyes.' : 'Bright and clean.'}
        </Muted>
      </Card>

      <SwitchRow
        title="Let old friends find me"
        detail="People with overlapping schools and years can see your display name and request to connect."
        value={discoverable}
        onChange={toggleDiscoverable}
      />

      <Card>
        <Row>
          <Bell size={20} color={pushPrefs.push_enabled ? '#16a34a' : '#8e8e99'} />
          <H2>Push notifications</H2>
        </Row>
        {!pushAvailable ? (
          <Muted>Push tables are not set up yet — apply migration 0024 in Supabase first.</Muted>
        ) : (
          <>
            <SwitchRow
              title="Notify me on this device"
              detail="Messages and activity alerts, even when the app is closed."
              value={pushPrefs.push_enabled}
              onChange={togglePush}
            />
            {pushPrefs.push_enabled && (
              <>
                <SwitchRow
                  title="New messages"
                  detail="When someone messages you directly or in a group."
                  value={pushPrefs.push_messages}
                  onChange={(v) => toggleCategory({ push_messages: v })}
                />
                <SwitchRow
                  title="Likes, comments & requests"
                  detail="Reactions, connection requests, and everything else."
                  value={pushPrefs.push_activity}
                  onChange={(v) => toggleCategory({ push_activity: v })}
                />
              </>
            )}
            {pushNote ? <Muted>{pushNote}</Muted> : null}
            {pushNote.startsWith('Permission denied') && (
              <Btn title="Open system Settings" onPress={() => Linking.openSettings()} variant="outline" size="sm" />
            )}
            {pushBusy && <Muted>Working…</Muted>}
          </>
        )}
      </Card>

      <Card>
        <H2>Scam self-check</H2>
        <Muted>Paste any suspicious message to scan it for scam signals before you reply.</Muted>
        <Field label="Message to scan" value={checkText} onChangeText={setCheckText} placeholder="Paste it here…" multiline />
        <Btn title="Scan message" onPress={runCheck} busy={checking} disabled={!checkText.trim()} variant="outline" icon={ScanSearch} />
        {checkWarnings && checkWarnings.length > 0 && (
          <>
            {checkWarnings.map((w) => (
              <Notice key={w.code} tone="coral">
                {w.title} — {w.detail}
              </Notice>
            ))}
          </>
        )}
      </Card>

      <Card>
        <H2>Blocked ({blocked.length})</H2>
        {blocked.length === 0 ? (
          <Muted>You have not blocked anyone.</Muted>
        ) : (
          blocked.map((id) => (
            <Row key={id}>
              <P style={{ flex: 1 }}>{blockedNames[id] ?? id.slice(0, 8)}</P>
              <Btn title="Unblock" onPress={() => unblock(id)} variant="ghost" />
            </Row>
          ))
        )}
      </Card>

      <Card>
        <H2>Your reports ({myReports.length})</H2>
        {myReports.length === 0 ? (
          <Muted>You have not filed any reports.</Muted>
        ) : (
          myReports.map((r) => (
            <Row key={r.id}>
              <P style={{ flex: 1 }}>
                {r.category} · {r.target_type}
              </P>
              <Chip label={r.status} tone={r.status === 'resolved' || r.status === 'dismissed' ? 'green' : 'default'} />
              <Muted>{formatDate(r.created_at)}</Muted>
            </Row>
          ))
        )}
      </Card>

      <Card>
        <H2>ReConnect Shield</H2>
        {shield ? (
          <Muted>
            {shield.demo_mode ? 'Demo mode' : 'Enforcing'} · {shield.request_limit} requests/day ·{' '}
            {shield.message_limit} messages/hour
          </Muted>
        ) : (
          <Muted>Shield status unavailable — the app still works.</Muted>
        )}
      </Card>

      <Card>
        <H2>Account</H2>
        <Muted>Signed in as {user?.email}</Muted>
        <Field
          label="New password"
          value={newPassword}
          onChangeText={setNewPassword}
          placeholder="8+ characters, mixed case, number, symbol"
          secure
        />
        <Btn title="Update password" onPress={changePassword} busy={changingPassword} disabled={!newPassword} variant="outline" icon={KeyRound} />
        <Btn
          title="Sign out"
          icon={LogOut}
          onPress={() => setConfirmSignOut(true)}
          variant="danger"
        />
      </Card>

      {myReports.length === 0 && blocked.length === 0 && (
        <EmptyState title="All quiet" detail="Nothing to review in Settings right now." />
      )}
      <ConfirmDialog
        visible={confirmSignOut}
        title="Sign out?"
        message="You'll need to sign back in to use ReConnect."
        confirmLabel="Sign out"
        danger
        onConfirm={() => {
          setConfirmSignOut(false);
          void signOut().catch((err) => toast(errMessage(err, 'Could not sign out.')));
        }}
        onCancel={() => setConfirmSignOut(false)}
      />
    </Screen>
  );
}
