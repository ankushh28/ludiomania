'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation } from '@tanstack/react-query';
import { api } from '@/lib/api';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const send = useMutation({ mutationFn: () => api('/api/auth/forgot', { body: { email } }) });

  return (
    <form className="glass space-y-4 p-6" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
      <h1 className="text-2xl font-black">Forgot your password?</h1>
      {send.isSuccess ? (
        <p role="status" className="rounded-xl bg-emerald-500/20 p-3 text-sm">
          If an account uses <b>{email}</b>, we have sent a link to reset the password. It works once and expires in 30 minutes. Check your spam folder too.
        </p>
      ) : (
        <>
          <p className="text-sm opacity-80">Enter the email you signed up with and we will send you a link to choose a new password.</p>
          <input className="input" type="email" autoComplete="email" placeholder="Email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          {send.error && <p role="alert" className="rounded-xl bg-red-500/20 p-3 text-sm text-red-600 dark:text-red-300">{send.error.message}</p>}
          <button className="btn w-full" disabled={send.isPending}>{send.isPending ? 'Sending…' : 'Send reset link'}</button>
        </>
      )}
      <p className="text-center text-sm"><Link href="/" className="underline">Back to log in</Link></p>
    </form>
  );
}
