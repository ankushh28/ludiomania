import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/site';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { path: '', priority: 1 },
    { path: '/about', priority: 0.6 },
    { path: '/contact', priority: 0.4 },
    { path: '/privacy', priority: 0.3 },
    { path: '/terms', priority: 0.3 },
  ].map((p) => ({ url: `${SITE.url}${p.path}`, changeFrequency: 'monthly' as const, priority: p.priority }));
}
