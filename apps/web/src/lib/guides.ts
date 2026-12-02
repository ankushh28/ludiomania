import type { Metadata } from 'next';
import { SITE } from '@/lib/site';

/** The public guide pages. One list feeds the pages' metadata, the sitemap, the footer and the "related guides" links. */
export interface Guide {
  slug: string;
  /** Used for the <title> (the site name is added by the template) and link text. */
  title: string;
  h1: string;
  description: string;
  keywords: string[];
  /** Path of the Hindi version of this guide, when there is one (used for hreflang). */
  hi?: string;
  /** ISO date the content was last reviewed: shown on the page, in structured data and in the sitemap. */
  updated: string;
}

export const GUIDES: Guide[] = [
  {
    slug: 'play-ludo-online',
    title: 'Play Ludo Online Free',
    h1: 'Play Ludo Online for Free',
    description: 'Play Ludo online free in your browser: quick matches, private rooms with friends, practice against the computer, tournaments and daily rewards. No download, no sign-up needed.',
    keywords: ['play ludo online', 'ludo online free', 'online ludo game', 'ludo game online multiplayer', 'ludo no download'],
    updated: '2026-12-02',
  },
  {
    slug: 'how-to-play-ludo',
    title: 'How to Play Ludo: Rules for Beginners',
    h1: 'How to Play Ludo: The Complete Rules',
    description: 'Learn the rules of Ludo in minutes: how to get a token out, move, capture, use safe squares, get extra turns and win. Includes the three-sixes rule and 2, 3 and 4 player games.',
    keywords: ['how to play ludo', 'ludo rules', 'ludo game rules', 'ludo for beginners', 'ludo safe squares', 'ludo three sixes rule'],
    hi: '/hi/how-to-play-ludo',
    updated: '2026-12-02',
  },
  {
    slug: 'ludo-strategy-tips',
    title: 'Ludo Strategy: 10 Tips to Win More Games',
    h1: 'Ludo Strategy: 10 Tips to Win More Games',
    description: 'Ten practical Ludo tips that win games: when to bring tokens out, how to use safe squares, when to capture, how to defend and how to finish. Works for classic and Master mode.',
    keywords: ['ludo tips', 'ludo strategy', 'how to win ludo', 'ludo tricks', 'ludo winning tips'],
    updated: '2026-12-02',
  },
  {
    slug: 'play-ludo-with-friends',
    title: 'Play Ludo with Friends Online',
    h1: 'Play Ludo with Friends Online',
    description: 'Create a private Ludo room, share the 5-letter code and play with friends and family on any phone or computer. Invite from your friends list, chat with emoji and let others watch.',
    keywords: ['play ludo with friends', 'ludo with friends online', 'private ludo room', 'ludo room code', 'ludo family game online'],
    updated: '2026-12-02',
  },
  {
    slug: 'ludo-master-mode',
    title: 'Ludo Master Mode Explained',
    h1: 'Ludo Master Mode: Capture First, Then Go Home',
    description: 'Master mode is a tougher way to play Ludo: you must capture an opponent before any token can enter the home column. Learn the rules, the strategy and how a stalemate is settled.',
    keywords: ['ludo master mode', 'ludo variations', 'ludo capture rule', 'hard ludo', 'ludo game modes'],
    updated: '2026-12-02',
  },
];

export const guideOf = (slug: string): Guide => {
  const g = GUIDES.find((x) => x.slug === slug);
  if (!g) throw new Error(`Unknown guide ${slug}`);
  return g;
};

export function guideMetadata(slug: string): Metadata {
  const g = guideOf(slug);
  return {
    title: g.title,
    description: g.description,
    keywords: g.keywords,
    alternates: { canonical: `/${g.slug}`, ...(g.hi ? { languages: { en: `/${g.slug}`, hi: g.hi, 'x-default': `/${g.slug}` } } : {}) },
    openGraph: { type: 'article', title: `${g.title} | ${SITE.name}`, description: g.description, url: `/${g.slug}`, publishedTime: g.updated, modifiedTime: g.updated },
    twitter: { card: 'summary_large_image', title: g.title, description: g.description },
  };
}
