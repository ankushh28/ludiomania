'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

interface SessionRow { id: string; createdAt: string; ip: string; agent: string; mfa: boolean; current: boolean }
interface Security {
  provider: string; canUsePassword: boolean; totpEnabled: boolean; sessions: SessionRow[];
  email: { address: string; verified: boolean; canSend: boolean } | null;
}

/** A short, human label for a user-agent string ("Chrome on Windows"). Falls back to the raw start of the string. */
export function describeAgent(ua: string): string {
  if (!ua) return 'Unknown device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : null;
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad|iOS/.test(ua) ? 'iOS' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : null;
  return browser && os ? `${browser} on ${os}` : browser ?? os ?? ua.slice(0, 40);
}

export function SecurityPanel() {
  const qc = useQueryClient();
  const sec = useQuery({ queryKey: ['security'], queryFn: () => api<Security>('/api/auth/security') });
  const refresh = () => qc.invalidateQueries({ queryKey: ['security'] });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fail = (e: unknown) => setMsg({ ok: false, text: (e as Error).message });
  const done = (text: string) => { setMsg({ ok: true, text }); void refresh(); };

  const [pw, setPw] = useState({ current: '', next: '' });
  const changePw = useMutation({
    mutationFn: () => api('/api/auth/password', { method: 'POST', body: { currentPassword: pw.current, newPassword: pw.next } }),
    onSuccess: () => { setPw({ current: '', next: '' }); done('Password changed. Your other devices were signed out.'); },
    onError: fail,
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/api/auth/sessions/${id}`, { method: 'DELETE' }),
    onSuccess: () => done('Device signed out.'),
    onError: fail,
  });
  const others = useMutation({
    mutationFn: () => api('/api/auth/logout-others', { method: 'POST', body: {} }),
    onSuccess: () => done('All other devices were signed out.'),
    onError: fail,
  });

  const sendConfirmation = useMutation({
    mutationFn: () => api('/api/auth/verify/send', { method: 'POST', body: {} }),
    onSuccess: () => done('We sent you an email. Open the link in it to confirm your address.'),
    onError: fail,
  });

  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const start = useMutation({
    mutationFn: () => api<{ secret: string; otpauthUrl: string }>('/api/auth/2fa/setup', { method: 'POST', body: {} }),
    onSuccess: (r) => { setSetup(r); setMsg(null); },
    onError: fail,
  });
  const enable = useMutation({
    mutationFn: () => api<{ recoveryCodes: string[] }>('/api/auth/2fa/enable', { method: 'POST', body: { code } }),
    onSuccess: (r) => { setCodes(r.recoveryCodes); setSetup(null); setCode(''); done('Two-factor is on.'); },
    onError: fail,
  });
  const [off, setOff] = useState({ password: '', code: '' });
  const disable = useMutation({
    mutationFn: () => api('/api/auth/2fa/disable', { method: 'POST', body: { password: off.password, ...(/^\d{6}$/.test(off.code.trim()) ? { totp: off.code.trim() } : { recoveryCode: off.code.trim() }) } }),
    onSuccess: () => { setOff({ password: '', code: '' }); done('Two-factor is off.'); },
    onError: fail,
  });

  if (sec.isLoading) return <section className="glass p-6" aria-busy="true">Loading security settings…</section>;
  if (sec.error || !sec.data) return <section className="glass p-6" role="alert">Could not load security settings.</section>;
  const s = sec.data;

  return (
    <section className="glass space-y-4 p-6" aria-label="Account security">
      <h2 className="text-lg font-bold">Security</h2>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`rounded-xl p-2 text-sm ${msg.ok ? 'bg-emerald-500/20' : 'bg-red-500/20 text-red-600 dark:text-red-300'}`}>{msg.text}</p>}

      {s.email && (
        <div className="space-y-2">
          <h3 className="font-semibold">Email {s.email.verified ? '✅' : ''}</h3>
          <p className="text-sm">{s.email.address}</p>
          {s.email.verified ? (
            <p className="text-sm opacity-80">Confirmed. You can reset your password by email if you forget it.</p>
          ) : s.email.canSend ? (
            <>
              <p className="text-sm opacity-80">Confirm this address so you can reset your password by email if you ever forget it.</p>
              <button className="btn w-full" disabled={sendConfirmation.isPending} onClick={() => sendConfirmation.mutate()}>Send confirmation email</button>
            </>
          ) : <p className="text-sm opacity-80">Email confirmation is not available right now.</p>}
        </div>
      )}

      <div className="space-y-2">
        <h3 className="font-semibold">Signed-in devices</h3>
        <ul className="space-y-2">
          {s.sessions.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 rounded-xl bg-black/10 px-3 py-2 text-sm">
              <span>
                <b>{describeAgent(d.agent)}</b>{d.current && <span className="ml-2 rounded-full bg-emerald-500/30 px-2 text-xs">this device</span>}
                {d.mfa && <span className="ml-2 text-xs" title="Signed in with a two-factor code">🔐</span>}
                <br /><span className="text-xs opacity-70">{new Date(d.createdAt).toLocaleString()}{d.ip ? ` · ${d.ip}` : ''}</span>
              </span>
              {!d.current && <button className="btn-ghost text-xs" disabled={revoke.isPending} onClick={() => revoke.mutate(d.id)}>Sign out</button>}
            </li>
          ))}
        </ul>
        {s.sessions.length > 1 && <button className="btn-ghost w-full" disabled={others.isPending} onClick={() => others.mutate()}>Sign out all other devices</button>}
      </div>

      {s.canUsePassword ? (
        <>
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); changePw.mutate(); }}>
            <h3 className="font-semibold">Change password</h3>
            <input className="input" type="password" autoComplete="current-password" placeholder="Current password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
            <input className="input" type="password" autoComplete="new-password" placeholder="New password (8+ characters)" required minLength={8} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
            <button className="btn w-full" disabled={changePw.isPending}>Change password</button>
          </form>

          <div className="space-y-2">
            <h3 className="font-semibold">Two-factor sign-in {s.totpEnabled ? '✅' : ''}</h3>
            {!s.totpEnabled && !setup && (
              <>
                <p className="text-sm opacity-80">Ask for a code from an authenticator app (Google Authenticator, 1Password, Authy) when you log in with your password.</p>
                <button className="btn w-full" disabled={start.isPending} onClick={() => start.mutate()}>Set up two-factor</button>
              </>
            )}
            {setup && (
              <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); enable.mutate(); }}>
                <p className="text-sm">In your authenticator app choose “enter a setup key” and type this key, then enter the 6-digit code it shows.</p>
                <code className="block break-all rounded-xl bg-black/20 p-2 text-center font-mono text-sm tracking-widest" aria-label="Setup key">{setup.secret}</code>
                <a className="text-xs underline" href={setup.otpauthUrl}>Open in an authenticator app on this device</a>
                <input className="input" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} placeholder="6-digit code" aria-label="Verification code" required value={code} onChange={(e) => setCode(e.target.value)} />
                <button className="btn w-full" disabled={enable.isPending}>Turn on</button>
              </form>
            )}
            {codes && (
              <div className="space-y-2 rounded-xl bg-amber-500/20 p-3 text-sm" role="status">
                <b>Save these recovery codes now.</b> Each works once if you lose your phone. They will not be shown again.
                <ul className="grid grid-cols-2 gap-1 font-mono">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
                <button className="btn-ghost w-full" onClick={() => setCodes(null)}>I have saved them</button>
              </div>
            )}
            {s.totpEnabled && (
              <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); disable.mutate(); }}>
                <input className="input" type="password" autoComplete="current-password" placeholder="Password" required value={off.password} onChange={(e) => setOff({ ...off, password: e.target.value })} />
                <input className="input" inputMode="numeric" placeholder="Code or recovery code" required value={off.code} onChange={(e) => setOff({ ...off, code: e.target.value })} />
                <button className="btn-ghost w-full" disabled={disable.isPending}>Turn off two-factor</button>
              </form>
            )}
          </div>
        </>
      ) : (
        <p className="text-sm opacity-80">This account signs in with {s.provider === 'guest' ? 'no password (guest)' : s.provider}, so there is no password or two-factor code to manage here.</p>
      )}
    </section>
  );
}
