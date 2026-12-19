'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AuthShell, Field, Notice } from '@/components/ui';
import { errorMessage, PASSWORD_MIN, register } from '@/lib/api';

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirm) { setError('The two passwords do not match.'); return; }
    setBusy(true);
    setError('');
    try {
      await register(email, password);
      router.replace('/account?welcome=1');
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Create account" subtitle="One account for your phone and the web." footer={<>Already have an account? <Link href="/login">Sign in</Link></>}>
      <form className="stack" onSubmit={submit}>
        <Field label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label={`Password (at least ${PASSWORD_MIN} characters)`} type="password" autoComplete="new-password" required minLength={PASSWORD_MIN} maxLength={128}
          value={password} onChange={(e) => setPassword(e.target.value)} />
        <Field label="Repeat password" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <Notice kind="error">{error}</Notice>
        <button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
      </form>
    </AuthShell>
  );
}
