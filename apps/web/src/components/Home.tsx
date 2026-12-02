'use client';
import Link from 'next/link';
import { useAuth } from '@/store/auth';
import { AuthCard } from '@/components/AuthCard';
import { Logo } from '@/components/Logo';
import { Lobby } from '@/components/Lobby';

/** The signed-in lobby, or (for visitors) the landing page with the sign-in card. `hero` and `sections` are server-rendered so search engines see them. */
export function Home({ hero, sections }: { hero: React.ReactNode; sections: React.ReactNode }) {
  const { token, user, hydrated } = useAuth();

  // Until the saved login is read (and for signed-out visitors) show the landing page; it is part of the server-rendered HTML.
  if (!hydrated || !token || !user) {
    return (
      <>
        <header className="mb-6 flex items-center justify-between gap-3">
          <Link href="/" aria-label="Ludomania home"><Logo height={34} /></Link>
          <nav aria-label="Site" className="flex items-center gap-4 text-sm font-semibold">
            <Link href="/about" className="hidden opacity-80 hover:opacity-100 sm:inline">About</Link>
            <Link href="/hi" hrefLang="hi" lang="hi" className="opacity-80 hover:opacity-100">हिन्दी</Link>
            <a href="#play" className="btn !px-4 !py-2">Play now</a>
          </nav>
        </header>
        <section className="grid items-center gap-8 lg:grid-cols-2">
          {hero}
          <div id="play" className="scroll-mt-6">{hydrated ? <AuthCard /> : <div className="glass mx-auto h-[28rem] w-full max-w-md animate-pulse" aria-hidden />}</div>
        </section>
        {sections}
      </>
    );
  }

  return <Lobby />;
}
