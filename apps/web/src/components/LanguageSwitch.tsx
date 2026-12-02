'use client';
import { useSettings } from '@/store/settings';
import { LOCALES, useT } from '@/lib/i18n';
import { play } from '@/lib/sound';

/** Switches between the available languages. Shows the other language's own name, so it can be found without reading the current one. */
export function LanguageSwitch({ className = '' }: { className?: string }) {
  const language = useSettings((s) => s.language);
  const set = useSettings((s) => s.set);
  const t = useT();
  const index = LOCALES.findIndex((l) => l.id === language);
  const next = LOCALES[(index + 1) % LOCALES.length];
  return (
    <button type="button" className={className} lang={next.id} aria-label={`${t('nav.language')}: ${next.label}`} title={next.label}
      onClick={() => { play('click'); set({ language: next.id }); }}>{next.native}</button>
  );
}
