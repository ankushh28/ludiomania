'use client';
import { Suspense, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuth } from '@/store/auth';

function Verify() {
  const token = useSearchParams().get('token') ?? '';
  const signedIn = useAuth((s) => !!s.token);
  const verify = useMutation({ mutationFn: () => api('/api/auth/verify', { body: { token } }) });
  const { mutate } = verify;
  const started = useRef(false);

  // Confirm once on arrival: a link is single-use, so React's double effect run must not spend it twice.
  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    mutate();
  }, [token, mutate]);

  const failed = verify.isError || !token;
  return (
    <div className="glass space-y-3 p-6 text-center">
      <h1 className="text-2xl font-black">{verify.isSuccess ? 'Email confirmed' : failed ? 'Link not valid' : 'Confirming…'}</h1>
      {verify.isSuccess && <p role="status" className="text-sm">Thanks! You can now reset your password by email if you ever forget it.</p>}
      {failed && <p role="alert" className="text-sm">{verify.error?.message ?? 'Open the link from the email again.'} You can ask for a new one from your profile.</p>}
      <Link href={signedIn ? '/profile' : '/'} className="btn w-full">{signedIn ? 'Back to my profile' : 'Go to Ludomania'}</Link>
    </div>
  );
}

export default function VerifyEmail() {
  return <Suspense fallback={null}><Verify /></Suspense>;
}
