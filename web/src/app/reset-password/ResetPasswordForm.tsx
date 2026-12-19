'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { AuthShell, Field, Notice } from '@/components/ui';
import { errorMessage, PASSWORD_MIN, resetPassword } from '@/lib/api';

export function ResetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirm) { setError('The two passwords do not match.'); return; }
    setBusy(true);
    setError('');
    try { await resetPassword(token, password); setDone(true); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  if (!token) {
    return <AuthShell title="Reset password"><Notice kind="error">This link is incomplete. Open the link from the email again.</Notice><Link href="/forgot-password">Request a new link</Link></AuthShell>;
  }
  return (
    <AuthShell title="Choose a new password">
      {done ? (
        <>
          <Notice kind="success">Password changed. For your safety, all your devices have been signed out.</Notice>
          <Link href="/login">Sign in</Link>
        </>
      ) : (
        <form className="stack" onSubmit={submit}>
          <Field label={`New password (at least ${PASSWORD_MIN} characters)`} type="password" autoComplete="new-password" required minLength={PASSWORD_MIN} maxLength={128}
            value={password} onChange={(e) => setPassword(e.target.value)} />
          <Field label="Repeat new password" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          <Notice kind="error">{error}</Notice>
          <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
        </form>
      )}
    </AuthShell>
  );
}
