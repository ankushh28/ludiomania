'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

interface Row { _id: string; title: string; body: string; kind: 'info' | 'event' | 'warning'; startsAt: string; endsAt: string }

/** `datetime-local` value (local time, no zone) for a moment `hours` from now. */
const localInput = (hours = 0) => {
  const d = new Date(Date.now() + hours * 3_600_000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

const state = (r: Row, now = Date.now()) => (Date.parse(r.endsAt) <= now ? 'Ended' : Date.parse(r.startsAt) > now ? 'Scheduled' : 'Live');

/** Write a message that appears in every player's lobby between two dates. */
export function AnnouncementsTab() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['admin', 'announcements'], queryFn: () => api<Row[]>('/api/admin/announcements') });
  const [form, setForm] = useState({ title: '', body: '', kind: 'info', startsAt: localInput(), endsAt: localInput(24 * 7) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'announcements'] });
  const create = useMutation({
    mutationFn: () => api('/api/admin/announcements', { body: { ...form, startsAt: new Date(form.startsAt).toISOString(), endsAt: new Date(form.endsAt).toISOString() } }),
    onSuccess: () => { setForm({ ...form, title: '', body: '' }); void refresh(); },
  });
  const remove = useMutation({ mutationFn: (id: string) => api(`/api/admin/announcements/${id}`, { method: 'DELETE' }), onSuccess: () => void refresh() });

  return (
    <div className="space-y-4">
      <form className="glass grid gap-3 p-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <h2 className="text-lg font-bold sm:col-span-2">New announcement</h2>
        <input className="input sm:col-span-2" placeholder="Title" required minLength={3} maxLength={80} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <textarea className="input min-h-20 sm:col-span-2" placeholder="Message (up to 400 characters)" required minLength={3} maxLength={400} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
        <label className="text-sm font-semibold">Type
          <select className="input mt-1" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="info">News</option><option value="event">Event</option><option value="warning">Warning (for example maintenance)</option>
          </select>
        </label>
        <span />
        <label className="text-sm font-semibold">Shows from<input className="input mt-1" type="datetime-local" required value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></label>
        <label className="text-sm font-semibold">Until<input className="input mt-1" type="datetime-local" required value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} /></label>
        {create.error && <p role="alert" className="text-sm text-red-500 sm:col-span-2">{create.error.message}</p>}
        <button className="btn sm:col-span-2" disabled={create.isPending}>Publish</button>
      </form>

      {list.data?.map((a) => (
        <div key={a._id} className="glass flex flex-wrap items-center gap-3 p-3">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{a.title} <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${state(a) === 'Live' ? 'bg-green-500/30' : 'bg-white/10'}`}>{state(a)}</span></p>
            <p className="text-sm opacity-80">{a.body}</p>
            <p className="text-xs opacity-60">{new Date(a.startsAt).toLocaleString()} to {new Date(a.endsAt).toLocaleString()}</p>
          </div>
          <button className="btn-ghost !px-3 !py-1 text-xs !text-red-500" disabled={remove.isPending} onClick={() => { if (confirm(`Delete “${a.title}”?`)) remove.mutate(a._id); }}>Delete</button>
        </div>
      ))}
      {list.data?.length === 0 && <p className="glass p-6">No announcements yet.</p>}
    </div>
  );
}
