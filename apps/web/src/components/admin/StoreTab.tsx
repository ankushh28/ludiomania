'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CatalogItem } from '@ludo/shared';
import { api } from '@/lib/api';

type Row = CatalogItem & { basePrice: number; overridden: boolean; editable: boolean };

const localInput = (iso?: string) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');

function ItemRow({ item, onChanged }: { item: Row; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState(String(item.price));
  const [onSale, setOnSale] = useState(!item.disabled);
  const [until, setUntil] = useState(localInput(item.availableUntil));
  const [reason, setReason] = useState('');
  const save = useMutation({
    mutationFn: () => api(`/api/admin/catalog/${item.id}`, { method: 'PUT', body: { price: Number(price), disabled: !onSale, ...(until ? { availableUntil: new Date(until).toISOString() } : {}), reason } }),
    onSuccess: () => { setOpen(false); setReason(''); onChanged(); },
  });
  const undo = useMutation({ mutationFn: () => api(`/api/admin/catalog/${item.id}`, { method: 'DELETE' }), onSuccess: () => { setOpen(false); onChanged(); } });
  const unit = item.currency === 'coins' ? '🪙' : '💎';

  return (
    <div className="glass p-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{item.name} <span className="text-xs font-normal opacity-60">{item.type} · {item.rarity}</span></p>
          <p className="text-xs opacity-70">
            {item.price === 0 ? 'Free for everyone' : item.exclusive ? 'Reward only' : item.disabled ? 'Off sale' : `${unit} ${item.price}${item.price !== item.basePrice ? ` (was ${item.basePrice})` : ''}`}
            {item.availableUntil ? ` · until ${new Date(item.availableUntil).toLocaleString()}` : ''}
            {item.overridden && <span className="ml-2 rounded bg-amber-500/30 px-1">changed</span>}
          </p>
        </div>
        {item.editable && <button className="btn-ghost !px-3 !py-1 text-xs" onClick={() => setOpen((o) => !o)} aria-expanded={open}>{open ? 'Close' : 'Edit'}</button>}
      </div>
      {open && (
        <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <label className="text-sm font-semibold">Price ({item.currency})<input className="input mt-1" type="number" min={1} max={1_000_000} required value={price} onChange={(e) => setPrice(e.target.value)} /></label>
          <label className="text-sm font-semibold">Last day to buy (optional)<input className="input mt-1" type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} /></label>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={onSale} onChange={(e) => setOnSale(e.target.checked)} /> On sale (players who own it keep it)</label>
          <input className="input" placeholder="Reason (kept in the audit log)" required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          {(save.error || undo.error) && <p role="alert" className="text-sm text-red-500 sm:col-span-2">{(save.error ?? undo.error)!.message}</p>}
          <div className="flex gap-2 sm:col-span-2">
            <button className="btn flex-1" disabled={save.isPending}>Save</button>
            {item.overridden && <button type="button" className="btn-ghost flex-1" disabled={undo.isPending} onClick={() => undo.mutate()}>Undo my changes</button>}
          </div>
        </form>
      )}
    </div>
  );
}

/** Change prices, take items off sale and set end dates for the built-in store items. */
export function StoreTab() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ['admin', 'catalog'], queryFn: () => api<Row[]>('/api/admin/catalog') });
  const changed = () => { void qc.invalidateQueries({ queryKey: ['admin', 'catalog'] }); void qc.invalidateQueries({ queryKey: ['store'] }); };
  if (isLoading) return <p>Loading…</p>;
  if (error || !data) return <p role="alert">{(error as Error | null)?.message ?? 'Could not load the store.'}</p>;
  return <div className="space-y-2">{data.map((item) => <ItemRow key={`${item.id}:${item.price}:${item.disabled}:${item.availableUntil}`} item={item} onChanged={changed} />)}</div>;
}
