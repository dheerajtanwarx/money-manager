'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { restoreSession } from '@/lib/api';

/** Sends signed-in visitors to their account, everyone else to sign in. */
export default function Home() {
  const router = useRouter();
  useEffect(() => {
    restoreSession()
      .then((a) => router.replace(a ? '/account' : '/login'))
      .catch(() => router.replace('/login'));
  }, [router]);
  return <main className="shell"><p className="muted">Loading…</p></main>;
}
