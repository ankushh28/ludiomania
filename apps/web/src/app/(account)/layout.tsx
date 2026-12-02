import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/Logo';

// Links from emails: useful to the person who received them, never for search results.
export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Shell for the pages opened from emails and for account recovery. */
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[80dvh] max-w-md flex-col justify-center gap-6">
      <Link href="/" aria-label="Ludomania home" className="mx-auto"><Logo height={36} /></Link>
      {children}
    </div>
  );
}
