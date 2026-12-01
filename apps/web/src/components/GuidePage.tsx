import Link from 'next/link';
import { articleLd, breadcrumbLd, faqLd, graph, ldString } from '@/lib/seo';
import { GUIDES, guideOf } from '@/lib/guides';

/** Shared shell for the guide pages: breadcrumb, headline, content, FAQ, call to action, related guides and structured data. */
export function GuidePage({ slug, faq, children }: { slug: string; faq?: readonly (readonly [string, string])[]; children: React.ReactNode }) {
  const g = guideOf(slug);
  const path = `/${g.slug}`;
  const related = GUIDES.filter((x) => x.slug !== slug);
  const data = graph(
    breadcrumbLd([{ name: 'Home', path: '/' }, { name: g.title, path }]),
    articleLd({ path, headline: g.h1, description: g.description, updated: g.updated }),
    ...(faq ? [faqLd(faq)] : []),
  );
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldString(data) }} />
      <nav aria-label="Breadcrumb" className="text-sm opacity-70">
        <ol className="flex flex-wrap gap-1 !space-y-0 [&_li]:!ml-0 [&_li]:!list-none">
          <li><Link href="/">Home</Link> <span aria-hidden>/</span></li>
          <li aria-current="page">{g.title}</li>
        </ol>
      </nav>
      <h1>{g.h1}</h1>
      <p className="text-xs opacity-60">Last updated <time dateTime={g.updated}>{new Date(g.updated).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</time></p>
      {children}
      {faq && (
        <section aria-labelledby="faq">
          <h2 id="faq">Frequently asked questions</h2>
          <div className="space-y-3">
            {faq.map(([q, a]) => (
              <details key={q} className="rounded-2xl bg-black/10 p-4 dark:bg-white/10">
                <summary className="cursor-pointer font-bold">{q}</summary>
                <p className="mt-2 text-sm">{a}</p>
              </details>
            ))}
          </div>
        </section>
      )}
      <section className="rounded-3xl bg-gradient-to-r from-indigo-500/20 to-pink-500/20 p-6 text-center !no-underline">
        <p className="text-xl font-extrabold">Ready to play?</p>
        <p className="mb-4 text-sm opacity-80">Free, no download. Start as a guest in one tap.</p>
        <Link href="/" className="btn !no-underline">Play Ludo now</Link>
      </section>
      <section aria-labelledby="related">
        <h2 id="related">More Ludo guides</h2>
        <ul>
          {related.map((r) => <li key={r.slug}><Link href={`/${r.slug}`}>{r.title}</Link>: {r.description.split('. ')[0].replace(/\.$/, '')}.</li>)}
        </ul>
      </section>
    </>
  );
}
