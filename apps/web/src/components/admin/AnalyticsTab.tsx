'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Bars } from '@/components/admin/Bars';

interface Day { day: string; count: number }
interface Analytics {
  dau: Day[]; signups: Day[]; matches: Day[];
  activeToday: number; weeklyActive: number; monthlyActive: number; avgMovesPerMatch: number;
  retention: { cohort: string; size: number; day1: number | null; day7: number | null }[];
}

const pct = (n: number | null, of: number) => (n === null ? '–' : of === 0 ? '–' : `${Math.round((n / of) * 100)}%`);

/** Daily and monthly active players, signups, matches, and how many new players come back the next day and a week later. */
export function AnalyticsTab() {
  const { data, isLoading, error } = useQuery({ queryKey: ['admin', 'analytics'], queryFn: () => api<Analytics>('/api/admin/analytics'), refetchInterval: 60_000 });
  if (isLoading) return <p>Loading…</p>;
  if (error || !data) return <p role="alert">{(error as Error | null)?.message ?? 'Could not load analytics.'}</p>;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([['Active today', data.activeToday], ['Active this week', data.weeklyActive], ['Active this month', data.monthlyActive], ['Moves per match', data.avgMovesPerMatch]] as const).map(([k, v]) => (
          <div key={k} className="glass p-4 text-center"><div className="text-3xl font-black">{v}</div><div className="text-xs font-semibold uppercase tracking-wide opacity-70">{k}</div></div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Bars title="Daily active players (30 days)" data={data.dau} />
        <Bars title="New players (30 days)" data={data.signups} />
        <Bars title="Matches finished (30 days)" data={data.matches} />
        <section className="glass space-y-2 p-5" aria-label="Retention">
          <h3 className="font-bold">Retention by signup day</h3>
          <p className="text-xs opacity-70">Of the players who joined that day, how many played again the next day (Day 1) and a week later (Day 7).</p>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs uppercase opacity-60"><th>Joined</th><th>Players</th><th>Day 1</th><th>Day 7</th></tr></thead>
            <tbody>
              {[...data.retention].reverse().map((r) => (
                <tr key={r.cohort} className="border-t border-white/10"><td className="py-1">{r.cohort.slice(5)}</td><td>{r.size}</td><td>{pct(r.day1, r.size)}</td><td>{pct(r.day7, r.size)}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
