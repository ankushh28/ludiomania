import { useCallback } from 'react';
import { useSettings } from '@/store/settings';
import { en, type MessageKey } from './en';
import { hi } from './hi';

export type Locale = 'en' | 'hi';
export const LOCALES: { id: Locale; label: string; native: string }[] = [
  { id: 'en', label: 'English', native: 'English' },
  { id: 'hi', label: 'Hindi', native: 'हिन्दी' },
];

const dictionaries: Record<Locale, Record<MessageKey, string>> = { en, hi };

/** Looks up a message and fills `{placeholders}`. A missing translation falls back to English, never to an empty string. */
export function translate(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  const text = dictionaries[locale][key] ?? en[key];
  return vars ? text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole)) : text;
}

/** `const t = useT(); t('lobby.playNow')`: text in the language the player chose. Re-renders when the language changes. */
export function useT() {
  const language = useSettings((s) => s.language);
  return useCallback((key: MessageKey, vars?: Record<string, string | number>) => translate(language, key, vars), [language]);
}

export type { MessageKey };
