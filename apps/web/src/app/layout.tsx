import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import './globals.css';
import { Providers } from '@/components/Providers';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  applicationName: SITE.name,
  title: { default: `${SITE.name}: Play Ludo Online`, template: `%s | ${SITE.name}` },
  description: SITE.description,
  keywords: ['ludo online', 'play ludo online', 'ludo with friends', 'free ludo game', 'multiplayer ludo', 'ludo board game', 'ludo vs computer', 'ludo tournaments'],
  authors: [{ name: SITE.name, url: SITE.url }],
  creator: SITE.name,
  publisher: SITE.name,
  category: 'games',
  formatDetection: { telephone: false, email: false, address: false },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 } },
  // Search Console / Bing Webmaster verification codes: set these env vars at build time (see docs/SEO.md).
  verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION, other: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION ? { 'msvalidate.01': process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION } : undefined },
  openGraph: { type: 'website', siteName: SITE.name, locale: 'en_IN', title: `${SITE.name}: ${SITE.tagline}`, description: SITE.description, url: '/' },
  twitter: { card: 'summary_large_image', title: `${SITE.name}: ${SITE.tagline}`, description: SITE.description },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0b1020' };

const themeBoot = `try{var s=JSON.parse(localStorage.getItem('ludo-settings')||'{}');if((s.state&&s.state.theme)!=='light')document.documentElement.classList.add('dark')}catch(e){document.documentElement.classList.add('dark')}`;

// Reading the request's nonce makes every page render per request, which is what a nonce-based CSP needs.
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: themeBoot }} />
      </head>
      <body>
        <a href="#content" className="sr-only z-[100] rounded-xl bg-white px-4 py-2 font-bold text-slate-900 focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
