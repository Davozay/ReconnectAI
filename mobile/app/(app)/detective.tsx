/* Memory Detective (native). Photo + memory analysis, clue review,
   matches, community discovery, Memory Rescue, and save-as-memory.
   Public like the web version; saving needs an account. */

import { useCallback, useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { Link } from 'expo-router';
import {
  BookmarkPlus,
  Camera,
  ImagePlus,
  LifeBuoy,
  RotateCcw,
  ScanSearch,
  Users,
  X,
} from 'lucide-react-native';
import { useAuth } from '../../src/context/useAuth';
import { useToast } from '../../src/context/ToastContext';
import { MemoryArt } from '../../src/components/MemoryArt';
import {
  ApiError,
  analyzeMemoryLive,
  analyzePhotoLive,
  confirmClues,
  getDiscover,
  getMatches,
  getRescueDiscover,
  getRescueQuestion,
  getStatus,
  sendRescueAnswer,
} from '../../src/lib/api';
import type {
  AnalyzeResponse,
  ConfirmedItem,
  DiscoverItem,
  ExtractionItem,
  MemoryExtraction,
  RescueAnswerGiven,
  RescueQuestion,
  RescueScene,
  ServerMatch,
} from '../../src/lib/api';
import { addMemoryPhoto, createMemory } from '../../src/lib/db';
import { uploadMemoryPhoto } from '../../src/lib/storage';
import type { LocalImage } from '../../src/lib/storage';
import { ensureJpeg, pickImageFromLibrary, takePhoto } from '../../src/lib/photo';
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
  Notice,
  P,
  PageHead,
  Row,
  Screen,
  SwitchRow,
  errMessage,
} from '../../src/components/ui';

type Phase = 'idle' | 'analyzing' | 'done' | 'error';
type Mode = 'checking' | 'live' | 'unavailable';

interface EditItem extends ConfirmedItem {
  origin?: 'stated' | 'inferred';
  confidence?: 'high' | 'medium' | 'low';
}

const GROUPS = [
  { kinds: ['school'], title: 'Schools' },
  { kinds: ['year'], title: 'Dates' },
  { kinds: ['location'], title: 'Locations' },
  { kinds: ['nickname', 'name'], title: 'Names' },
  { kinds: ['event', 'clue'], title: 'Moments' },
] as const;

function flatten(extraction: MemoryExtraction): EditItem[] {
  const groups: [EditItem['kind'], MemoryExtraction[keyof MemoryExtraction]][] = [
    ['school', extraction.schools],
    ['nickname', extraction.nicknames],
    ['location', extraction.locations],
    ['year', extraction.years],
    ['name', extraction.names_mentioned],
    ['event', extraction.events],
  ];
  return groups.flatMap(([kind, items]) =>
    (Array.isArray(items) ? items : []).map((item) => ({
      kind,
      value: item.value,
      confirmed: true,
      origin: item.origin,
      confidence: item.confidence,
    })),
  );
}

