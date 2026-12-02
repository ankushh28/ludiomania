import type { Metadata } from 'next';

// A game screen, not content for search results.
export const metadata: Metadata = { title: 'Play offline', robots: { index: false, follow: false } };

export default function OfflineLayout({ children }: { children: React.ReactNode }) {
  return children;
}
