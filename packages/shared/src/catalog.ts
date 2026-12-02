export type ItemType = 'boardTheme' | 'diceSkin' | 'tokenSkin' | 'frame' | 'emojiPack';
export type Currency = 'coins' | 'diamonds';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface BoardThemeStyle { surface: string; cellBorder: string; yardInner: string; ring: string }
export interface DiceSkinStyle { face: string; pip: string; glow: string }
export interface TokenSkinStyle { look: 'orb' | 'flat' | 'gem' | 'ring' }
export interface FrameStyle { ring: string }
export interface EmojiPackStyle { emojis: string[] }

export type CatalogItem =
  | ItemBase<'boardTheme', BoardThemeStyle>
  | ItemBase<'diceSkin', DiceSkinStyle>
  | ItemBase<'tokenSkin', TokenSkinStyle>
  | ItemBase<'frame', FrameStyle>
  | ItemBase<'emojiPack', EmojiPackStyle>;

interface ItemBase<T extends ItemType, S> {
  id: string;
  type: T;
  name: string;
  rarity: Rarity;
  currency: Currency;
  /** 0 = free and owned by everyone. */
  price: number;
  /** Exclusive items are only obtainable through rewards (for example a special event), never bought. */
  exclusive?: boolean;
  /** Taken off sale by an admin (see CatalogOverride). Players who already own the item keep it. */
  disabled?: boolean;
  /** Limited items can only be bought before this ISO timestamp. */
  availableUntil?: string;
  style: S;
}

export const CATALOG: CatalogItem[] = [
  { id: 'theme-classic', type: 'boardTheme', name: 'Classic', rarity: 'common', currency: 'coins', price: 0, style: { surface: '#ffffff', cellBorder: '#cbd5e1', yardInner: 'rgba(255,255,255,.92)', ring: 'rgba(255,255,255,.6)' } },
  { id: 'theme-midnight', type: 'boardTheme', name: 'Midnight', rarity: 'rare', currency: 'coins', price: 800, style: { surface: '#1e293b', cellBorder: '#334155', yardInner: 'rgba(15,23,42,.9)', ring: '#6366f1' } },
  { id: 'theme-sunset', type: 'boardTheme', name: 'Sunset', rarity: 'rare', currency: 'coins', price: 1200, style: { surface: '#fff1e6', cellBorder: '#fdba74', yardInner: 'rgba(255,247,237,.95)', ring: '#fb923c' } },
  { id: 'theme-forest', type: 'boardTheme', name: 'Forest', rarity: 'epic', currency: 'diamonds', price: 30, style: { surface: '#ecfdf5', cellBorder: '#6ee7b7', yardInner: 'rgba(236,253,245,.95)', ring: '#10b981' } },
  { id: 'theme-royal', type: 'boardTheme', name: 'Royal Gold', rarity: 'legendary', currency: 'diamonds', price: 80, style: { surface: '#fef3c7', cellBorder: '#d97706', yardInner: 'rgba(254,243,199,.95)', ring: '#f59e0b' } },

  { id: 'dice-classic', type: 'diceSkin', name: 'Ivory', rarity: 'common', currency: 'coins', price: 0, style: { face: '#ffffff', pip: '#111827', glow: '#ffffff' } },
  { id: 'dice-ruby', type: 'diceSkin', name: 'Ruby', rarity: 'rare', currency: 'coins', price: 600, style: { face: '#fecaca', pip: '#991b1b', glow: '#ef4444' } },
  { id: 'dice-neon', type: 'diceSkin', name: 'Neon', rarity: 'epic', currency: 'diamonds', price: 20, style: { face: '#0f172a', pip: '#22d3ee', glow: '#22d3ee' } },
  { id: 'dice-gold', type: 'diceSkin', name: 'Golden', rarity: 'legendary', currency: 'diamonds', price: 60, style: { face: '#fde68a', pip: '#78350f', glow: '#f59e0b' } },

  { id: 'token-orb', type: 'tokenSkin', name: 'Orb', rarity: 'common', currency: 'coins', price: 0, style: { look: 'orb' } },
  { id: 'token-flat', type: 'tokenSkin', name: 'Flat', rarity: 'common', currency: 'coins', price: 400, style: { look: 'flat' } },
  { id: 'token-gem', type: 'tokenSkin', name: 'Gem', rarity: 'epic', currency: 'diamonds', price: 25, style: { look: 'gem' } },
  { id: 'token-ring', type: 'tokenSkin', name: 'Halo', rarity: 'rare', currency: 'coins', price: 1500, style: { look: 'ring' } },

  { id: 'frame-none', type: 'frame', name: 'No frame', rarity: 'common', currency: 'coins', price: 0, style: { ring: 'transparent' } },
  { id: 'frame-aqua', type: 'frame', name: 'Aqua', rarity: 'rare', currency: 'coins', price: 700, style: { ring: 'linear-gradient(135deg,#22d3ee,#3b82f6)' } },
  { id: 'frame-fire', type: 'frame', name: 'Inferno', rarity: 'epic', currency: 'diamonds', price: 25, style: { ring: 'linear-gradient(135deg,#f97316,#ef4444,#facc15)' } },
  { id: 'frame-rainbow', type: 'frame', name: 'Rainbow', rarity: 'legendary', currency: 'diamonds', price: 70, style: { ring: 'conic-gradient(#ef4444,#facc15,#22c55e,#3b82f6,#a855f7,#ef4444)' } },

  { id: 'emoji-party', type: 'emojiPack', name: 'Party Pack', rarity: 'common', currency: 'coins', price: 500, style: { emojis: ['🥳', '🎊', '🍾', '💃', '🕺', '🍕'] } },
  { id: 'emoji-taunt', type: 'emojiPack', name: 'Trash Talk', rarity: 'rare', currency: 'coins', price: 900, style: { emojis: ['😏', '🤡', '💀', '🫡', '🥱', '🙄'] } },
];

