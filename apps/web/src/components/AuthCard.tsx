'use client';
import { useCallback, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api, ApiError, AuthResult } from '@/lib/api';
import { useAuth } from '@/store/auth';
import { play } from '@/lib/sound';
import { SocialButtons } from '@/components/SocialButtons';
import { fetchProviders } from '@/lib/social';
import { useT } from '@/lib/i18n';
import { LogoMark } from '@/components/Logo';

type Tab = 'guest' | 'login' | 'signup';

export function AuthCard() {
  const t = useT();
  const setSession = useAuth((s) => s.setSession);
  const [tab, setTab] = useState<Tab>('guest');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // Set once the server says this account uses two-factor; the same form then also asks for the code.
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState('');
  const { data: providers } = useQuery({ queryKey: ['auth-providers'], queryFn: fetchProviders, staleTime: 5 * 60_000, retry: 1 });

  // Stable identity: SocialButtons re-initialises the provider SDKs whenever this changes.
  const onSocial = useCallback((r: AuthResult) => {
    play('reward');
    setSession(r.token, r.user);
  }, [setSession]);

  const auth = useMutation({
    mutationFn: () => {
      if (tab === 'guest') return api<AuthResult>('/api/auth/guest', { body: name ? { name } : {} });
      if (tab === 'login') {
        const c = code.trim();
        const second = !c ? {} : /^\d{6}$/.test(c) ? { totp: c } : { recoveryCode: c };
        return api<AuthResult>('/api/auth/login', { body: { email, password, ...second } });
      }
      return api<AuthResult>('/api/auth/register', { body: { name, email, password } });
    },
    onSuccess: (r) => {
      play('reward');
      setSession(r.token, r.user);
    },
    onError: (e) => { if (e instanceof ApiError && e.code === 'TOTP_REQUIRED') setNeedCode(true); },
  });

  return (
    <motion.form
      initial={{ opacity: 0, scale: 0.92, y: 24 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 220, damping: 20 }}
      onSubmit={(e) => { e.preventDefault(); auth.mutate(); }}
      className="glass mx-auto w-full max-w-md space-y-4 p-6"
    >
      <motion.div animate={{ rotate: [0, 8, -8, 0] }} transition={{ repeat: Infinity, duration: 3 }} className="flex justify-center"><LogoMark size={72} /></motion.div>
      <h2 className="text-center text-3xl font-extrabold">{t('auth.title')}</h2>
      <div className="grid grid-cols-3 gap-2 rounded-2xl bg-black/10 p-1 text-sm font-bold">
        {(['guest', 'login', 'signup'] as Tab[]).map((tabName) => (
          <button key={tabName} type="button" onClick={() => { play('click'); setTab(tabName); setNeedCode(false); setCode(''); auth.reset(); }}
            className={`rounded-xl py-2 capitalize transition ${tab === tabName ? 'bg-white text-slate-900 shadow' : ''}`}>
            {tabName === 'guest' ? t('auth.guest') : tabName === 'login' ? t('auth.login') : t('auth.signup')}
          </button>
        ))}
      </div>
      {(tab === 'guest' || tab === 'signup') && (
        <input className="input" placeholder={tab === 'guest' ? t('auth.nicknameOptional') : t('auth.nickname')} value={name} minLength={2} maxLength={24}
          required={tab === 'signup'} onChange={(e) => setName(e.target.value)} />
      )}
      {tab !== 'guest' && (
        <>
          <input className="input" type="email" placeholder={t('auth.email')} required value={email} onChange={(e) => setEmail(e.target.value)} />
          <input className="input" type="password" placeholder={t('auth.password')} required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        </>
      )}
      {tab === 'login' && needCode && (
        <input className="input" inputMode="numeric" autoComplete="one-time-code" autoFocus placeholder="6-digit code (or a recovery code)" aria-label="Two-factor code"
          value={code} maxLength={40} onChange={(e) => setCode(e.target.value)} />
      )}
      {tab === 'login' && providers?.email && <p className="text-right text-sm"><Link href="/forgot-password" className="font-semibold underline">{t('auth.forgot')}</Link></p>}
      {auth.error && !(auth.error instanceof ApiError && auth.error.code === 'TOTP_REQUIRED') && <p role="alert" className="rounded-xl bg-red-500/20 p-3 text-sm text-red-600 dark:text-red-300">{auth.error.message}</p>}
      <button className="btn w-full" disabled={auth.isPending}>{auth.isPending ? t('auth.pleaseWait') : tab === 'guest' ? t('auth.playAsGuest') : tab === 'login' ? t('auth.login') : t('auth.createAccount')}</button>
      <SocialButtons onSuccess={onSocial} />
    </motion.form>
  );
}
