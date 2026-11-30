'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { COOKIE_SESSION_TOKEN, can, isStaff, type Permission } from '@ludo/shared';
import { API_URL, api } from '@/lib/api';
import { useAuth } from '@/store/auth';
import { Splash } from '@/components/Splash';
import { TopBar } from '@/components/TopBar';

type Tab = 'overview' | 'reports' | 'users' | 'tournaments' | 'season' | 'matches' | 'logs';
const TABS: Tab[] = ['overview', 'reports', 'users', 'tournaments', 'season', 'matches', 'logs'];
/** Which permission each tab needs; the server enforces the same rules, this only hides what would be refused. */
const TAB_PERMISSION: Record<Tab, Permission> = {
  overview: 'stats.view', reports: 'reports.review', users: 'users.list', tournaments: 'tournaments.manage', season: 'season.manage', matches: 'matches.view', logs: 'logs.view',
};

interface Stats { users: number; banned: number; online: number; openReports: number; matches24h: number; signups: { day: string; count: number }[]; matches: { day: string; count: number }[] }
interface ReportRow { _id: string; reason: string; details: string; roomCode?: string; createdAt: string; reporter?: { name: string }; target?: { _id: string; name: string; banned: boolean }; openReportsAgainstTarget: number }
interface UserRow { id: string; name: string; email?: string; provider: string; role: string; banned: boolean; online: boolean; coins: number; diamonds: number; stats: { played: number; won: number }; createdAt: string }
interface MatchRow { _id: string; code: string; mode: string; endedAt: string; moves: number; players: { name: string; rank: number; isBot: boolean }[] }
interface LogRow { _id: string; action: string; details: string; createdAt: string; admin?: { name: string }; target?: { name: string } }

