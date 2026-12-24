/* Profile (native). View + edit profile, avatar/cover photos,
   schools, places, and your memories — same as web Profile. */

import { useCallback, useState } from 'react';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAuth } from '../../src/context/useAuth';
import { useTheme } from '../../src/context/ThemeContext';
import { useToast } from '../../src/context/ToastContext';
import {
  addLocation,
  addSchool,
  deleteLocation,
  deleteSchool,
  getMyProfile,
  listMemoryPhotos,
  listMyLocations,
  listMyMemories,
  listMySchools,
  upsertMyProfile,
} from '../../src/lib/db';
import type { ChildhoodLocation, ChildhoodSchool, Memory, Profile } from '../../src/lib/db';
import {
  deleteProfilePhoto,
  getMemoryPhotoUrl,
  getProfilePhotoUrl,
  uploadProfilePhoto,
} from '../../src/lib/storage';
import { pickImageFromLibrary } from '../../src/lib/photo';
import { CalendarDays, ImagePlus, MapPin, Menu, Pencil, Plus, School, Share2, Trash2 } from 'lucide-react-native';
import {
  Avatar,
  Btn,
  Card,
  Chip,
  Divider,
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
  formatDate,
} from '../../src/components/ui';
import { ConfirmDialog } from '../../src/components/ConfirmDialog';

type Tab = 'memories' | 'about';

