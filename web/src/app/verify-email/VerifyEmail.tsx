'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AuthShell, Notice } from '@/components/ui';
import { errorMessage, verifyEmail } from '@/lib/api';

/**
 * Confirms only on a click, not on page load: mail scanners that open links must not use up the token,
 * and React's development double-render must not send it twice.
 */
export function VerifyEmail({ token }: { token: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [error, setError] = useState('');

  const confirm = async () => {
    setState('busy');
    setError('');
    try { await verifyEmail(token); setState('done'); } catch (err) { setError(errorMessage(err)); setState('idle'); }
  };

  return (
    <AuthShell title="Confirm your email" footer={<Link href="/">Go to Money Manager</Link>}>
      {!token ? <Notice kind="error">This link is incomplete. Open the link from the email again.</Notice>
        : state === 'done' ? <Notice kind="success">Thank you, your email is confirmed.</Notice>
        : (
          <>
            <p className="muted">Click below to confirm this email address for your Money Manager account.</p>
            <Notice kind="error">{error}</Notice>
            <button onClick={() => void confirm()} disabled={state === 'busy'}>{state === 'busy' ? 'Confirming…' : 'Confirm my email'}</button>
          </>
        )}
    </AuthShell>
  );
}
