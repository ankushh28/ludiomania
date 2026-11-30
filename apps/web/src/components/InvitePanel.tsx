'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { getSocket, request } from '@/lib/socket';
import { play } from '@/lib/sound';

interface Friend { id: string; name: string; online: boolean }

/** Lists friends and lets the player invite those who are online into the current room. */
export function InvitePanel({ memberIds }: { memberIds: string[] }) {
  const { data } = useQuery({ queryKey: ['friends', 'list'], queryFn: () => api<Friend[]>('/api/friends') });
  const [sent, setSent] = useState<Record<string, 'sent' | string>>({});

  const invite = async (id: string) => {
    const s = getSocket();
    if (!s) return;
    play('click');
    try {
      await request((cb) => s.emit('invite:send', { userId: id }, cb));
      setSent((x) => ({ ...x, [id]: 'sent' }));
    } catch (e) {
      setSent((x) => ({ ...x, [id]: (e as Error).message }));
    }
  };

  const candidates = (data ?? []).filter((f) => !memberIds.includes(f.id));
  if (candidates.length === 0) return null;

  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold opacity-70">Invite friends</p>
      {candidates.map((f) => (
        <div key={f.id} className="flex items-center gap-2 text-sm">
          <span className={`h-2.5 w-2.5 rounded-full ${f.online ? 'bg-green-500' : 'bg-slate-400'}`} />
          <span className="flex-1 truncate">{f.name}</span>
          {sent[f.id] && sent[f.id] !== 'sent' && <span className="max-w-[8rem] truncate text-xs text-red-500" title={sent[f.id]}>{sent[f.id]}</span>}
          <button className="btn-ghost !px-3 !py-1" disabled={!f.online || sent[f.id] === 'sent'} onClick={() => invite(f.id)}>
            {sent[f.id] === 'sent' ? 'Invited ✓' : 'Invite'}
          </button>
        </div>
      ))}
    </div>
  );
}