function Bars({ title, data }: { title: string; data: { day: string; count: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="glass space-y-3 p-5">
      <h3 className="font-bold">{title}</h3>
      <div className="flex h-32 items-end gap-2" role="img" aria-label={`${title}: ${data.map((d) => `${d.day} ${d.count}`).join(', ')}`}>
        {data.map((d) => (
          <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
            <span className="text-xs font-semibold">{d.count}</span>
            <motion.div className="w-full rounded-t-lg bg-gradient-to-t from-indigo-500 to-pink-500" initial={{ height: 0 }} animate={{ height: `${(d.count / max) * 100}%` }} style={{ minHeight: 2 }} />
            <span className="text-[10px] opacity-60">{d.day.slice(5)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface Dialog { title: string; fields: { key: string; label: string; type?: 'text' | 'number'; optional?: boolean }[]; submit: (v: Record<string, string>) => Promise<unknown>; danger?: boolean }

function ActionDialog({ dialog, onClose }: { dialog: Dialog | null; onClose: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const run = useMutation({ mutationFn: () => dialog!.submit(values), onSuccess: () => { setValues({}); onClose(); } });
  const close = () => { setValues({}); run.reset(); onClose(); };
  return (
    <AnimatePresence>
      {dialog && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[70] grid place-items-center bg-black/60 p-4" onClick={close}>
          <motion.form role="dialog" aria-modal="true" aria-label={dialog.title} initial={{ scale: 0.92 }} animate={{ scale: 1 }} exit={{ scale: 0.92 }} onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => { e.preventDefault(); run.mutate(); }} className="glass w-full max-w-sm space-y-3 p-6">
            <h2 className="text-lg font-extrabold">{dialog.title}</h2>
            {dialog.fields.map((f) => (
              <label key={f.key} className="block text-sm font-semibold">{f.label}
                <input className="input mt-1" type={f.type ?? 'text'} required={!f.optional} value={values[f.key] ?? ''} onChange={(e) => setValues({ ...values, [f.key]: e.target.value })} />
              </label>
            ))}
            {run.error && <p role="alert" className="rounded-xl bg-red-500/20 p-2 text-sm text-red-600 dark:text-red-300">{run.error.message}</p>}
            <div className="flex gap-2">
              <button type="button" className="btn-ghost flex-1" onClick={close}>Cancel</button>
              <button className="btn flex-1" disabled={run.isPending} style={dialog.danger ? { background: '#dc2626' } : undefined}>{run.isPending ? '…' : 'Confirm'}</button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function AdminPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { token, user } = useAuth();
  const [tab, setTab] = useState<Tab>('overview');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const isAdmin = isStaff(user?.role);
  const enabled = !!token && isAdmin;
  const allowedTabs = TABS.filter((t) => can(user?.role, TAB_PERMISSION[t]));
  useEffect(() => { if (allowedTabs.length > 0 && !allowedTabs.includes(tab)) setTab(allowedTabs[0]); });  // eslint-disable-line react-hooks/exhaustive-deps
  const canDo = (p: Permission) => can(user?.role, p);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['admin'] }); };

  const stats = useQuery({ queryKey: ['admin', 'stats'], queryFn: () => api<Stats>('/api/admin/stats'), enabled: enabled && tab === 'overview', refetchInterval: 15000 });
  const reports = useQuery({ queryKey: ['admin', 'reports'], queryFn: () => api<ReportRow[]>('/api/admin/reports?status=open'), enabled: enabled && tab === 'reports' });
  const users = useQuery({ queryKey: ['admin', 'users', query, page], queryFn: () => api<{ total: number; users: UserRow[] }>(`/api/admin/users?q=${encodeURIComponent(query)}&page=${page}`), enabled: enabled && tab === 'users' });
  const matches = useQuery({ queryKey: ['admin', 'matches'], queryFn: () => api<MatchRow[]>('/api/admin/matches'), enabled: enabled && tab === 'matches' });
  const logs = useQuery({ queryKey: ['admin', 'logs'], queryFn: () => api<LogRow[]>('/api/admin/logs'), enabled: enabled && tab === 'logs' });

  const resolve = useMutation({
    mutationFn: (v: { id: string; status: 'actioned' | 'dismissed'; ban?: boolean; note?: string }) => api(`/api/admin/reports/${v.id}`, { method: 'PATCH', body: { status: v.status, ban: v.ban, note: v.note || undefined } }),
    onSuccess: refresh,
  });
  const tournaments = useQuery({ queryKey: ['admin', 'tournaments'], queryFn: () => api<{ active: { id: string; name: string; size: number; entryFee: number; status: string; startsAt: string; players: number }[] }>('/api/tournaments'), enabled: enabled && tab === 'tournaments' });
  const [tForm, setTForm] = useState({ name: '', size: '8', entryFee: '100', startsAt: '' });
  const createT = useMutation({
    mutationFn: () => api('/api/admin/tournaments', { body: { name: tForm.name, size: Number(tForm.size), entryFee: Number(tForm.entryFee), startsAt: new Date(tForm.startsAt).toISOString() } }),
    onSuccess: () => { setTForm({ ...tForm, name: '' }); refresh(); },
  });
  const tAction = useMutation({ mutationFn: (v: { id: string; kind: 'cancel' | 'start' }) => api(`/api/admin/tournaments/${v.id}/${v.kind}`, { method: 'POST', body: {} }), onSuccess: refresh });
  const seasons = useQuery({ queryKey: ['admin', 'seasons'], queryFn: () => api<{ _id: string; number: number; name: string; startsAt: string; endsAt: string }[]>('/api/admin/seasons'), enabled: enabled && tab === 'season' });
  const [sForm, setSForm] = useState({ name: '', endsAt: '' });
  const createS = useMutation({
    mutationFn: () => api('/api/admin/seasons', { body: { name: sForm.name, endsAt: new Date(sForm.endsAt).toISOString() } }),
    onSuccess: () => { setSForm({ name: '', endsAt: '' }); refresh(); },
  });
  const unban = useMutation({ mutationFn: (id: string) => api(`/api/admin/users/${id}/unban`, { method: 'POST', body: {} }), onSuccess: refresh });

  const hydrated = useAuth((st) => st.hydrated);
  if (!hydrated) return <Splash />;
  if (!token || !user) return <div className="glass mt-20 p-6 text-center">Please sign in. <button className="btn mt-3" onClick={() => router.push('/')}>Go to lobby</button></div>;
  if (!isAdmin) return <div className="glass mx-auto mt-20 max-w-md p-6 text-center">You do not have access to the staff dashboard.<br /><button className="btn mt-3" onClick={() => router.push('/')}>Back to lobby</button></div>;

  const small = 'btn-ghost !px-3 !py-1 text-xs';
  const time = (s: string) => new Date(s).toLocaleString();

  return (
    <>
      <TopBar />
      <h1 className="mb-4 text-3xl font-extrabold">🛡️ {user.role === 'moderator' ? 'Moderation' : 'Admin'}</h1>
      <div className="mb-4 flex gap-2 overflow-x-auto" role="tablist">
        {allowedTabs.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`rounded-2xl px-4 py-2 font-bold capitalize ${tab === t ? 'bg-gradient-to-r from-indigo-500 to-pink-500 text-white' : 'bg-white/50 dark:bg-white/10'}`}>
            {t}{t === 'reports' && stats.data?.openReports ? ` (${stats.data.openReports})` : ''}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-4">
          {stats.isLoading && <p>Loading…</p>}
          {stats.data && (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                {[['Players', stats.data.users], ['Online now', stats.data.online], ['Matches (24h)', stats.data.matches24h], ['Open reports', stats.data.openReports], ['Banned', stats.data.banned]].map(([k, v]) => (
                  <motion.div key={k} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="glass p-4 text-center"><div className="text-3xl font-black">{v}</div><div className="text-xs opacity-70">{k}</div></motion.div>
                ))}
              </div>
              <div className="grid gap-4 md:grid-cols-2"><Bars title="New players (7 days)" data={stats.data.signups} /><Bars title="Matches finished (7 days)" data={stats.data.matches} /></div>
            </>
          )}
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-3">
          {reports.data?.length === 0 && <p className="glass p-6">No open reports 🎉</p>}
          <AnimatePresence>
            {reports.data?.map((r) => (
              <motion.div key={r._id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: 40 }} className="glass space-y-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p><b>{r.target?.name ?? 'Deleted user'}</b> reported for <b>{r.reason}</b> by {r.reporter?.name ?? 'unknown'}</p>
                  <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-xs font-bold">{r.openReportsAgainstTarget} open vs. target</span>
                </div>
                {r.details && <p className="rounded-xl bg-black/10 p-2 text-sm">{r.details}</p>}
                <p className="text-xs opacity-60">{time(r.createdAt)}{r.roomCode ? ` · room ${r.roomCode}` : ''}</p>
                <div className="flex flex-wrap gap-2">
                  <button className={small} onClick={() => resolve.mutate({ id: r._id, status: 'dismissed' })}>Dismiss</button>
                  <button className={small} onClick={() => resolve.mutate({ id: r._id, status: 'actioned' })}>Mark actioned</button>
                  {!r.target?.banned && <button className={`${small} !text-red-500`} onClick={() => { if (confirm(`Ban ${r.target?.name}?`)) resolve.mutate({ id: r._id, status: 'actioned', ban: true, note: 'Banned from report' }); }}>Ban player</button>}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          {resolve.error && <p role="alert" className="text-sm text-red-500">{resolve.error.message}</p>}
        </div>
      )}

      {tab === 'users' && (
        <div className="space-y-3">
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setPage(0); setQuery(search.trim()); }}>
            <input className="input" placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
            <button className="btn">Search</button>
          </form>
          <div className="space-y-2">
            {users.data?.users.map((u) => (
              <div key={u.id} className="glass flex flex-wrap items-center gap-3 p-3">
                <span className={`h-2.5 w-2.5 rounded-full ${u.online ? 'bg-green-500' : 'bg-slate-400'}`} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{u.name} {u.role === 'admin' && '🛡️'}{u.role === 'moderator' && '🔰'} {u.banned && <span className="rounded bg-red-500/30 px-1 text-xs">banned</span>}</p>
                  <p className="truncate text-xs opacity-70">{u.email ?? u.provider} · 🪙{u.coins} 💎{u.diamonds} · {u.stats.won}/{u.stats.played} wins</p>
                </div>
                {canDo('economy.grant') && <button className={small} onClick={() => setDialog({
                  title: `Adjust balance: ${u.name}`, fields: [{ key: 'coins', label: 'Coins (+/-)', type: 'number', optional: true }, { key: 'diamonds', label: 'Diamonds (+/-)', type: 'number', optional: true }, { key: 'reason', label: 'Reason' }],
                  submit: async (v) => { await api(`/api/admin/users/${u.id}/grant`, { body: { coins: Number(v.coins || 0), diamonds: Number(v.diamonds || 0), reason: v.reason } }); refresh(); },
                })}>Grant</button>}
                {canDo('roles.manage') && u.id !== user.id && u.provider !== 'guest' && <button className={small} onClick={() => setDialog({
                  title: `Change role: ${u.name} (now ${u.role})`, fields: [{ key: 'role', label: 'New role: user, moderator or admin' }, { key: 'reason', label: 'Reason' }],
                  submit: async (v) => { await api(`/api/admin/users/${u.id}/role`, { body: { role: v.role.trim().toLowerCase(), reason: v.reason } }); refresh(); },
                })}>Role</button>}
                {canDo('users.ban') && (u.banned
                  ? <button className={small} onClick={() => unban.mutate(u.id)}>Unban</button>
                  : u.role === 'user' && <button className={`${small} !text-red-500`} onClick={() => setDialog({
                    title: `Ban ${u.name}`, danger: true, fields: [{ key: 'reason', label: 'Reason' }],
                    submit: async (v) => { await api(`/api/admin/users/${u.id}/ban`, { body: { reason: v.reason } }); refresh(); },
                  })}>Ban</button>)}
              </div>
            ))}
            {users.data?.users.length === 0 && <p className="glass p-6">No players found.</p>}
          </div>
          <div className="flex items-center justify-between text-sm">
            <button className={small} disabled={page === 0} onClick={() => setPage(page - 1)}>← Prev</button>
            <span>{users.data ? `${users.data.total} players · page ${page + 1}` : ''}</span>
            <button className={small} disabled={!users.data || (page + 1) * 20 >= users.data.total} onClick={() => setPage(page + 1)}>Next →</button>
          </div>
        </div>
      )}

      {tab === 'tournaments' && (
        <div className="space-y-4">
          <form className="glass grid gap-3 p-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); createT.mutate(); }}>
            <h2 className="text-lg font-bold sm:col-span-2">Create tournament</h2>
            <input className="input sm:col-span-2" placeholder="Name" required minLength={3} maxLength={60} value={tForm.name} onChange={(e) => setTForm({ ...tForm, name: e.target.value })} />
            <label className="text-sm font-semibold">Players<select className="input mt-1" value={tForm.size} onChange={(e) => setTForm({ ...tForm, size: e.target.value })}>{[4, 8, 16].map((n) => <option key={n}>{n}</option>)}</select></label>
            <label className="text-sm font-semibold">Entry fee (coins)<input className="input mt-1" type="number" min={0} max={100000} required value={tForm.entryFee} onChange={(e) => setTForm({ ...tForm, entryFee: e.target.value })} /></label>
            <label className="text-sm font-semibold sm:col-span-2">Starts at<input className="input mt-1" type="datetime-local" required value={tForm.startsAt} onChange={(e) => setTForm({ ...tForm, startsAt: e.target.value })} /></label>
            {createT.error && <p role="alert" className="text-sm text-red-500 sm:col-span-2">{createT.error.message}</p>}
            <button className="btn sm:col-span-2" disabled={createT.isPending}>Create</button>
          </form>
          {tournaments.data?.active.map((t) => (
            <div key={t.id} className="glass flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1"><p className="font-semibold">{t.name}</p><p className="text-xs opacity-70">{t.status} · {t.players}/{t.size} players · fee {t.entryFee} · {time(t.startsAt)}</p></div>
              {t.status === 'registration' && <button className={small} onClick={() => tAction.mutate({ id: t.id, kind: 'start' })}>Start now</button>}
              <button className={`${small} !text-red-500`} onClick={() => { if (confirm(`Cancel ${t.name} and refund entry fees?`)) tAction.mutate({ id: t.id, kind: 'cancel' }); }}>Cancel</button>
            </div>
          ))}
          {tournaments.data?.active.length === 0 && <p className="glass p-6">No active tournaments.</p>}
          {tAction.error && <p role="alert" className="text-sm text-red-500">{tAction.error.message}</p>}
        </div>
      )}

      {tab === 'season' && (
        <div className="space-y-4">
          <form className="glass grid gap-3 p-5" onSubmit={(e) => { e.preventDefault(); if (confirm('Start a new season now? The running season ends immediately and all players start from level 0.')) createS.mutate(); }}>
            <h2 className="text-lg font-bold">Start a new season</h2>
            <input className="input" placeholder="Season name" required minLength={3} maxLength={60} value={sForm.name} onChange={(e) => setSForm({ ...sForm, name: e.target.value })} />
            <label className="text-sm font-semibold">Ends at<input className="input mt-1" type="datetime-local" required value={sForm.endsAt} onChange={(e) => setSForm({ ...sForm, endsAt: e.target.value })} /></label>
            {createS.error && <p role="alert" className="text-sm text-red-500">{createS.error.message}</p>}
            <button className="btn" disabled={createS.isPending}>Start season</button>
          </form>
          {seasons.data?.map((s) => <div key={s._id} className="glass flex flex-wrap justify-between gap-2 p-3 text-sm"><b>#{s.number} {s.name}</b><span className="opacity-70">{time(s.startsAt)} → {time(s.endsAt)}{Date.parse(s.endsAt) > Date.now() ? ' · ACTIVE' : ''}</span></div>)}
        </div>
      )}

      {tab === 'matches' && (
        <div className="space-y-2">
          {matches.data?.map((m) => (
            <div key={m._id} className="glass p-3 text-sm">
              <div className="flex justify-between"><b>{m.code} · {m.mode}</b><span className="opacity-60">{time(m.endedAt)} · {m.moves} moves</span></div>
              <p className="opacity-80">{[...m.players].sort((a, b) => a.rank - b.rank).map((p) => `${p.rank}. ${p.name}${p.isBot ? ' 🤖' : ''}`).join('  ·  ')}</p>
            </div>
          ))}
          {matches.data?.length === 0 && <p className="glass p-6">No matches yet.</p>}
        </div>
      )}

      {tab === 'logs' && (
        <div className="space-y-2">
          <button className={small} onClick={async () => {
            const res = await fetch(`${API_URL}/api/admin/logs/export`, { credentials: 'include', headers: token && token !== COOKIE_SESSION_TOKEN ? { Authorization: `Bearer ${token}` } : {} });
            if (!res.ok) return;
            const url = URL.createObjectURL(await res.blob());
            const a = document.createElement('a');
            a.href = url; a.download = 'admin-log.csv'; a.click();
            URL.revokeObjectURL(url);
          }}>⬇ Export CSV</button>
          {logs.data?.map((l) => (
            <div key={l._id} className="glass flex flex-wrap justify-between gap-2 p-3 text-sm">
              <span><b>{l.admin?.name ?? 'admin'}</b> · {l.action}{l.target ? ` · ${l.target.name}` : ''}{l.details ? ` — ${l.details}` : ''}</span>
              <span className="opacity-60">{time(l.createdAt)}</span>
            </div>
          ))}
          {logs.data?.length === 0 && <p className="glass p-6">No admin actions yet.</p>}
        </div>
      )}

      <ActionDialog dialog={dialog} onClose={() => setDialog(null)} />
    </>
  );
}
