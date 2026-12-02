import Link from 'next/link';
import { Logo } from '@/components/Logo';
import { SiteFooter } from '@/components/SiteFooter';

/** Shell for the public information pages: About, Privacy, Terms, Contact. */
export default function InfoLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="mb-8 flex items-center justify-between gap-3">
        <Link href="/" aria-label="Ludomania home"><Logo height={34} /></Link>
        <Link href="/" className="btn !px-4 !py-2">Play now</Link>
      </header>
      <article className="glass mx-auto max-w-3xl space-y-4 p-6 sm:p-10 [&_a]:underline [&_h1]:text-4xl [&_h1]:font-black [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-extrabold [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1">
        {children}
      </article>
      <SiteFooter />
    </>
  );
}
