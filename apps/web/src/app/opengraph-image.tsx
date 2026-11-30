import { ImageResponse } from 'next/og';
import { MARK_SVG } from '@/lib/brand';
import { SITE } from '@/lib/site';

export const alt = `${SITE.name}: ${SITE.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** The picture shown when the site is shared on WhatsApp, Facebook, X, Telegram and so on. */
export default function Image() {
  const mark = `data:image/svg+xml;utf8,${encodeURIComponent(MARK_SVG)}`;
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', padding: 80, background: 'linear-gradient(135deg,#1e1b4b 0%,#4c1d95 55%,#9d174d 100%)', color: '#fff' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={mark} width={300} height={300} alt="" />
        <div style={{ display: 'flex', flexDirection: 'column', marginLeft: 70 }}>
          <div style={{ fontSize: 110, fontWeight: 900, letterSpacing: 4 }}>LUDOMANIA</div>
          <div style={{ fontSize: 44, marginTop: 10, color: '#fbcfe8' }}>{SITE.tagline}</div>
          <div style={{ fontSize: 30, marginTop: 36, opacity: 0.85 }}>{`Free online Ludo with friends · ${SITE.domain}`}</div>
        </div>
      </div>
    ),
    size,
  );
}
