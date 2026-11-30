import type { Metadata } from 'next';
import { Home } from '@/components/Home';
import { Hero, LandingSections, faqJsonLd } from '@/components/landing';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: { absolute: `${SITE.name}: Play Ludo Online Free with Friends` },
  description: SITE.description,
  alternates: { canonical: '/' },
};

// Hero and sections are rendered on the server so search engines and link previews see real content; Home decides what a
// signed-in player sees instead (the lobby).
export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
      <Home hero={<Hero />} sections={<LandingSections />} />
    </>
  );
}
