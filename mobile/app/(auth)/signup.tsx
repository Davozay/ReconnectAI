import { useState } from 'react';
import { Link, Redirect, useRouter } from 'expo-router';
import { useAuth } from '../../src/context/useAuth';
import { useToast } from '../../src/context/ToastContext';
import { PASSWORD_RULES, validatePassword } from '../../src/lib/password';
import { ArrowRight, Check } from 'lucide-react-native';
import { Btn, Card, ErrorText, Field, Logo, Muted, P, PageHead, Row, Screen } from '../../src/components/ui';

function friendlyError(message: string): string {
  if (/already registered|already exists/i.test(message)) {
    return 'That email already has an account. Try logging in instead.';
  }
  if (/rate limit/i.test(message)) {
    return 'Too many attempts. Wait a minute and try again.';
  }
  return message;
}

export default function Signup() {
  const router = useRouter();
  const { user, loading, signUp, resendConfirmation, configured } = useAuth();
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkEmail, setCheckEmail] = useState(false);
  const [resendCooling, setResendCooling] = useState(false);

  if (!loading && user && !checkEmail) return <Redirect href="/(app)" />;

  const submit = async () => {
    setError('');
    const { valid, failed } = validatePassword(password);
    if (!valid) {
      setError(`Password needs: ${failed.map((r) => r.label).join(', ')}.`);
      return;
    }
    setBusy(true);
    try {
      const { emailConfirmationRequired } = await signUp(email, password, name);
      if (emailConfirmationRequired) {
        setCheckEmail(true);
      } else {
        toast('Welcome to ReConnect!');
        router.replace('/(auth)/onboarding');
      }
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : 'Something went wrong.'));
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setError('');
    setResendCooling(true);
    setTimeout(() => setResendCooling(false), 60000);
    try {
      await resendConfirmation(email);
      toast('Confirmation email sent');
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : 'Something went wrong.'));
    }
  };

  if (checkEmail) {
    return (
      <Screen>
        <Logo size="lg" />
        <PageHead title="Check your inbox" sub={`We sent a confirmation link to ${email.trim()}. Open it, then come back and log in.`} />
        <ErrorText message={error} />
        <Btn
          title={resendCooling ? 'Email sent — wait a minute to resend' : 'Resend email'}
          onPress={resend}
          disabled={resendCooling}
          variant="ghost"
        />
        <Link href="/(auth)/login" asChild>
          <Btn title="Back to log in" onPress={() => {}} />
        </Link>
      </Screen>
    );
  }

  return (
    <Screen>
      <Logo size="lg" />
      <PageHead title="Create your account" sub="Free forever. Your memories stay yours." />
      {!configured && (
        <ErrorText message="Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in mobile/.env." />
      )}
      <Field
        label="Display name"
        value={name}
        onChangeText={setName}
        placeholder="e.g. Jo Rivera"
        autoCap="words"
      />
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        keyboard="email-address"
        autoCap="none"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        placeholder="8+ characters, mixed case, number, symbol"
        secure
      />
      <Card>
        {PASSWORD_RULES.map((rule) => {
          const pass = rule.test(password);
          return (
            <Row key={rule.id}>
              <Check size={15} color={pass ? '#16a34a' : '#8e8e99'} />
              <Muted>{rule.label}</Muted>
            </Row>
          );
        })}
      </Card>
      <ErrorText message={error} />
      <Btn
        title="Sign up"
        onPress={submit}
        busy={busy}
        disabled={!email || !password}
        block
        size="lg"
        icon={ArrowRight}
      />
      <Link href="/(auth)/login" asChild>
        <Btn title="Have an account? Log in" onPress={() => {}} variant="outline" block />
      </Link>
    </Screen>
  );
}
