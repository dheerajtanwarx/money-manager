'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Field, Notice } from '@/components/ui';
import {
  changePassword, deleteAccount, errorMessage, listSessions, logout, me, onAccountChange, PASSWORD_MIN, resendVerification,
  restoreSession, revokeSession, type Account, type Session,
} from '@/lib/api';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function AccountView({ welcome }: { welcome: boolean }) {
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  const reload = useCallback(async () => {
    try {
      setAccount(await me());
      setSessions(await listSessions());
    } catch (e) {
      setMsg({ kind: 'error', text: errorMessage(e) });
    }
  }, []);

  useEffect(() => {
    const off = onAccountChange((a) => { if (!a) router.replace('/login'); });
    restoreSession()
      .then((a) => (a ? reload() : router.replace('/login')))
      .catch((e: unknown) => setMsg({ kind: 'error', text: errorMessage(e) }));
    return off;
  }, [reload, router]);

  if (!account) return <main className="shell"><p className="muted">Loading…</p>{msg ? <Notice kind={msg.kind}>{msg.text}</Notice> : null}</main>;

  const doResend = async () => {
    try { await resendVerification(); setMsg({ kind: 'success', text: `A new confirmation link was sent to ${account.email}.` }); }
    catch (e) { setMsg({ kind: 'error', text: errorMessage(e) }); }
  };
  const doRevoke = async (s: Session) => {
    if (!confirm(`Sign out ${s.deviceName ?? 'this device'}?`)) return;
    try { await revokeSession(s.id); await reload(); } catch (e) { setMsg({ kind: 'error', text: errorMessage(e) }); }
  };
  const doLogout = async () => {
    await logout().catch(() => undefined);
    router.replace('/login');
  };

  return (
    <>
      <header className="topbar">
        <span className="brand">Money Manager</span>
        <button onClick={() => void doLogout()}>Sign out</button>
      </header>
      <main className="page">
        {welcome ? <Notice kind="success">Welcome! Your account is ready. Sign in with the same email in the Android app to use both.</Notice> : null}
        {msg ? <Notice kind={msg.kind}>{msg.text}</Notice> : null}

        <section className="card">
          <h2>Account</h2>
          <div className="row">
            <div>
              <div>{account.email}</div>
              <div className="muted">Member since {new Date(account.createdAt).toLocaleDateString()}</div>
            </div>
            {account.emailVerified ? <span className="badge">Email confirmed</span> : null}
          </div>
          {!account.emailVerified ? (
            <Notice kind="warn">
              Please confirm your email using the link we sent you. <button className="link" onClick={() => void doResend()}>Send it again</button>
            </Notice>
          ) : null}
          <p className="muted">Your books will appear here once web access to your data is ready.</p>
        </section>

        <section className="card">
          <h2>Signed-in devices</h2>
          <div className="list">
            {sessions.map((s) => (
              <div key={s.id} className="row">
                <div>
                  <div>{s.deviceName ?? (s.platform === 'android' ? 'Android phone' : 'Web browser')}{s.current ? ' · this device' : ''}</div>
                  <div className="muted">{s.platform === 'android' ? 'Android' : 'Web'} · last active {when(s.lastUsedAt)}</div>
                </div>
                {!s.current ? <button className="secondary" onClick={() => void doRevoke(s)}>Sign out</button> : null}
              </div>
            ))}
          </div>
        </section>

        <ChangePassword onDone={(text) => { setMsg({ kind: 'success', text }); void reload(); }} />
        <DeleteAccount onDeleted={() => router.replace('/login')} />
      </main>
    </>
  );
}

function ChangePassword({ onDone }: { onDone: (msg: string) => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await changePassword(current, next);
      setCurrent(''); setNext('');
      onDone('Password changed. Your other devices were signed out.');
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return (
    <section className="card">
      <h2>Change password</h2>
      <form className="stack" onSubmit={submit}>
        <Field label="Current password" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        <Field label={`New password (at least ${PASSWORD_MIN} characters)`} type="password" autoComplete="new-password" required minLength={PASSWORD_MIN} maxLength={128}
          value={next} onChange={(e) => setNext(e.target.value)} />
        <Notice kind="error">{error}</Notice>
        <div><button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button></div>
      </form>
    </section>
  );
}

function DeleteAccount({ onDeleted }: { onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { await deleteAccount(password); onDeleted(); } catch (err) { setError(errorMessage(err)); setBusy(false); }
  };
  return (
    <section className="card">
      <h2>Delete account</h2>
      <p className="muted">Deletes your account and all data stored in the cloud. Data saved on your phone stays on the phone.</p>
      {open ? (
        <form className="stack" onSubmit={submit}>
          <Field label="Enter your password to confirm" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <Notice kind="error">{error}</Notice>
          <div className="row" style={{ justifyContent: 'flex-start' }}>
            <button type="submit" className="danger" disabled={busy}>{busy ? 'Deleting…' : 'Delete my account'}</button>
            <button type="button" className="secondary" onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <div><button className="danger" onClick={() => setOpen(true)}>Delete account…</button></div>
      )}
    </section>
  );
}
