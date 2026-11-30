/** Shown by Next.js while any route segment is loading. Plain CSS only, so it never depends on animation or hydration. */
export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="mx-auto mt-24 flex max-w-md flex-col items-center gap-4 text-center">
      <div className="h-12 w-12 animate-spin rounded-full border-4 border-white/30 border-t-white" />
      <p className="text-sm opacity-80">Loading…</p>
    </div>
  );
}
