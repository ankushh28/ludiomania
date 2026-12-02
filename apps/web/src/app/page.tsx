import type { Metadata } from 'next';
import { Home } from '@/components/Home';
import { Hero, LandingSections, FAQ } from '@/components/landing';
import { faqLd, gameLd, graph, ldString, organizationLd, websiteLd } from '@/lib/seo';
import { SITE } from '@/lib/site';

export const metadata: Metadata = {
  title: { absolute: `${SITE.name}: Play Ludo Online Free with Friends or Computer` },
  description: SITE.description,
  alternates: { canonical: '/', languages: { en: '/', hi: '/hi', 'x-default': '/' } },
};

// Hero and sections are rendered on the server so search engines and link previews see real content; Home decides what a
// signed-in player sees instead (the lobby).
export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldString(graph(organizationLd, websiteLd, gameLd, faqLd(FAQ))) }} />
      <Home hero={<Hero />} sections={<LandingSections />} />
    </>
  );
}
