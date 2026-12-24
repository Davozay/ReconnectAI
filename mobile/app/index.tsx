/* Entry: branded loading screen while the session restores, app when
   signed in, marketing landing for visitors (mirrors web Landing). */

import { useState } from 'react';
import { Redirect, Link } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { ArrowRight, ScanSearch, ShieldCheck } from 'lucide-react-native';
import { useAuth } from '../src/context/useAuth';
import { useTheme } from '../src/context/ThemeContext';
import { LoadingScreen } from '../src/components/LoadingScreen';
import { MemoryArt } from '../src/components/MemoryArt';
import {
  Avatar,
  Btn,
  Card,
  Chip,
  H2,
  Logo,
  Muted,
  P,
  Row,
  Screen,
} from '../src/components/ui';

const TICKER = [
  'Maplewood Elementary ’98',
  '“Jo-Jo”',
  'Riverside Primary',
  'Sports day trophy',
  'Mrs. Whitfield’s class',
  'St. Anne’s High ’05',
];

const STEPS = [
  {
    n: '01',
    title: 'Share a photo or a memory',
    body: 'Upload an old class photo or write down what you remember — a nickname, a teacher, the walk to school. Everything stays private by default.',
  },
  {
    n: '02',
    title: 'Let the Memory Detective read the clues',
    body: 'AI extracts school names, dates, places, and details from your photo and notes. Never faces — we don’t do facial recognition, ever.',
  },
  {
    n: '03',
    title: 'Meet explainable matches',
    body: 'See people you may know, with clear reasons why — same school, same years, same stories. You both agree before connecting.',
  },
];

const PRIVACY = [
  { title: 'Opt-in discovery', body: 'Nobody can find you unless you switch discovery on.' },
  { title: 'Private-by-default photos', body: 'Uploads are visible to you alone until you share them.' },
  { title: 'No face database', body: 'We never identify people by face. Clues come from text, places, and stories you volunteer.' },
  { title: 'Mutual acceptance', body: 'A reconnection only happens when both sides say yes.' },
];

export default function Entry() {
  const { user, loading } = useAuth();
  const [splashOn, setSplashOn] = useState(true);

  if (!loading && !splashOn) {
    if (user) return <Redirect href="/(app)" />;
    return <LandingView />;
  }
  return <LoadingScreen ready={!loading} onExited={() => setSplashOn(false)} />;
}

function LandingView() {
  const { colors, fonts } = useTheme();

  return (
    <Screen>
      <Logo size="lg" />
      <Muted>For everyone you lost touch with</Muted>
      <P style={[styles.hero, { color: colors.text, fontFamily: fonts.displayHeavy }]}>
        Find the friends{' '}
        <P style={{ color: colors.accent, fontFamily: fonts.displayHeavy }}>time scattered.</P>
      </P>
      <P>
        ReConnect AI helps you rediscover childhood friends, former classmates and colleagues,
        and long-lost acquaintances — through old photographs, half-remembered nicknames, and
        the stories only you share.
      </P>

      <MemoryArt seed="reconnect-hero-collage" label="sports day ’98" height={180} />

      <Link href="/(auth)/signup" asChild>
        <Btn title="Start reconnecting" size="lg" block icon={ArrowRight} onPress={() => {}} />
      </Link>
      <Link href="/(app)/detective" asChild>
        <Btn
          title="Try the Detective"
          size="lg"
          block
          variant="outline"
          icon={ScanSearch}
          onPress={() => {}}
        />
      </Link>

      <Row>
        <View style={styles.proofAvatars}>
          {[
            { name: 'Maya R', color: '#6255e8' },
            { name: 'Daniel O', color: '#e85a4f' },
            { name: 'Priya S', color: '#16a34a' },
          ].map((a, i) => (
            <View key={a.name} style={i > 0 ? styles.overlap : undefined}>
              <Avatar name={a.name} size={32} color={a.color} />
            </View>
          ))}
        </View>
        <Muted>10+ memories shared by early members</Muted>
      </Row>

      <Row style={styles.wrap}>
        {TICKER.map((t) => (
          <Chip key={t} label={t} tone="neutral" />
        ))}
      </Row>

      {STEPS.map((s) => (
        <Card key={s.n}>
          <P style={[styles.stepNum, { color: colors.coral, fontFamily: fonts.displayHeavy }]}>
            {s.n}
          </P>
          <H2>{s.title}</H2>
          <P>{s.body}</P>
        </Card>
      ))}

      <Card>
        <Row>
          <ShieldCheck size={20} color={colors.green} />
          <H2>Privacy, built in</H2>
        </Row>
        {PRIVACY.map((p) => (
          <View key={p.title} style={styles.privacyRow}>
            <P style={{ fontFamily: fonts.bodySemibold }}>{p.title}</P>
            <Muted>{p.body}</Muted>
          </View>
        ))}
      </Card>

      <Link href="/(auth)/login" asChild>
        <Btn title="Have an account? Log in" variant="ghost" block onPress={() => {}} />
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { fontSize: 34, lineHeight: 40, letterSpacing: -0.5 },
  wrap: { flexWrap: 'wrap' },
  proofAvatars: { flexDirection: 'row' },
  overlap: { marginLeft: -10 },
  stepNum: { fontSize: 13, letterSpacing: 1 },
  privacyRow: { gap: 2 },
});
