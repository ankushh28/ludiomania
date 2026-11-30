'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import type { Bracket } from '@ludo/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/store/auth';
import { Splash } from '@/components/Splash';
import { TopBar } from '@/components/TopBar';

interface Detail {
  id: string; name: string; size: number; entryFee: number; status: 'registration' | 'running' | 'finished' | 'cancelled'; startsAt: string; prizePool: number;
  players: { id: string; name: string }[]; joined: boolean; bracket: Bracket | null; rounds: string[];
  myMatch: { code: string; round: string } | null;
  results: { first: string; second: string; third: string[]; payouts: Record<string, number> } | null;
}

export default function TournamentPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { token, user } = useAuth();
  const { data, isLoading, error } = useQuery({ queryKey: ['tournaments', id], queryFn: () => api<Detail>(`/api/tournaments/${id}`), enabled: !!token, refetchInterval: 10000 });

  const hydrated = useAuth((st) => st.hydrated);
  if (!hydrated) return <Splash />;
  if (!token) return <div className="glass mt-20 p-6 text-center">Please sign in from the lobby. <button className="btn mt-3" onClick={() => router.push('/')}>Go to lobby</button></div>;
  const name = (pid: string | null) => (pid ? data?.players.find((p) => p.id === pid)?.name ?? 'Player' : null);

  return (
    <>
      <TopBar />
      <Link href="/tournaments" className="text-sm opacity-70 hover:underline">← All tournaments</Link>
      {isLoading && <p className="mt-4">Loading…</p>}
      {error && <p role="alert" className="mt-4">{(error as Error).message}</p>}
      {data && (
        <div className="mt-2 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-extrabold">{data.name}</h1>
            <div className="flex gap-2 text-sm font-bold">
              <span className="rounded-full bg-black/10 px-3 py-1">{data.status}</span>
              <span className="rounded-full bg-amber-400 px-3 py-1 text-slate-900">🪙 {data.prizePool} pool</span>
            </div>
          </div>

          {data.myMatch && (
            <motion.div initial={{ scale: 0.95 }} animate={{ scale: 1 }} className="glass flex flex-wrap items-center justify-between gap-3 p-4 ring-2 ring-green-400">
              <p className="font-bold">Your {data.myMatch.round} match is ready!</p>
              <button className="btn" onClick={() => router.push(`/room/${data.myMatch!.code}`)}>Play now</button>
            </motion.div>
          )}

          {data.results && (
            <div className="glass space-y-1 p-4">
              <h2 className="font-bold">Final standings</h2>
              <p>🥇 {name(data.results.first)} {data.results.payouts[data.results.first] ? `· 🪙 ${data.results.payouts[data.results.first]}` : ''}</p>
              <p>🥈 {name(data.results.second)} {data.results.payouts[data.results.second] ? `· 🪙 ${data.results.payouts[data.results.second]}` : ''}</p>
              {data.results.third.map((t) => <p key={t}>🥉 {name(t)} {data.results!.payouts[t] ? `· 🪙 ${data.results!.payouts[t]}` : ''}</p>)}
            </div>
          )}

          {data.bracket ? (
            <div className="flex gap-6 overflow-x-auto pb-4" aria-label="Bracket">
              {data.bracket.map((round, ri) => (
                <div key={ri} className="flex min-w-48 flex-1 flex-col justify-around gap-3">
                  <h3 className="text-center text-sm font-bold uppercase opacity-70">{data.rounds[ri]}</h3>
                  {round.map((m, mi) => (
                    <motion.div key={mi} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: ri * 0.1 + mi * 0.03 }}
                      className={`glass space-y-1 p-2 text-sm ${m.status === 'active' ? 'ring-2 ring-green-400' : ''}`}>
                      {[m.a, m.b].map((p, i) => (
                        <div key={i} className={`flex justify-between rounded-lg px-2 py-1 ${m.winner && m.winner === p ? 'bg-green-500/25 font-bold' : ''} ${m.winner && m.winner !== p && p ? 'opacity-50' : ''}`}>
                          <span className={p === user?.id ? 'underline' : ''}>{p ? name(p) : m.bye ? 'bye' : 'TBD'}</span>
                          {m.winner === p && p && <span>✓</span>}
                        </div>
                      ))}
                      {m.status === 'active' && <p className="text-center text-xs text-green-500">● playing</p>}
                    </motion.div>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <div className="glass p-5">
              <h2 className="mb-2 font-bold">Registered players ({data.players.length}/{data.size})</h2>
              <div className="flex flex-wrap gap-2">{data.players.map((p) => <span key={p.id} className="rounded-full bg-black/10 px-3 py-1 text-sm">{p.name}</span>)}</div>
              <p className="mt-3 text-sm opacity-70">Starts {new Date(data.startsAt).toLocaleString()} or when full. {data.joined ? 'You are in!' : 'Join from the tournaments list.'}</p>
            </div>
          )}
        </div>
      )}
    </>
  );
}
