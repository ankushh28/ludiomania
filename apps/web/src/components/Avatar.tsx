import { API_URL } from '@/lib/api';

/** The ready-made avatars: `avatar-1` .. `avatar-8`. */
export const AVATAR_EMOJIS = ['🦊', '🐼', '🐯', '🦁', '🐸', '🐙', '🦄', '🐲'] as const;
export const avatarHue = (n: number) => `hsl(${(n - 1) * 45} 70% 55%)`;
const PRESET = /^avatar-([1-8])$/;
const PHOTO = /^photo:(\d+)$/;

/** Where an uploaded picture is served from, or null when the value is a ready-made avatar. */
export function photoUrl(userId: string, avatar: string | undefined): string | null {
  const m = avatar ? PHOTO.exec(avatar) : null;
  return m ? `${API_URL}/api/avatars/${userId}?v=${m[1]}` : null;
}

interface AvatarProps {
  userId: string;
  avatar?: string;
  name: string;
  isBot?: boolean;
  /** What to show when there is no uploaded picture: the avatar emoji (profiles, lists) or the first letter on `background` (game seats). */
  fallback?: 'emoji' | 'initial';
  background?: string;
  className?: string;
}

/** A player's picture: their uploaded photo, else their ready-made avatar, else their initial. Fills its parent circle. */
export function Avatar({ userId, avatar, name, isBot, fallback = 'emoji', background, className = '' }: AvatarProps) {
  const url = isBot ? null : photoUrl(userId, avatar);
  const preset = avatar ? PRESET.exec(avatar) : null;
  const base = `grid h-full w-full place-items-center overflow-hidden rounded-full font-black text-white ${className}`;
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- a few KB, already shrunk by the uploader; next/image would only add a proxy hop
    return <img src={url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className={`${base} object-cover`} style={{ background }} />;
  }
  if (isBot) return <span className={base} style={{ background }} aria-hidden="true">🤖</span>;
  if (fallback === 'emoji' && preset) return <span className={`${base} text-[1.4em]`} style={{ background: avatarHue(Number(preset[1])) }} aria-hidden="true">{AVATAR_EMOJIS[Number(preset[1]) - 1]}</span>;
  return <span className={base} style={{ background: background ?? '#6366f1' }} aria-hidden="true">{name[0]?.toUpperCase() ?? '?'}</span>;
}
