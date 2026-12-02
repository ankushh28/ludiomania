'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { api } from '@/lib/api';

function ResetForm() {
  const params = useSearchParams();
  // Keep the secret out of the address bar and browser history once it has been read.
  const [token] = useState(() => params.get('token') ?? '');
  useEffect(() => { if (token) window.history.replaceState(null, '', window.location.pathname); }, [token]);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const reset = useMutation({ mutationFn: () => api('/api/auth/reset', { body: { token, password } }) });
  const mismatch = again !== '' && again !== password;

  if (!token) {
    return (
      <div className="glass space-y-3 p-6">
        <h1 className="text-2xl font-black">Link not valid</h1>
        <p className="text-sm">Open the link from the email again, or <Link href="/forgot-password" className="underline">ask for a new one</Link>.</p>
      </div>
    );
  }
  if (reset.isSuccess) {
    return (
      <div className="glass space-y-3 p-6">
        <h1 className="text-2xl font-black">Password changed</h1>
        <p role="status" className="text-sm">You were signed out everywhere. Log in with your new password.</p>
        <Link href="/" className="btn w-full">Go to log in</Link>
      </div>
    );
  }
  return (
    <form className="glass space-y-4 p-6" onSubmit={(e) => { e.preventDefault(); if (!mismatch) reset.mutate(); }}>
      <h1 className="text-2xl font-black">Choose a new password</h1>
      <input className="input" type="password" autoComplete="new-password" placeholder="New password (8+ characters)" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
      <input className="input" type="password" autoComplete="new-password" placeholder="Repeat the password" required value={again} onChange={(e) => setAgain(e.target.value)} />
      {mismatch && <p role="alert" className="text-sm text-red-600 dark:text-red-300">The two passwords are different.</p>}
      {reset.error && (
        <p role="alert" className="rounded-xl bg-red-500/20 p-3 text-sm text-red-600 dark:text-red-300">
          {reset.error.message} <Link href="/forgot-password" className="underline">Get a new link</Link>
        </p>
      )}
      <button className="btn w-full" disabled={reset.isPending || mismatch}>{reset.isPending ? 'Saving…' : 'Change password'}</button>
    </form>
  );
}

export default function ResetPassword() {
  return <Suspense fallback={null}><ResetForm /></Suspense>;
}
