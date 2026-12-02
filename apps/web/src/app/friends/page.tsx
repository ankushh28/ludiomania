'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { api } from '@/lib/api';
import { useAuth } from '@/store/auth';
import { Splash } from '@/components/Splash';
import { TopBar } from '@/components/TopBar';
import { PageBanner } from '@/components/PageBanner';
import { useT } from '@/lib/i18n';
import { Avatar } from '@/components/Avatar';
import { play } from '@/lib/sound';

interface Friend { id: string; name: string; avatar: string; level: number; online: boolean }
interface SearchRow extends Friend { relation: 'none' | 'friend' | 'sent' | 'received' }
interface RequestRow { requestId: string; from: Friend }

const FriendAvatar = ({ f }: { f: Friend }) => (
  <span className="relative block h-11 w-11 text-lg">
    <Avatar userId={f.id} avatar={f.avatar} name={f.name} />
    <span className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white ${f.online ? 'bg-green-500' : 'bg-slate-400'}`} aria-label={f.online ? 'online' : 'offline'} />
  </span>
);

export default function FriendsPage() {
  const t = useT();
  const router = useRouter();
  const qc = useQueryClient();
  const token = useAuth((s) => s.token);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['friends'] }); };
  const enabled = !!token;

  const friends = useQuery({ queryKey: ['friends', 'list'], queryFn: () => api<Friend[]>('/api/friends'), enabled });
  const requests = useQuery({ queryKey: ['friends', 'requests'], queryFn: () => api<RequestRow[]>('/api/friends/requests'), enabled });
  const blocked = useQuery({ queryKey: ['friends', 'blocked'], queryFn: () => api<Friend[]>('/api/friends/blocked'), enabled });
  const results = useQuery({ queryKey: ['friends', 'search', search], queryFn: () => api<SearchRow[]>(`/api/friends/search?q=${encodeURIComponent(search)}`), enabled: enabled && search.length >= 2 });

  const run = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => { play('click'); refresh(); },
    onError: (e) => setMsg((e as Error).message),
  });
  const act = (fn: () => Promise<unknown>) => { setMsg(null); run.mutate(fn); };

  const hydrated = useAuth((st) => st.hydrated);
  if (!hydrated) return <Splash />;
  if (!token) return <div className="glass mt-20 p-6 text-center">Please sign in from the lobby. <button className="btn mt-3" onClick={() => router.push('/')}>Go to lobby</button></div>;

  const btn = 'btn-ghost !px-3 !py-1.5 text-sm';
  return (
    <>
      <TopBar />
      <PageBanner icon="👥" title={t('page.friends.title')} tone="blue" subtitle={t('page.friends.sub')} />
      {msg && <p role="alert" className="mb-3 rounded-2xl bg-red-500/20 p-3 text-sm text-red-600 dark:text-red-300">{msg}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="glass space-y-3 p-5">
          <h2 className="text-lg font-bold">Find players</h2>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); }}>
            <input className="input" placeholder="Search by name (2+ letters)" value={q} onChange={(e) => setQ(e.target.value)} maxLength={24} />
            <button className="btn" disabled={q.trim().length < 2}>Search</button>
          </form>
          {results.isFetching && <p className="text-sm opacity-70">Searching…</p>}
          {results.data?.length === 0 && <p className="text-sm opacity-70">No players found.</p>}
          {results.data?.map((u) => (
            <div key={u.id} className="flex items-center gap-3">
              <FriendAvatar f={u} />
              <span className="flex-1 truncate font-semibold">{u.name} <span className="text-xs opacity-60">Lv {u.level}</span></span>
              {u.relation === 'none' && <button className={btn} onClick={() => act(() => api('/api/friends/requests', { body: { userId: u.id } }))}>Add</button>}
              {u.relation === 'received' && <button className={btn} onClick={() => act(() => api('/api/friends/requests', { body: { userId: u.id } }))}>Accept</button>}
              {u.relation === 'sent' && <span className="text-sm opacity-70">Requested</span>}
              {u.relation === 'friend' && <span className="text-sm opacity-70">Friends</span>}
            </div>
          ))}
        </section>

        <section className="glass space-y-3 p-5">
          <h2 className="text-lg font-bold">Requests {requests.data?.length ? `(${requests.data.length})` : ''}</h2>
          {requests.data?.length === 0 && <p className="text-sm opacity-70">No pending requests.</p>}
          <AnimatePresence>
            {requests.data?.map((r) => (
              <motion.div key={r.requestId} layout initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} className="flex items-center gap-3">
                <FriendAvatar f={r.from} />
                <span className="flex-1 truncate font-semibold">{r.from.name}</span>
                <button className={btn} onClick={() => act(() => api(`/api/friends/requests/${r.requestId}/accept`, { method: 'POST', body: {} }))}>Accept</button>
                <button className={btn} onClick={() => act(() => api(`/api/friends/requests/${r.requestId}`, { method: 'DELETE' }))}>Decline</button>
              </motion.div>
            ))}
          </AnimatePresence>
        </section>

        <section className="glass space-y-3 p-5 md:col-span-2">
          <h2 className="text-lg font-bold">Your friends {friends.data ? `(${friends.data.filter((f) => f.online).length} online)` : ''}</h2>
          {friends.data?.length === 0 && <p className="text-sm opacity-70">No friends yet – search for a player above.</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <AnimatePresence>
              {friends.data?.map((f) => (
                <motion.div key={f.id} layout initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} className="flex items-center gap-3 rounded-2xl bg-black/10 p-3">
                  <FriendAvatar f={f} />
                  <span className="flex-1 truncate font-semibold">{f.name}<br /><span className="text-xs font-normal opacity-60">Lv {f.level} · {f.online ? 'online' : 'offline'}</span></span>
                  <button className={btn} onClick={() => { if (confirm(`Remove ${f.name}?`)) act(() => api(`/api/friends/${f.id}`, { method: 'DELETE' })); }}>Remove</button>
                  <button className={btn} onClick={() => { if (confirm(`Block ${f.name}?`)) act(() => api('/api/friends/block', { body: { userId: f.id } })); }}>Block</button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
          <p className="text-xs opacity-70">To invite a friend to a game, create a room from the lobby and use the Invite buttons inside it.</p>
        </section>

        {!!blocked.data?.length && (
          <section className="glass space-y-2 p-5 md:col-span-2">
            <h2 className="text-lg font-bold">Blocked</h2>
            {blocked.data.map((b) => (
              <div key={b.id} className="flex items-center gap-3"><span className="flex-1">{b.name}</span><button className={btn} onClick={() => act(() => api(`/api/friends/blocked/${b.id}`, { method: 'DELETE' }))}>Unblock</button></div>
            ))}
          </section>
        )}
      </div>
    </>
  );
}