export default function ProfileScreen() {
  const { user, loading } = useAuth();
  const { colors } = useTheme();
  const { toast } = useToast();
  const router = useRouter();

  const [tab, setTab] = useState<Tab>('memories');
  const [editing, setEditing] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [schools, setSchools] = useState<ChildhoodSchool[]>([]);
  const [locations, setLocations] = useState<ChildhoodLocation[]>([]);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [loadingPage, setLoadingPage] = useState(true);
  const [error, setError] = useState('');

  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [hometown, setHometown] = useState('');
  const [nickname, setNickname] = useState('');
  const [discoverable, setDiscoverable] = useState(false);
  const [saving, setSaving] = useState(false);

  const [schoolName, setSchoolName] = useState('');
  const [schoolYears, setSchoolYears] = useState('');
  const [placeName, setPlaceName] = useState('');
  const [placeYears, setPlaceYears] = useState('');
  const [placeNote, setPlaceNote] = useState('');

  const [thumbs, setThumbs] = useState<Record<string, string[]>>({});

  const [pendingDelete, setPendingDelete] = useState<{
    label: string;
    run: () => Promise<void>;
  } | null>(null);

  const reload = useCallback(async () => {
    setError('');
    try {
      const [mine, mySchools, myPlaces, myMemories] = await Promise.all([
        getMyProfile(),
        listMySchools().catch(() => [] as ChildhoodSchool[]),
        listMyLocations().catch(() => [] as ChildhoodLocation[]),
        listMyMemories().catch(() => [] as Memory[]),
      ]);
      setProfile(mine);
      setSchools(mySchools);
      setLocations(myPlaces);
      setMemories(myMemories);
      if (mine) {
        setDisplayName(mine.display_name);
        setBio(mine.bio);
        setHometown(mine.hometown);
        setNickname(mine.nickname);
        setDiscoverable(mine.discoverable);
        if (mine.avatar_storage_path) {
          getProfilePhotoUrl(mine.avatar_storage_path).then(setAvatarUrl).catch(() => setAvatarUrl(null));
        } else setAvatarUrl(null);
        if (mine.cover_storage_path) {
          getProfilePhotoUrl(mine.cover_storage_path).then(setCoverUrl).catch(() => setCoverUrl(null));
        } else setCoverUrl(null);
      }
      const entries = await Promise.all(
        myMemories.slice(0, 20).map(async (m) => {
          try {
            const rows = await listMemoryPhotos(m.id);
            const urls = await Promise.all(
              rows.slice(0, 3).map((r) => getMemoryPhotoUrl(r.storage_path)),
            );
            return [m.id, urls] as [string, string[]];
          } catch {
            return [m.id, []] as [string, string[]];
          }
        }),
      );
      const map: Record<string, string[]> = {};
      for (const [id, urls] of entries) map[id] = urls;
      setThumbs(map);
    } catch (err) {
      setError(errMessage(err, 'Could not load your profile.'));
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

  const sharedCount = memories.filter((m) => m.shared).length;
  const sinceYear = (() => {
    if (!profile?.created_at) return null;
    const year = new Date(profile.created_at).getFullYear();
    return Number.isNaN(year) ? null : year;
  })();

  const openEditor = () => {
    if (profile) {
      setDisplayName(profile.display_name);
      setBio(profile.bio);
      setHometown(profile.hometown);
      setNickname(profile.nickname);
      setDiscoverable(profile.discoverable);
    }
    setEditing(true);
  };

  const shareProfile = () => {
    const name = profile?.display_name ?? user?.name ?? 'Friend';
    Share.share({
      title: 'Share profile',
      message: `${name} is reconnecting on ReConnect AI — rediscover memories and find old friends.`,
    }).catch(() => toast('Could not share your profile on this device'));
  };

  const saveProfile = async () => {
    if (!displayName.trim()) {
      toast('Display name is required');
      return;
    }
    setSaving(true);
    try {
      const updated = await upsertMyProfile({
        display_name: displayName.trim(),
        bio: bio.trim(),
        hometown: hometown.trim(),
        nickname: nickname.trim(),
        discoverable,
      });
      setProfile(updated);
      setEditing(false);
      toast('Profile updated');
    } catch (err) {
      toast(errMessage(err, 'Could not save your profile.'));
    } finally {
      setSaving(false);
    }
  };

  const changePhoto = async (kind: 'avatar' | 'cover') => {
    try {
      const picked = await pickImageFromLibrary();
      if (!picked) return;
      const uploaded = await uploadProfilePhoto(picked);
      const old = kind === 'avatar' ? profile?.avatar_storage_path : profile?.cover_storage_path;
      const updated = await upsertMyProfile({
        display_name: profile?.display_name || user?.name || 'Friend',
        ...(kind === 'avatar'
          ? { avatar_storage_path: uploaded.path }
          : { cover_storage_path: uploaded.path }),
      });
      if (old) await deleteProfilePhoto(old).catch(() => {});
      setProfile(updated);
      const url = await getProfilePhotoUrl(uploaded.path);
      if (kind === 'avatar') setAvatarUrl(url);
      else setCoverUrl(url);
      toast(kind === 'avatar' ? 'Profile photo updated' : 'Cover photo updated');
    } catch (err) {
      toast(errMessage(err, 'Could not update that photo.'));
    }
  };

  const createSchool = async () => {
    if (!schoolName.trim()) return;
    try {
      const row = await addSchool({ school_name: schoolName.trim(), years_label: schoolYears.trim() });
      setSchools((prev) => [...prev, row]);
      setSchoolName('');
      setSchoolYears('');
    } catch (err) {
      toast(errMessage(err, 'Could not add that school.'));
    }
  };

  const createPlace = async () => {
    if (!placeName.trim()) return;
    try {
      const row = await addLocation({
        place_name: placeName.trim(),
        years_label: placeYears.trim(),
        note: placeNote.trim(),
      });
      setLocations((prev) => [...prev, row]);
      setPlaceName('');
      setPlaceYears('');
      setPlaceNote('');
    } catch (err) {
      toast(errMessage(err, 'Could not add that place.'));
    }
  };

  const confirmDelete = (label: string, fn: () => Promise<void>) => {
    setPendingDelete({ label, run: fn });
  };

  return (
    <Screen>
      {coverUrl ? (
        <Pressable onPress={() => changePhoto('cover')}>
          <Image source={{ uri: coverUrl }} style={styles.cover} resizeMode="cover" />
        </Pressable>
      ) : (
        <Btn title="Add cover photo" onPress={() => changePhoto('cover')} variant="outline" size="sm" icon={ImagePlus} />
      )}
      <Row>
        <Pressable onPress={() => changePhoto('avatar')} accessibilityLabel="Change profile photo">
          {avatarUrl ? (
            <Image source={{ uri: avatarUrl }} style={styles.avatar} />
          ) : (
            <Avatar name={profile?.display_name ?? user?.name ?? '?'} size={72} />
          )}
          <View style={[styles.photoBadge, { backgroundColor: colors.primary, borderColor: colors.bg }]}>
            <Plus size={16} color="#fff" />
          </View>
        </Pressable>
        <View style={{ flex: 1 }}>
          <PageHead
            title={profile?.display_name ?? user?.name ?? 'Friend'}
            sub={profile?.nickname ? `“${profile.nickname}”` : undefined}
          />
        </View>
        <Pressable
          onPress={() => router.push('/(app)/more')}
          accessibilityLabel="More options"
          hitSlop={8}
          style={({ pressed }) => [{ opacity: pressed ? 0.6 : 1 }]}
        >
          <Menu size={26} color={colors.text} />
        </Pressable>
      </Row>
      <Chip
        label={profile?.discoverable ? 'Discoverable' : 'Private'}
        tone={profile?.discoverable ? 'green' : 'neutral'}
      />
      {profile?.bio ? <P>{profile.bio}</P> : null}
      <View style={styles.facts}>
        {profile?.hometown?.trim() ? (
          <View style={styles.fact}>
            <MapPin size={14} color={colors.textSoft} />
            <Muted>{profile.hometown}</Muted>
          </View>
        ) : null}
        {sinceYear ? (
          <View style={styles.fact}>
            <CalendarDays size={14} color={colors.textSoft} />
            <Muted>Reconnecting since {sinceYear}</Muted>
          </View>
        ) : null}
      </View>
      {schools.length > 0 && (
        <View style={styles.chips}>
          {schools.map((s) => (
            <Chip
              key={s.id}
              label={s.years_label ? `${s.school_name} · ${s.years_label}` : s.school_name}
            />
          ))}
        </View>
      )}
      <View style={styles.stats}>
        <Stat value={memories.length} label="Memories" />
        <Stat value={sharedCount} label="Shared" />
        <Stat value={schools.length} label="Schools" />
      </View>
      <Row>
        <Btn title="Share" onPress={shareProfile} variant="outline" size="sm" icon={Share2} />
        <Btn title="Edit profile" onPress={openEditor} size="sm" icon={Pencil} />
      </Row>
      <Muted>Tap your photo or cover to change it.</Muted>

      <Row>
        <FilterPill title={`Memories (${memories.length})`} active={tab === 'memories'} onPress={() => setTab('memories')} />
        <FilterPill title="About" active={tab === 'about'} onPress={() => setTab('about')} />
      </Row>
      <ErrorText message={error} />

      {tab === 'memories' &&
        (memories.length === 0 ? (
          <EmptyState title="No memories yet" detail="Write one under Memories." />
        ) : (
          memories.map((m) => (
            <Card key={m.id}>
              <Row>
                <H2>{m.title || 'Untitled'}</H2>
                <Chip label={m.shared ? 'Shared' : 'Private'} />
              </Row>
              <Muted>{formatDate(m.created_at)}</Muted>
              <P>{m.body}</P>
              {(thumbs[m.id] ?? []).length > 0 && (
                <View style={styles.thumbs}>
                  {(thumbs[m.id] ?? []).map((url) => (
                    <Image key={url} source={{ uri: url }} style={styles.thumb} />
                  ))}
                </View>
              )}
            </Card>
          ))
        ))}

      {tab === 'about' && (
        <>
          <Card>
            <H2>About</H2>
            <AboutRow label="Hometown" value={hometown.trim() || '—'} />
            <Divider />
            <AboutRow label="Nickname" value={nickname.trim() || '—'} />
            <Divider />
            <AboutRow
              label="Discovery"
              value={discoverable ? 'Opted in — old friends can find you' : 'Private — hidden from discovery'}
            />
          </Card>

          <H2>Schools</H2>
          <Muted>Groups match on these names — a school mentioned only in your bio won’t match.</Muted>
          {schools.length === 0 && <Muted>No schools yet — add your first below.</Muted>}
          {schools.map((s) => (
            <Card key={s.id}>
              <Row>
                <View style={{ flex: 1 }}>
                  <P style={{ fontWeight: '700' }}>{s.school_name}</P>
                  {s.years_label ? <Muted>{s.years_label}</Muted> : null}
                </View>
                <Btn
                  title="Delete"
                  onPress={() =>
                    confirmDelete('school', async () => {
                      await deleteSchool(s.id);
                      setSchools((prev) => prev.filter((x) => x.id !== s.id));
                    })
                  }
                  variant="ghost"
                  size="sm"
                  icon={Trash2}
                />
              </Row>
            </Card>
          ))}
          <Card>
            <Field label="School name" value={schoolName} onChangeText={setSchoolName} placeholder="e.g. Maplewood Elementary" />
            <Field label="Years" value={schoolYears} onChangeText={setSchoolYears} placeholder="e.g. 1996 – 2001" />
            <Btn title="Add school" onPress={createSchool} disabled={!schoolName.trim()} variant="outline" size="sm" icon={School} />
          </Card>

          <H2>Places</H2>
          <Muted>Groups match on these names too — a place mentioned only in your bio won’t match.</Muted>
          {locations.length === 0 && <Muted>No places yet — add your first below.</Muted>}
          {locations.map((l) => (
            <Card key={l.id}>
              <Row>
                <View style={{ flex: 1 }}>
                  <P style={{ fontWeight: '700' }}>{l.place_name}</P>
                  {[l.years_label, l.note].filter(Boolean).join(' · ') ? (
                    <Muted>{[l.years_label, l.note].filter(Boolean).join(' · ')}</Muted>
                  ) : null}
                </View>
                <Btn
                  title="Delete"
                  onPress={() =>
                    confirmDelete('place', async () => {
                      await deleteLocation(l.id);
                      setLocations((prev) => prev.filter((x) => x.id !== l.id));
                    })
                  }
                  variant="ghost"
                  size="sm"
                  icon={Trash2}
                />
              </Row>
            </Card>
          ))}
          <Card>
            <Field label="Place name" value={placeName} onChangeText={setPlaceName} placeholder="e.g. Riverside" />
            <Field label="Years" value={placeYears} onChangeText={setPlaceYears} placeholder="e.g. 1990s" />
            <Field label="Note (optional)" value={placeNote} onChangeText={setPlaceNote} placeholder="e.g. Elm Street" />
            <Btn title="Add place" onPress={createPlace} disabled={!placeName.trim()} variant="outline" size="sm" icon={MapPin} />
          </Card>
        </>
      )}

      <Modal visible={editing} transparent animationType="fade" onRequestClose={() => setEditing(false)}>
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
              <H2>Edit profile</H2>
              <Field label="Display name" value={displayName} onChangeText={setDisplayName} />
              <Field label="Bio" value={bio} onChangeText={setBio} placeholder="A line about you…" multiline />
              <Field label="Hometown" value={hometown} onChangeText={setHometown} />
              <Field label="Childhood nickname" value={nickname} onChangeText={setNickname} />
              <SwitchRow
                title="Let old friends find me"
                detail="People with overlapping schools and years can see your display name and request to connect."
                value={discoverable}
                onChange={setDiscoverable}
              />
              <Btn title="Save profile" onPress={saveProfile} busy={saving} />
              <Btn title="Cancel" onPress={() => setEditing(false)} variant="ghost" />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <ConfirmDialog
        visible={pendingDelete !== null}
        title={pendingDelete ? `Delete ${pendingDelete.label}?` : ''}
        message="This cannot be undone."
        confirmLabel="Delete"
        danger
        onConfirm={() => {
          const p = pendingDelete;
          setPendingDelete(null);
          if (p) void p.run().catch((err) => toast(errMessage(err)));
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </Screen>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  const { colors, fonts } = useTheme();
  return (
    <Text style={[styles.stat, { color: colors.textSoft, fontFamily: fonts.body }]}>
      <Text style={{ color: colors.text, fontFamily: fonts.bodyBold }}>{value}</Text> {label}
    </Text>
  );
}

function AboutRow({ label, value }: { label: string; value: string }) {
  return (
    <Row>
      <Muted style={{ width: 92 }}>{label}</Muted>
      <P style={{ flex: 1 }}>{value}</P>
    </Row>
  );
}

const styles = StyleSheet.create({
  cover: { width: '100%', height: 140, borderRadius: 14 },
  avatar: { width: 72, height: 72, borderRadius: 36 },
  photoBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: { width: 96, height: 96, borderRadius: 10 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, columnGap: 16 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, columnGap: 16 },
  stat: { fontSize: 14 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  sheet: { borderWidth: 1, borderRadius: 16, maxHeight: '90%' },
  sheetContent: { padding: 16, gap: 10 },
});
