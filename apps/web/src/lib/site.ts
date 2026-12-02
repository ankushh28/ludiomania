/** One place for the public identity of the site. Change these and every page, the sitemap and the social preview follow. */
export const SITE = {
  name: 'Ludomania',
  domain: 'ludomania.in',
  url: process.env.NEXT_PUBLIC_SITE_URL ?? 'https://ludomania.in',
  /** Create this mailbox (see docs/DEPLOY.md) before you publish: the legal pages promise a reply from it. */
  supportEmail: 'support@ludomania.in',
  tagline: 'Roll. Race. Rule the board.',
  description: 'Play Ludo online with friends or the computer. Free to play, fair server-side dice, private rooms, tournaments and daily rewards, on your phone or computer.',
  /** Shown at the top of the Privacy Policy and Terms. Update when you change them. */
  legalUpdated: '30 November 2026',
} as const;
