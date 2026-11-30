import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/site';

// Public pages may be indexed; game, account and admin screens are for players only.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/room/', '/admin', '/profile', '/store', '/friends', '/rewards', '/season', '/tournaments', '/achievements', '/leaderboard'] }],
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
