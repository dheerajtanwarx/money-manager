'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { AuthShell, Field, Notice } from '@/components/ui';
import { errorMessage, forgotPassword } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { await forgotPassword(email); setSent(true); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <AuthShell title="Reset password" subtitle="We will email you a link to choose a new password." footer={<Link href="/login">Back to sign in</Link>}>
      {sent ? (
        <Notice kind="success">If an account exists for {email}, a reset link is on its way. It expires in 1 hour.</Notice>
      ) : (
        <form className="stack" onSubmit={submit}>
          <Field label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Notice kind="error">{error}</Notice>
          <button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
        </form>
      )}
    </AuthShell>
  );
}
