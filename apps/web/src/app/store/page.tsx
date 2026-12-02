'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { CatalogItem, isEquipSlot, ItemType, PublicUser, Rarity } from '@ludo/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/store/auth';
import { Splash } from '@/components/Splash';
import { TopBar } from '@/components/TopBar';
import { PageBanner } from '@/components/PageBanner';
import { useT } from '@/lib/i18n';
import { tokenPaint } from '@/components/Board';
import { play } from '@/lib/sound';

type StoreItem = CatalogItem & { owned: boolean; purchasable: boolean };

const TABS: { id: ItemType | 'inventory'; label: string }[] = [
  { id: 'boardTheme', label: 'Boards' },
  { id: 'diceSkin', label: 'Dice' },
  { id: 'tokenSkin', label: 'Tokens' },
  { id: 'frame', label: 'Frames' },
  { id: 'emojiPack', label: 'Emojis' },
  { id: 'inventory', label: 'Inventory' },
];
const RARITY: Record<Rarity, string> = { common: '#94a3b8', rare: '#3b82f6', epic: '#a855f7', legendary: '#f59e0b' };
/** Darker shades of the same colours: the bright ones are too pale to read as text on the light theme. */
const RARITY_TEXT: Record<Rarity, string> = { common: '#475569', rare: '#1d4ed8', epic: '#7e22ce', legendary: '#b45309' };

function Preview({ item }: { item: CatalogItem }) {
  switch (item.type) {
    case 'boardTheme':
      return <div className="grid h-20 w-20 grid-cols-3 grid-rows-3 gap-px overflow-hidden rounded-xl ring-4" style={{ background: item.style.cellBorder, '--tw-ring-color': item.style.ring } as React.CSSProperties}>
        {Array.from({ length: 9 }, (_, i) => <span key={i} style={{ background: i === 0 ? '#ef4444' : i === 8 ? '#3b82f6' : item.style.surface }} />)}
      </div>;
    case 'diceSkin':
      return <div className="grid h-16 w-16 place-items-center rounded-xl text-3xl font-black" style={{ background: item.style.face, color: item.style.pip, boxShadow: `0 6px 18px ${item.style.glow}66` }}>⚃</div>;
    case 'tokenSkin':
      return <div className="h-14 w-14 border-2 border-white shadow-lg" style={tokenPaint('red', item.style.look)} />;
    case 'frame':
      return <span className="rounded-full p-1" style={{ background: item.style.ring, boxShadow: item.style.ring === 'transparent' ? 'inset 0 0 0 2px #94a3b8' : undefined }}><span className="grid h-14 w-14 place-items-center rounded-full bg-indigo-500 text-xl font-black text-white">A</span></span>;
    case 'emojiPack':
      return <div className="grid h-20 w-24 grid-cols-3 place-items-center text-2xl">{item.style.emojis.map((e) => <span key={e}>{e}</span>)}</div>;
  }
}

export default function StorePage() {
  const t = useT();
  const router = useRouter();
  const qc = useQueryClient();
  const { token, user, setUser } = useAuth();
  const [tab, setTab] = useState<ItemType | 'inventory'>('boardTheme');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['store'], queryFn: () => api<StoreItem[]>('/api/store'), enabled: !!token });

  const act = useMutation({
    mutationFn: ({ kind, item }: { kind: 'buy' | 'equip'; item: StoreItem }) =>
      api<{ user: PublicUser }>(`/api/store/${kind}`, { body: { itemId: item.id } }).then((r) => ({ ...r, kind, item })),
    onSuccess: ({ user: u, kind, item }) => {
      setUser(u);
      play(kind === 'buy' ? 'reward' : 'click');
      setMsg({ ok: true, text: kind === 'buy' ? `Purchased ${item.name}!` : `${item.name} equipped` });
      void qc.invalidateQueries({ queryKey: ['store'] });
    },
    onError: (e) => { setMsg({ ok: false, text: (e as Error).message }); },
  });

  const hydrated = useAuth((st) => st.hydrated);
  if (!hydrated) return <Splash />;
  if (!token || !user) return <div className="glass mt-20 p-6 text-center">Please sign in from the lobby. <button className="btn mt-3" onClick={() => router.push('/')}>Go to lobby</button></div>;

  const items = (data ?? []).filter((i) => (tab === 'inventory' ? i.owned : i.type === tab));
  const equippedIds = Object.values(user.equipped);

  return (
    <>
      <TopBar />
      <PageBanner icon="🛍️" title={t('page.store.title')} tone="blue" subtitle={t('page.store.sub')}>
        <span className="chip bg-gradient-to-b from-amber-300 to-amber-500">🪙 {user.coins}</span><span className="chip bg-gradient-to-b from-cyan-200 to-sky-400">💎 {user.diamonds}</span>
      </PageBanner>
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => { play('click'); setTab(t.id); setMsg(null); }}
            className={tab === t.id ? 'tab-on' : 'tab'}>{t.label}</button>
        ))}
      </div>
      <AnimatePresence>
        {msg && <motion.p key={msg.text} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="status"
          className={`mb-3 rounded-2xl p-3 text-sm font-semibold ${msg.ok ? 'bg-green-500/20 text-green-700 dark:text-green-300' : 'bg-red-500/20 text-red-600 dark:text-red-300'}`}>{msg.text}</motion.p>}
      </AnimatePresence>
      {isLoading && <p>Loading…</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        <AnimatePresence>
          {items.map((item) => {
            const equipped = equippedIds.includes(item.id);
            const poor = (item.currency === 'coins' ? user.coins : user.diamonds) < item.price;
            const busy = act.isPending && act.variables?.item.id === item.id;
            return (
              <motion.div key={item.id} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} whileHover={{ y: -4 }}
                className="glass flex flex-col items-center gap-2 p-4" style={{ boxShadow: `0 0 0 2px ${RARITY[item.rarity]}55` }}>
                <Preview item={item} />
                <p className="font-bold">{item.name}</p>
                <p className="text-xs font-semibold uppercase text-[color:var(--text-light)] dark:text-[color:var(--text-dark)]" style={{ '--text-light': RARITY_TEXT[item.rarity], '--text-dark': RARITY[item.rarity] } as React.CSSProperties}>{item.rarity}{item.availableUntil ? ' · limited' : ''}</p>
                {item.owned ? (
                  isEquipSlot(item.type) ? (
                    <button className={equipped ? 'btn-ghost w-full !py-2' : 'btn w-full !py-2'} disabled={equipped || busy} onClick={() => act.mutate({ kind: 'equip', item })}>{equipped ? 'Equipped ✓' : 'Equip'}</button>
                  ) : <span className="py-2 text-sm font-semibold text-green-600 dark:text-green-400">Owned ✓</span>
                ) : item.purchasable ? (
                  <button className="btn w-full !py-2" disabled={poor || busy} onClick={() => act.mutate({ kind: 'buy', item })} title={poor ? `Not enough ${item.currency}` : undefined}>
                    {busy ? '…' : `${item.currency === 'coins' ? '🪙' : '💎'} ${item.price}`}
                  </button>
                ) : <span className="py-2 text-sm opacity-60">Unavailable</span>}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
      {tab === 'inventory' && items.length === 0 && <p className="glass p-6">Nothing here yet.</p>}
      <p className="mt-4 text-xs opacity-70">Board and dice skins show for you. Token skins and frames are visible to everyone in the next game you join.</p>
    </>
  );
}
