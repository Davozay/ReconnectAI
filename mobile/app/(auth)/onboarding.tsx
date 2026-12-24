import { useState } from 'react';
import { Redirect, useRouter } from 'expo-router';
import { useAuth } from '../../src/context/useAuth';
import { useToast } from '../../src/context/ToastContext';
import { addSchool, upsertMyProfile } from '../../src/lib/db';
import { ArrowLeft, ArrowRight } from 'lucide-react-native';
import {
  Btn,
  ErrorText,
  Field,
  Logo,
  Muted,
  PageHead,
  Row,
  Screen,
  SwitchRow,
  errMessage,
} from '../../src/components/ui';

const STEPS = ['About you', 'Your schools', 'Discovery'];

export default function Onboarding() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { toast } = useToast();
  const [step, setStep] = useState(0);
  const [hometown, setHometown] = useState('');
  const [nickname, setNickname] = useState('');
  const [school, setSchool] = useState('');
  const [years, setYears] = useState('');
  const [discoverable, setDiscoverable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!loading && !user) return <Redirect href="/(auth)/login" />;

  const finish = async () => {
    setError('');
    setSaving(true);
    try {
      await upsertMyProfile({
        display_name: user?.name || 'Friend',
        hometown: hometown.trim(),
        nickname: nickname.trim(),
        discoverable,
      });
      if (school.trim()) {
        await addSchool({ school_name: school.trim(), years_label: years.trim() });
      }
      toast('Welcome to ReConnect — your profile is saved');
      router.replace('/(app)');
    } catch (err) {
      setError(errMessage(err, 'Could not save your profile. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Logo size="lg" />
      <Muted>
        Step {step + 1} of {STEPS.length} — {STEPS[step]}
      </Muted>
      {step === 0 && (
        <>
          <PageHead
            title="Where did you grow up?"
            sub="Your hometown and childhood nickname are the strongest threads for finding old friends."
          />
          <Field
            label="Hometown"
            value={hometown}
            onChangeText={setHometown}
            placeholder="e.g. Riverside"
          />
          <Field
            label="Childhood nickname (optional)"
            value={nickname}
            onChangeText={setNickname}
            placeholder="e.g. Jo-Jo"
          />
        </>
      )}
      {step === 1 && (
        <>
          <PageHead
            title="Where did you go to school?"
            sub="Add one school to start — you can add more from your profile later."
          />
          <Field
            label="School name"
            value={school}
            onChangeText={setSchool}
            placeholder="e.g. Maplewood Elementary"
          />
          <Field
            label="Years attended"
            value={years}
            onChangeText={setYears}
            placeholder="e.g. 1996 – 2001"
          />
        </>
      )}
      {step === 2 && (
        <>
          <PageHead
            title="Who can discover you?"
            sub="Discovery is off until you say otherwise. You can change this any time."
          />
          <SwitchRow
            title="Let old friends find me"
            detail="People with overlapping schools and years can see your display name and request to connect."
            value={discoverable}
            onChange={setDiscoverable}
          />
        </>
      )}
      <ErrorText message={error} />
      <Row>
        {step > 0 ? (
          <Btn title="Back" onPress={() => setStep((s) => s - 1)} variant="ghost" icon={ArrowLeft} />
        ) : null}
        <Btn
          title={step < STEPS.length - 1 ? 'Continue' : 'Enter ReConnect'}
          onPress={() => (step < STEPS.length - 1 ? setStep((s) => s + 1) : finish())}
          busy={saving}
          variant={step < STEPS.length - 1 ? 'primary' : 'amber'}
          icon={ArrowRight}
          style={{ flex: 1 }}
        />
      </Row>
    </Screen>
  );
}
