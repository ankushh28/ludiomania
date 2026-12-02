'use client';
import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { PublicUser } from '@ludo/shared';
import { api, uploadImage } from '@/lib/api';
import { squarePicture } from '@/lib/image';
import { useAuth } from '@/store/auth';
import { Avatar, AVATAR_EMOJIS, avatarHue } from '@/components/Avatar';

/** Profile picture: upload your own photo, or pick one of the ready-made avatars. */
export function AvatarEditor({ user }: { user: PublicUser }) {
  const setUser = useAuth((s) => s.setUser);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const hasPhoto = user.avatar.startsWith('photo:');

  const upload = useMutation({
    mutationFn: async (file: File) => uploadImage('/api/users/me/avatar', await squarePicture(file)),
    onSuccess: ({ avatar }) => { setUser({ ...user, avatar }); setError(null); },
    onError: (e) => setError((e as Error).message),
  });
  const preset = useMutation({
    mutationFn: (avatar: string) => api<PublicUser>('/api/users/me', { method: 'PATCH', body: { avatar } }),
    onSuccess: (u) => { setUser(u); setError(null); },
    onError: (e) => setError((e as Error).message),
  });
  const remove = useMutation({
    mutationFn: () => api('/api/users/me/avatar', { method: 'DELETE' }),
    onSuccess: () => { setUser({ ...user, avatar: 'avatar-1' }); setError(null); },
    onError: (e) => setError((e as Error).message),
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <span className="block h-20 w-20 shrink-0 text-4xl ring-4 ring-white/30 rounded-full">
          <Avatar userId={user.id} avatar={user.avatar} name={user.name} />
        </span>
        <div className="flex flex-wrap gap-2">
          <input ref={input} type="file" accept="image/*" className="sr-only" aria-label="Choose a profile picture"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = ''; }} />
          <button type="button" className="btn !px-4 !py-2 text-sm" disabled={upload.isPending} onClick={() => input.current?.click()}>
            {upload.isPending ? 'Uploading…' : '📷 Upload photo'}
          </button>
          {hasPhoto && <button type="button" className="btn-ghost !px-4 !py-2 text-sm" disabled={remove.isPending} onClick={() => remove.mutate()}>Remove photo</button>}
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{error}</p>}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Ready-made avatars">
        {AVATAR_EMOJIS.map((emoji, i) => {
          const id = `avatar-${i + 1}`;
          return (
            <button key={id} type="button" aria-label={`Avatar ${i + 1}`} aria-pressed={user.avatar === id} disabled={preset.isPending} onClick={() => preset.mutate(id)}
              className={`grid h-12 w-12 place-items-center rounded-full text-2xl transition hover:scale-110 ${user.avatar === id ? 'ring-4 ring-amber-400' : ''}`} style={{ background: avatarHue(i + 1) }}>{emoji}</button>
          );
        })}
      </div>
    </div>
  );
}
