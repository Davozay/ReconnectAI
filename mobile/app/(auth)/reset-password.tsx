import { useState } from 'react';
import { Link } from 'expo-router';
import { useAuth } from '../../src/context/useAuth';
import { Btn, ErrorText, Field, Logo, PageHead, Screen } from '../../src/components/ui';

export default function ResetPassword() {
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const submit = async () => {
    setError('');
    setBusy(true);
    try {
      await resetPassword(email);
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <Screen>
        <Logo size="lg" />
        <PageHead
          title="Reset link sent"
          sub={`If ${email.trim()} has an account, a reset link is on its way. Open it on any device to choose a new password, then log in here.`}
        />
        <Link href="/(auth)/login" asChild>
          <Btn title="Back to log in" onPress={() => {}} block />
        </Link>
      </Screen>
    );
  }

  return (
    <Screen>
      <Logo size="lg" />
      <PageHead title="Reset password" sub="Enter your account email and we will send you a reset link." />
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        keyboard="email-address"
        autoCap="none"
      />
      <ErrorText message={error} />
      <Btn title="Send reset link" onPress={submit} busy={busy} disabled={!email} block size="lg" />
      <Link href="/(auth)/login" asChild>
        <Btn title="Back to log in" onPress={() => {}} variant="ghost" block />
      </Link>
    </Screen>
  );
}