export default function Detective() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [mode, setMode] = useState<Mode>('checking');
  const [memory, setMemory] = useState('');
  const [nickname, setNickname] = useState('');
  const [school, setSchool] = useState('');
  const [location, setLocation] = useState('');
  const [photo, setPhoto] = useState<LocalImage | null>(null);

  const [phase, setPhase] = useState<Phase>('idle');
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [error, setError] = useState('');
  const [edits, setEdits] = useState<EditItem[]>([]);

  const [matches, setMatches] = useState<ServerMatch[] | null>(null);
  const [matchesNote, setMatchesNote] = useState('');
  const [discover, setDiscover] = useState<DiscoverItem[] | null>(null);
  const [discoverNote, setDiscoverNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Memory Rescue state
  const [rescueOpen, setRescueOpen] = useState(false);
  const [question, setQuestion] = useState<RescueQuestion | null>(null);
  const [rescueDone, setRescueDone] = useState(false);
  const [rescueMessage, setRescueMessage] = useState('');
  const [progress, setProgress] = useState({ asked: 0, remaining: 0 });
  const [answers, setAnswers] = useState<RescueAnswerGiven[]>([]);
  const [rescued, setRescued] = useState<ExtractionItem[]>([]);
  const [answer, setAnswer] = useState('');
  const [answering, setAnswering] = useState(false);
  const [sceneSetting, setSceneSetting] = useState('');

  useEffect(() => {
    getStatus()
      .then((s) => setMode(s && s.configured ? 'live' : 'unavailable'))
      .catch(() => setMode('unavailable'));
  }, []);

  const pickPhoto = async () => {
    try {
      const picked = await pickImageFromLibrary();
      if (picked) setPhoto(picked);
    } catch (err) {
      toast(errMessage(err));
    }
  };

  const snapPhoto = async () => {
    try {
      const picked = await takePhoto();
      if (picked) setPhoto(picked);
    } catch (err) {
      toast(errMessage(err));
    }
  };

  const analyze = async () => {
    setError('');
    setSavedId(null);
    setMatches(null);
    setDiscover(null);
    setPhase('analyzing');
    try {
      const res = photo
        ? await analyzePhotoLive(await ensureJpeg(photo), { memory, nickname })
        : await analyzeMemoryLive({ memory, nickname, school, location, hasPhoto: false });
      setResult(res);
      setEdits(res.extraction ? flatten(res.extraction) : []);
      setPhase('done');
    } catch (err) {
      const message =
        err instanceof ApiError
          ? photo && err.status > 0
            ? `Photo upload failed (${err.status}): ${err.message}`
            : err.message
          : errMessage(err, 'Analysis failed. Check your connection and try again.');
      console.log('[detective] analyze failed:', message);
      setError(message);
      setPhase('error');
    }
  };

  const toggleEdit = (index: number) => {
    setEdits((prev) => prev.map((e, i) => (i === index ? { ...e, confirmed: !e.confirmed } : e)));
  };

  const findMatches = async () => {
    const confirmed = edits.filter((e) => e.confirmed && e.value.trim());
    if (confirmed.length === 0) {
      toast('Confirm at least one clue first');
      return;
    }
    setConfirming(true);
    try {
      const profile = await confirmClues(confirmed);
      const [m, d] = await Promise.all([getMatches(profile), getDiscover(profile)]);
      setMatches(m.matches);
      setMatchesNote(m.note);
      setDiscover(d.items);
      setDiscoverNote(d.note);
    } catch (err) {
      toast(errMessage(err, 'Could not load matches.'));
    } finally {
      setConfirming(false);
    }
  };

  const saveAsMemory = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const title = memory.trim().slice(0, 80) || 'Memory Detective finding';
      const created = await createMemory({
        title,
        body: [memory.trim(), result?.summary ? `\nAI summary: ${result.summary}` : '']
          .join('\n')
          .trim(),
        shared: false,
        analysis: (result?.extraction as unknown as Record<string, unknown>) ?? null,
      });
      if (photo) {
        const uploaded = await uploadMemoryPhoto(photo);
        await addMemoryPhoto({
          memory_id: created.id,
          storage_path: uploaded.path,
          content_type: photo.mimeType ?? 'image/jpeg',
          bytes: photo.fileSize ?? 0,
          width: uploaded.width,
          height: uploaded.height,
        });
      }
      setSavedId(created.id);
      toast('Saved to your memories');
    } catch (err) {
      toast(errMessage(err, 'Could not save that memory.'));
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    setPhase('idle');
    setResult(null);
    setEdits([]);
    setMatches(null);
    setDiscover(null);
    setSavedId(null);
    setError('');
  };

  /* ----- Memory Rescue ----- */

  const coveredKinds = useCallback(() => {
    const kinds = new Set<string>();
    for (const e of edits) if (e.confirmed) kinds.add(e.kind === 'name' ? 'nickname' : e.kind);
    for (const r of rescued) kinds.add(r.kind === 'name' ? 'nickname' : r.kind);
    return [...kinds];
  }, [edits, rescued]);

  const askRescue = useCallback(
    async (given: RescueAnswerGiven[]) => {
      try {
        const res = await getRescueQuestion(coveredKinds(), given);
        setQuestion(res.question);
        setRescueDone(res.done);
        setRescueMessage(res.message);
        setProgress(res.progress);
        if (res.done) {
          const profile = await confirmClues([
            ...edits.filter((e) => e.confirmed),
            ...rescued.map((r) => ({ kind: r.kind, value: r.value, confirmed: true })),
          ]);
          const scene: RescueScene = { objects: [], setting: sceneSetting };
          const d = await getRescueDiscover(profile, scene);
          setDiscover(d.items);
          setDiscoverNote(d.note);
        }
      } catch (err) {
        toast(errMessage(err, 'Could not load the next question.'));
      }
    },
    [coveredKinds, edits, rescued, sceneSetting, toast],
  );

  const startRescue = () => {
    setRescueOpen(true);
    setAnswers([]);
    setRescued([]);
    setAnswer('');
    void askRescue([]);
  };

  const answerRescue = async (opts: { skipped?: boolean; unknown?: boolean } = {}) => {
    if (!question || answering) return;
    if (!opts.skipped && !opts.unknown && !answer.trim()) return;
    setAnswering(true);
    try {
      const res = await sendRescueAnswer(question.topic, answer.trim(), opts);
      const given: RescueAnswerGiven = {
        topic: question.topic,
        value: answer.trim(),
        skipped: opts.skipped ?? false,
        unknown: opts.unknown ?? false,
      };
      const next = [...answers, given];
      setAnswers(next);
      if (res.items.length > 0) {
        setRescued((prev) => [...prev, ...res.items]);
        toast(res.note);
      }
      setAnswer('');
      await askRescue(next);
    } catch (err) {
      toast(errMessage(err, 'Could not record that answer.'));
    } finally {
      setAnswering(false);
    }
  };

  if (mode === 'checking') {
    return (
      <Screen scroll={false}>
        <LoadingView label="Checking the Detective…" />
      </Screen>
    );
  }

  return (
    <Screen>
      <PageHead
        title="Memory Detective"
        sub="Describe a childhood memory — optionally with an old photo — and AI will surface the schools, nicknames, places, and years hiding in it."
      />
      {phase !== 'done' && <MemoryArt seed="memory-detective" label="every photo hides a clue" height={130} />}
      {mode === 'unavailable' ? (
        <Card>
          <H2>AI is unavailable right now</H2>
          <P>
            The Detective needs its AI key configured on the server. Memory Rescue below still
            works — it asks smart questions without any AI.
          </P>
          {!rescueOpen && (
            <Btn title="Start Memory Rescue" onPress={startRescue} icon={LifeBuoy} />
          )}
        </Card>
      ) : (
        phase !== 'done' && (
          <Card>
            {photo && <Image source={{ uri: photo.uri }} style={{ width: '100%', height: 220, borderRadius: 12 }} resizeMode="cover" />}
            <Row>
              <Btn title="Library" onPress={pickPhoto} variant="outline" size="sm" icon={ImagePlus} />
              <Btn title="Camera" onPress={snapPhoto} variant="outline" size="sm" icon={Camera} />
              {photo && (
                <Btn title="Remove" onPress={() => setPhoto(null)} variant="ghost" size="sm" icon={X} />
              )}
            </Row>
            <Field
              label="Memory"
              value={memory}
              onChangeText={setMemory}
              placeholder="e.g. Third grade classroom, Mrs. Alvarez, best friends Jo-Jo and Maya…"
              multiline
            />
            <Field label="Nickname" value={nickname} onChangeText={setNickname} placeholder="e.g. Ogormilogor" />
            <Field label="School" value={school} onChangeText={setSchool} placeholder="e.g. Naowa College" />
            <Field label="Place" value={location} onChangeText={setLocation} placeholder="e.g. Maitama, Abuja" />
            <ErrorText message={error} />
            <Btn
              title={phase === 'analyzing' ? 'Analyzing…' : 'Analyze my memory'}
              onPress={analyze}
              busy={phase === 'analyzing'}
              disabled={!memory.trim() && !nickname.trim() && !photo}
              block
              size="lg"
              icon={ScanSearch}
            />
            <Notice>
              The Detective never performs facial recognition — it reads scenes, objects, and
              text, and you confirm every clue.
            </Notice>
          </Card>
        )
      )}

      {phase === 'done' && result && (
        <>
          <Card>
            <H2>What I found</H2>
            <P>{result.summary}</P>
            {result.analysis?.visible_description ? (
              <Muted>Seen in the photo: {result.analysis.visible_description}</Muted>
            ) : null}
            {result.analysis && result.analysis.uncertain_observations.length > 0 && (
              <Muted>
                Unsure about: {result.analysis.uncertain_observations.join(' · ')}
              </Muted>
            )}
            <Btn title="Analyze another" onPress={reset} variant="outline" size="sm" icon={RotateCcw} />
          </Card>

          <H2>Confirm each clue</H2>
          <Muted>Tap a clue to include or exclude it. Only confirmed clues are used.</Muted>
          {GROUPS.map((g) => {
            const items = edits
              .map((e, i) => ({ ...e, index: i }))
              .filter((e) => (g.kinds as readonly string[]).includes(e.kind));
            if (items.length === 0) return null;
            return (
              <Card key={g.title}>
                <H2>{g.title}</H2>
                {items.map((item) => (
                  <SwitchRow
                    key={`${item.kind}-${item.index}`}
                    title={item.value}
                    detail={`${item.origin === 'stated' ? 'From your note' : 'AI suggestion'} · ${item.confidence ?? 'medium'} confidence`}
                    value={item.confirmed}
                    onChange={() => toggleEdit(item.index)}
                  />
                ))}
              </Card>
            );
          })}
          {edits.length === 0 && (
            <EmptyState title="No clues extracted" detail="Try adding more detail to your memory." />
          )}

          <Btn
            title="Find people & memories"
            onPress={findMatches}
            busy={confirming}
            disabled={edits.every((e) => !e.confirmed)}
            block
            icon={Users}
          />

          {matches && (
            <Card>
              <H2>People you may know</H2>
              {matches.length === 0 ? (
                <Muted>{matchesNote}</Muted>
              ) : (
                matches.map((m) => (
                  <View key={m.profile_id} style={{ gap: 6 }}>
                    <Row>
                      <Avatar name={m.display_name} />
                      <View style={{ flex: 1 }}>
                        <P style={{ fontWeight: '700' }}>{m.display_name}</P>
                        <Muted>{m.detail}</Muted>
                      </View>
                    </Row>
                    <Chip label={m.strength} tone={m.strength === 'Strong overlap' ? 'green' : 'default'} />
                    {m.reasons.map((r) => (
                      <Muted key={r}>• {r}</Muted>
                    ))}
                  </View>
                ))
              )}
            </Card>
          )}

          {discover && (
            <Card>
              <H2>Community memories</H2>
              {discover.length === 0 ? (
                <Muted>{discoverNote}</Muted>
              ) : (
                discover.map((d) => (
                  <View key={d.id} style={{ gap: 4 }}>
                    <P style={{ fontWeight: '700' }}>{d.title}</P>
                    <Muted>
                      {[d.author, d.school, d.place, d.year].filter(Boolean).join(' · ')}
                    </Muted>
                    {d.reasons.map((r) => (
                      <Muted key={r}>• {r}</Muted>
                    ))}
                  </View>
                ))
              )}
            </Card>
          )}

          {!rescueOpen && (
            <Card>
              <H2>Remember more with Rescue</H2>
              <Muted>Answer a few guided questions to recover details you thought were lost.</Muted>
              <Btn title="Start Memory Rescue" onPress={startRescue} variant="outline" icon={LifeBuoy} />
            </Card>
          )}

          {user ? (
            savedId ? (
              <Notice tone="coral">Saved — find it under Memories.</Notice>
            ) : (
              <Btn
                title="Save as memory"
                onPress={saveAsMemory}
                busy={saving}
                variant="outline"
                icon={BookmarkPlus}
              />
            )
          ) : (
            <Link href="/(auth)/signup" asChild>
              <Btn title="Create an account to save this" onPress={() => {}} />
            </Link>
          )}
        </>
      )}

      {rescueOpen && (
        <Card>
          <H2>Memory Rescue</H2>
          <Muted>
            Question {progress.asked + 1}
            {progress.remaining > 0 ? ` · ${progress.remaining} left` : ''}
          </Muted>
          {rescueMessage ? <Muted>{rescueMessage}</Muted> : null}
          {rescueDone ? (
            <>
              <P>You recovered {rescued.length} detail{rescued.length === 1 ? '' : 's'}.</P>
              {rescued.map((r, i) => (
                <Muted key={`${r.value}-${i}`}>
                  • {r.value} ({r.kind})
                </Muted>
              ))}
              <Field
                label="Scene setting (optional — improves community search)"
                value={sceneSetting}
                onChangeText={setSceneSetting}
                placeholder="e.g. school playground"
              />
              <Btn title="Close Rescue" onPress={() => setRescueOpen(false)} variant="ghost" />
            </>
          ) : question ? (
            <>
              <P style={{ fontWeight: '700' }}>{question.prompt}</P>
              {question.hint ? <Muted>{question.hint}</Muted> : null}
              <Field
                label="Your answer"
                value={answer}
                onChangeText={setAnswer}
                placeholder={question.placeholder}
              />
              <Btn title="Answer" onPress={() => answerRescue()} busy={answering} disabled={!answer.trim()} />
              <Row>
                <Btn title="Skip" onPress={() => answerRescue({ skipped: true })} variant="ghost" />
                <Btn title="Don't know" onPress={() => answerRescue({ unknown: true })} variant="ghost" />
              </Row>
              {rescued.length > 0 && (
                <>
                  <H2>Recovered so far</H2>
                  {rescued.map((r, i) => (
                    <Muted key={`${r.value}-${i}`}>
                      • {r.value} ({r.kind})
                    </Muted>
                  ))}
                </>
              )}
            </>
          ) : (
            <LoadingView label="Thinking of a question…" />
          )}
        </Card>
      )}
    </Screen>
  );
}
