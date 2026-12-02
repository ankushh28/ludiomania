import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/site';

// Public pages may be indexed; game, account and admin screens are for players only (they also send X-Robots-Tag: noindex).
const PRIVATE = ['/room/', '/admin', '/profile', '/store', '/friends', '/rewards', '/tournaments', '/achievements', '/leaderboard', '/watch', '/replays'];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: PRIVATE }],
    sitemap: `${SITE.url}/sitemap.xml`,
    host: SITE.url,
  };
}
