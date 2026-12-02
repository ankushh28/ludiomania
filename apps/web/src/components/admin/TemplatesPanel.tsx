'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

interface Template { _id: string; name: string; size: 4 | 8 | 16; entryFee: number; startsInMinutes: number }

/** Saved tournament set-ups: launch one with a single click instead of filling the form again. */
export function TemplatesPanel({ onLaunched }: { onLaunched: () => void }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['admin', 'templates'], queryFn: () => api<Template[]>('/api/admin/tournament-templates') });
  const [form, setForm] = useState({ name: '', size: '8', entryFee: '100', startsInMinutes: '60' });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'templates'] });
  const create = useMutation({
    mutationFn: () => api('/api/admin/tournament-templates', { body: { name: form.name, size: Number(form.size), entryFee: Number(form.entryFee), startsInMinutes: Number(form.startsInMinutes) } }),
    onSuccess: () => { setForm({ ...form, name: '' }); void refresh(); },
  });
  const launch = useMutation({ mutationFn: (id: string) => api(`/api/admin/tournament-templates/${id}/launch`, { method: 'POST', body: {} }), onSuccess: onLaunched });
  const remove = useMutation({ mutationFn: (id: string) => api(`/api/admin/tournament-templates/${id}`, { method: 'DELETE' }), onSuccess: () => void refresh() });

  return (
    <section className="glass space-y-3 p-5" aria-label="Tournament templates">
      <h2 className="text-lg font-bold">Templates</h2>
      <form className="grid gap-3 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <input className="input sm:col-span-4" placeholder="Template name" required minLength={3} maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <label className="text-sm font-semibold">Players<select className="input mt-1" value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })}>{[4, 8, 16].map((n) => <option key={n}>{n}</option>)}</select></label>
        <label className="text-sm font-semibold">Entry fee<input className="input mt-1" type="number" min={0} max={100000} required value={form.entryFee} onChange={(e) => setForm({ ...form, entryFee: e.target.value })} /></label>
        <label className="text-sm font-semibold sm:col-span-2">Starts after (minutes)<input className="input mt-1" type="number" min={2} max={10080} required value={form.startsInMinutes} onChange={(e) => setForm({ ...form, startsInMinutes: e.target.value })} /></label>
        {create.error && <p role="alert" className="text-sm text-red-500 sm:col-span-4">{create.error.message}</p>}
        <button className="btn sm:col-span-4" disabled={create.isPending}>Save template</button>
      </form>
      {list.data?.map((t) => (
        <div key={t._id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-black/10 p-3 dark:bg-white/10">
          <p className="min-w-0 flex-1 text-sm"><b>{t.name}</b><br /><span className="opacity-70">{t.size} players · fee {t.entryFee} · starts {t.startsInMinutes} min after launch</span></p>
          <button className="btn !px-3 !py-1 text-xs" disabled={launch.isPending} onClick={() => launch.mutate(t._id)}>Launch</button>
          <button className="btn-ghost !px-3 !py-1 text-xs !text-red-500" onClick={() => { if (confirm(`Delete template “${t.name}”?`)) remove.mutate(t._id); }}>Delete</button>
        </div>
      ))}
      {launch.error && <p role="alert" className="text-sm text-red-500">{launch.error.message}</p>}
      {list.data?.length === 0 && <p className="text-sm opacity-70">No templates yet.</p>}
    </section>
  );
}
