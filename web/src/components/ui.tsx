'use client';

import Link from 'next/link';
import type { InputHTMLAttributes, ReactNode } from 'react';

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="shell">
      <Link href="/" className="logo">Money Manager</Link>
      <div className="card">
        <div>
          <h1>{title}</h1>
          {subtitle ? <p className="muted">{subtitle}</p> : null}
        </div>
        {children}
      </div>
      {footer ? <div className="muted">{footer}</div> : null}
    </main>
  );
}

export function Field({ label, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="field">
      {label}
      <input {...rest} />
    </label>
  );
}

export function Notice({ kind, children }: { kind: 'error' | 'success' | 'warn'; children: ReactNode }) {
  if (!children) return null;
  return <div className={`notice ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}
