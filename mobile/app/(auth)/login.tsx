import { useState } from 'react';
import { Link, Redirect, useRouter } from 'expo-router';
import { useAuth } from '../../src/context/useAuth';
import { useToast } from '../../src/context/ToastContext';
import { ArrowRight } from 'lucide-react-native';
import { Btn, ErrorText, Field, Logo, PageHead, Screen } from '../../src/components/ui';

function friendlyError(message: string): string {
  if (/invalid login credentials/i.test(message)) {
    return 'That email and password do not match. Try again or reset your password.';
  }
  if (/email not confirmed/i.test(message)) {
    return 'Please confirm your email first — check your inbox for the link.';
  }
  if (/rate limit/i.test(message)) {
    return 'Too many attempts. Wait a minute and try again.';
  }
  return message;
}

export default function Login() {
  const router = useRouter();
  const { user, loading, signIn, configured } = useAuth();
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!loading && user) return <Redirect href="/(app)" />;

  const submit = async () => {
    setError('');
    setBusy(true);
    try {
      await signIn(email, password);
      toast('Welcome back!');
      router.replace('/(app)');
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : 'Something went wrong.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Logo size="lg" />
      <PageHead title="Welcome back" sub="Log in to keep rediscovering the people who shaped you." />
      {!configured && (
        <ErrorText message="Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in mobile/.env." />
      )}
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
        placeholder="Your password"
        secure
      />
      <ErrorText message={error} />
      <Btn
        title="Log in"
        onPress={submit}
        busy={busy}
        disabled={!email || !password}
        block
        size="lg"
        icon={ArrowRight}
      />
      <Link href="/(auth)/reset-password" asChild>
        <Btn title="Forgot password?" onPress={() => {}} variant="ghost" block />
      </Link>
      <Link href="/(auth)/signup" asChild>
        <Btn title="New here? Create an account" onPress={() => {}} variant="outline" block />
      </Link>
    </Screen>
  );
}
