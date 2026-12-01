import { SITE } from '@/lib/site';

/** Structured data (schema.org JSON-LD) builders. Only facts that are true of the site: no invented ratings or reviews. */
const id = (suffix: string) => `${SITE.url}/#${suffix}`;

export const organizationLd = {
  '@type': 'Organization',
  '@id': id('organization'),
  name: SITE.name,
  url: SITE.url,
  logo: { '@type': 'ImageObject', url: `${SITE.url}/brand/ludomania-mark.svg` },
  email: SITE.supportEmail,
  contactPoint: [{ '@type': 'ContactPoint', contactType: 'customer support', email: SITE.supportEmail, availableLanguage: ['en'] }],
};

export const websiteLd = {
  '@type': 'WebSite',
  '@id': id('website'),
  url: SITE.url,
  name: SITE.name,
  description: SITE.description,
  inLanguage: 'en',
  publisher: { '@id': id('organization') },
};

/** The game itself, described as a free browser game. */
export const gameLd = {
  '@type': ['WebApplication', 'VideoGame'],
  '@id': id('game'),
  name: `${SITE.name}: Online Ludo`,
  url: SITE.url,
  description: SITE.description,
  applicationCategory: 'GameApplication',
  genre: ['Board game', 'Multiplayer', 'Casual'],
  operatingSystem: 'Any (runs in a modern web browser)',
  browserRequirements: 'Requires JavaScript and a modern web browser',
  playMode: 'MultiPlayer',
  numberOfPlayers: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 4 },
  isAccessibleForFree: true,
  inLanguage: 'en',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR', availability: 'https://schema.org/InStock' },
  publisher: { '@id': id('organization') },
};

export const breadcrumbLd = (trail: { name: string; path: string }[]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: trail.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, item: `${SITE.url}${t.path}` })),
});

export const articleLd = (a: { path: string; headline: string; description: string; updated: string }) => ({
  '@type': 'Article',
  '@id': `${SITE.url}${a.path}#article`,
  headline: a.headline,
  description: a.description,
  mainEntityOfPage: `${SITE.url}${a.path}`,
  datePublished: a.updated,
  dateModified: a.updated,
  inLanguage: 'en',
  author: { '@id': id('organization') },
  publisher: { '@id': id('organization') },
  image: `${SITE.url}/opengraph-image`,
});

export const faqLd = (items: readonly (readonly [string, string])[]) => ({
  '@type': 'FAQPage',
  mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
});

/** Several entities in one JSON-LD block. */
export const graph = (...nodes: object[]) => ({ '@context': 'https://schema.org', '@graph': nodes });

/** Escapes `<` so a string inside the JSON can never close the script tag. */
export const ldString = (data: object) => JSON.stringify(data).replace(/</g, '\\u003c');
