import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { SITE } from '@/lib/site';
import { GUIDES } from '@/lib/guides';

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-white/20 py-8 text-sm">
      <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
        <Link href="/" aria-label="Ludomania home"><Logo height={28} /></Link>
        <nav aria-label="Footer" className="flex flex-wrap justify-center gap-x-5 gap-y-2 font-semibold opacity-80">
          <Link href="/about" className="hover:opacity-100">About</Link>
          <Link href="/privacy" className="hover:opacity-100">Privacy Policy</Link>
          <Link href="/terms" className="hover:opacity-100">Terms of Use</Link>
          <Link href="/contact" className="hover:opacity-100">Contact</Link>
        </nav>
      </div>
      <nav aria-label="Ludo guides" className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs font-semibold opacity-70">
        {GUIDES.map((g) => <Link key={g.slug} href={`/${g.slug}`} className="hover:opacity-100">{g.title}</Link>)}
      </nav>
      <p className="mt-6 text-center text-xs opacity-60">© {new Date().getFullYear()} {SITE.name}. Free-to-play entertainment with virtual items only. No real-money gaming.</p>
    </footer>
  );
}