export const DEFAULT_EQUIPPED = {
  boardTheme: 'theme-classic',
  diceSkin: 'dice-classic',
  tokenSkin: 'token-orb',
  frame: 'frame-none',
} as const;
export type EquipSlot = keyof typeof DEFAULT_EQUIPPED;
export type Equipped = Record<EquipSlot, string>;

export const FREE_ITEM_IDS = CATALOG.filter((i) => i.price === 0).map((i) => i.id);

const byId = new Map(CATALOG.map((i) => [i.id, i]));
export const getItem = (id: string): CatalogItem | undefined => byId.get(id);

export function itemOf<T extends ItemType>(id: string, type: T): Extract<CatalogItem, { type: T }> | undefined {
  const i = byId.get(id);
  return i && i.type === type ? (i as Extract<CatalogItem, { type: T }>) : undefined;
}

export function isPurchasable(item: CatalogItem, now = Date.now()): boolean {
  if (item.price <= 0 || item.exclusive || item.disabled) return false;
  return !item.availableUntil || Date.parse(item.availableUntil) > now;
}

export function isEquipSlot(t: ItemType): t is EquipSlot {
  return t !== 'emojiPack';
}

/** Changes an admin can make to a catalog item without a new release: its price, whether it is on sale, and until when. */
export interface CatalogOverride {
  itemId: string;
  price?: number;
  disabled?: boolean;
  /** ISO date after which the item can no longer be bought (replaces the item's own end date, if any). */
  availableUntil?: string;
}

export const MAX_ITEM_PRICE = 1_000_000;

/** An item with an admin override applied. Free items (price 0) are never changed: everyone must keep owning them. */
export function withOverride(item: CatalogItem, override: CatalogOverride | undefined): CatalogItem {
  if (!override || item.price <= 0) return item;
  const next: CatalogItem = { ...item };
  if (override.price !== undefined) next.price = Math.min(Math.max(Math.round(override.price), 1), MAX_ITEM_PRICE);
  if (override.disabled) next.disabled = true;
  if (override.availableUntil) next.availableUntil = override.availableUntil;
  return next;
}
