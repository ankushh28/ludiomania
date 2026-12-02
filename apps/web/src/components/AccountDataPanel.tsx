'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, downloadFile } from '@/lib/api';
import { useAuth } from '@/store/auth';

/** "Account and data": download everything we hold about you, or delete the account. */
export function AccountDataPanel() {
  const router = useRouter();
  const logout = useAuth((s) => s.logout);
  // Same query as the security panel (shared cache): tells us whether this account has a password and a second factor.
  const sec = useQuery({ queryKey: ['security'], queryFn: () => api<{ canUsePassword: boolean; totpEnabled: boolean }>('/api/auth/security') });
  const [confirming, setConfirming] = useState(false);
  const [form, setForm] = useState({ confirm: '', password: '', code: '' });

  const download = useMutation({ mutationFn: () => downloadFile('/api/users/me/export', 'ludomania-my-data.json') });
  const remove = useMutation({
    mutationFn: () => api('/api/users/me', {
      method: 'DELETE',
      body: {
        confirm: form.confirm,
        ...(sec.data?.canUsePassword ? { password: form.password } : {}),
        ...(sec.data?.totpEnabled ? (/^\d{6}$/.test(form.code.trim()) ? { totp: form.code.trim() } : { recoveryCode: form.code.trim() }) : {}),
      },
    }),
    onSuccess: () => { logout(); router.replace('/'); },
  });

  return (
    <section className="glass space-y-4 p-6" aria-label="Account and data">
      <h2 className="text-lg font-bold">Account and data</h2>

      <div className="space-y-2">
        <h3 className="font-semibold">Download my data</h3>
        <p className="text-sm opacity-80">A file with your profile, match history, coin and gem history, friends and reports you sent.</p>
        {download.error && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{download.error.message}</p>}
        <button className="btn-ghost w-full" disabled={download.isPending} onClick={() => download.mutate()}>{download.isPending ? 'Preparing…' : 'Download my data'}</button>
      </div>

      <div className="space-y-2 rounded-2xl border border-red-500/40 bg-red-500/10 p-4">
        <h3 className="font-semibold text-red-600 dark:text-red-300">Delete my account</h3>
        <p className="text-sm opacity-90">
          Your name, email, sign-in details, coins, items, achievements and friends are removed right away. Your match and coin history stay without your name. This cannot be undone.
        </p>
        {!confirming ? (
          <button className="btn-ghost w-full !border-red-500/50" onClick={() => setConfirming(true)}>I want to delete my account</button>
        ) : (
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); remove.mutate(); }}>
            {sec.data?.canUsePassword && (
              <input className="input" type="password" autoComplete="current-password" placeholder="Your password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            )}
            {sec.data?.totpEnabled && (
              <input className="input" inputMode="numeric" placeholder="Two-factor code or recovery code" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
            )}
            <input className="input" placeholder="Type DELETE to confirm" required aria-label="Type DELETE to confirm" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
            {remove.error && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{remove.error.message}</p>}
            <div className="flex gap-2">
              <button type="button" className="btn-ghost flex-1" onClick={() => { setConfirming(false); remove.reset(); }}>Keep my account</button>
              <button className="flex-1 rounded-2xl bg-red-600 px-4 py-3 font-black text-white shadow-[0_4px_0_#7f1d1d] disabled:opacity-50" disabled={remove.isPending || form.confirm !== 'DELETE'}>
                {remove.isPending ? 'Deleting…' : 'Delete forever'}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
