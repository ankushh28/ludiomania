import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/site';
import { GUIDES } from '@/lib/guides';

// Only public, indexable pages. lastModified comes from each page's own review date, not the build time, so crawlers can trust it.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: SITE.url, lastModified: '2026-12-02', changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE.url}/hi`, lastModified: '2026-12-02', changeFrequency: 'monthly', priority: 0.8, alternates: { languages: { en: SITE.url, hi: `${SITE.url}/hi` } } },
    { url: `${SITE.url}/hi/how-to-play-ludo`, lastModified: '2026-12-02', changeFrequency: 'monthly', priority: 0.7, alternates: { languages: { en: `${SITE.url}/how-to-play-ludo`, hi: `${SITE.url}/hi/how-to-play-ludo` } } },
    ...GUIDES.map((g) => ({ url: `${SITE.url}/${g.slug}`, lastModified: g.updated, changeFrequency: 'monthly' as const, priority: 0.8 })),
    { url: `${SITE.url}/about`, lastModified: '2026-12-02', changeFrequency: 'yearly', priority: 0.5 },
    { url: `${SITE.url}/privacy`, lastModified: '2026-11-30', changeFrequency: 'yearly', priority: 0.3 },
    { url: `${SITE.url}/terms`, lastModified: '2026-11-30', changeFrequency: 'yearly', priority: 0.3 },
  ];
}
