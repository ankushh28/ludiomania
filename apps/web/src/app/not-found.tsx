import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto mt-24 max-w-md space-y-4 rounded-3xl border border-white/20 bg-white/10 p-6 text-center shadow-xl backdrop-blur">
      <div className="text-5xl">🧭</div>
      <h1 className="text-2xl font-extrabold">Page not found</h1>
      <p className="text-sm opacity-80">That page doesn&apos;t exist, or the link has expired.</p>
      <Link href="/" className="btn">Back to lobby</Link>
    </div>
  );
}
