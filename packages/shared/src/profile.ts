import { DEFAULT_EQUIPPED, FREE_ITEM_IDS } from './catalog';
import { normalizeRole } from './permissions';
import type { PublicUser } from './protocol';

const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback);
const str = (v: unknown, fallback: string) => (typeof v === 'string' && v.length > 0 ? v : fallback);

/**
 * Turns whatever was saved by an older (or damaged) client into a complete PublicUser, so screens never crash on a
 * missing field. Returns null when there is no usable user id, which means "treat as signed out".
 */
export function normalizeUser(raw: unknown): PublicUser | null {
  if (!raw || typeof raw !== 'object') return null;
  const u = raw as Record<string, unknown>;
  if (typeof u.id !== 'string' || u.id.length === 0) return null;
  const stats = (u.stats && typeof u.stats === 'object' ? u.stats : {}) as Record<string, unknown>;
  const equipped = (u.equipped && typeof u.equipped === 'object' ? u.equipped : {}) as Record<string, unknown>;
  return {
    id: u.id,
    name: str(u.name, 'Player'),
    avatar: str(u.avatar, 'avatar-1'),
    coins: num(u.coins),
    diamonds: num(u.diamonds),
    xp: num(u.xp),
    level: Math.max(1, num(u.level, 1)),
    stats: { played: num(stats.played), won: num(stats.won) },
    inventory: Array.isArray(u.inventory) ? u.inventory.filter((i): i is string => typeof i === 'string') : [...FREE_ITEM_IDS],
    equipped: {
      boardTheme: str(equipped.boardTheme, DEFAULT_EQUIPPED.boardTheme),
      diceSkin: str(equipped.diceSkin, DEFAULT_EQUIPPED.diceSkin),
      tokenSkin: str(equipped.tokenSkin, DEFAULT_EQUIPPED.tokenSkin),
      frame: str(equipped.frame, DEFAULT_EQUIPPED.frame),
    },
    role: normalizeRole(u.role),
  };
}
