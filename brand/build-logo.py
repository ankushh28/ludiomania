"""Builds the Ludomania logo files. Run from the repo root:  python brand/build-logo.py

Outputs
  brand/ludomania-mark.svg            app icon / favicon (die on a purple tile)
  brand/ludomania-logo.svg            horizontal logo for dark backgrounds
  brand/ludomania-logo-light.svg      horizontal logo for light backgrounds
  apps/web/public/brand/*.svg         the same files, served by the website
  apps/web/src/app/icon.svg           favicon (Next.js picks it up automatically)
  apps/web/src/lib/brand.ts           the same shapes as TypeScript, used by the <Logo> component

The wordmark is drawn with plain strokes (no font needed), so it looks identical everywhere.
"""
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# ---------- the mark: a tilted die; corner pips use the four Ludo colours, the centre pip is a gold safe-square star ----------
def star_path(cx, cy, r_out, r_in, points=4):
    pts = []
    for i in range(points * 2):
        r = r_out if i % 2 == 0 else r_in
        a = -math.pi / 2 + i * math.pi / points
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return 'M' + ' L'.join(f'{x:.2f} {y:.2f}' for x, y in pts) + ' Z'

# coordinates are in a 128x128 box
TILE = dict(x=4, y=4, w=120, h=120, rx=34)
DIE = dict(x=28, y=28, w=72, h=72, rx=20, rotate=-8)
PIPS = [  # (cx, cy, r, colour) in die space (before the tilt), board order: green TL, yellow TR, red BL, blue BR
    (46, 46, 7.5, '#22c55e'), (82, 46, 7.5, '#facc15'), (46, 82, 7.5, '#ef4444'), (82, 82, 7.5, '#3b82f6'),
]
STAR = star_path(64, 64, 13, 4.6)
GLOSS = 'M10 40 Q10 12 38 8 L86 8 Q60 16 44 34 Q28 52 10 40 Z'

MARK_DEFS = lambda p: f'''<linearGradient id="{p}t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7c3aed"/><stop offset=".55" stop-color="#c026d3"/><stop offset="1" stop-color="#f97316"/></linearGradient>
<linearGradient id="{p}d" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e9e5ff"/></linearGradient>
<radialGradient id="{p}s" cx=".5" cy=".4" r=".7"><stop offset="0" stop-color="#fde68a"/><stop offset="1" stop-color="#f59e0b"/></radialGradient>'''

def mark_body(p):
    pips = ''.join(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{c}"/>' for cx, cy, r, c in PIPS)
    return (
        f'<rect x="{TILE["x"]}" y="{TILE["y"]}" width="{TILE["w"]}" height="{TILE["h"]}" rx="{TILE["rx"]}" fill="url(#{p}t)"/>'
        f'<path d="{GLOSS}" fill="#fff" opacity=".18"/>'
        f'<g transform="rotate({DIE["rotate"]} 64 64)">'
        f'<rect x="{DIE["x"]}" y="{DIE["y"] + 4}" width="{DIE["w"]}" height="{DIE["h"]}" rx="{DIE["rx"]}" fill="#1e1b4b" opacity=".35"/>'
        f'<rect x="{DIE["x"]}" y="{DIE["y"]}" width="{DIE["w"]}" height="{DIE["h"]}" rx="{DIE["rx"]}" fill="url(#{p}d)"/>'
        f'{pips}<path d="{STAR}" fill="url(#{p}s)" stroke="#b45309" stroke-width="1.2" stroke-linejoin="round"/>'
        f'</g>'
    )

def svg(viewbox, w, h, inner, title):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{viewbox}" width="{w}" height="{h}" role="img" aria-label="{title}">'
            f'<title>{title}</title>{inner}</svg>\n')

# ---------- the wordmark: chunky "sticker" letters (thick rounded strokes, dark outline, warm gradient face), no font needed ----------
H = 28  # letter height along the stroke centre line
LETTERS = {  # name: (width, path)
    'L': (18, f'M0 0 V{H} H18'),
    'U': (20, f'M0 0 V18 Q0 {H} 10 {H} Q20 {H} 20 18 V0'),
    'D': (22, f'M0 0 H6 Q22 0 22 14 Q22 {H} 6 {H} H0 Z'),
    'O': (24, f'M12 0 C 21 0 24 6 24 14 C 24 22 21 {H} 12 {H} C 3 {H} 0 22 0 14 C 0 6 3 0 12 0 Z'),
    'M': (26, f'M0 {H} V0 L13 17 L26 0 V{H}'),
    'A': (24, f'M0 {H} L12 0 L24 {H} M5.5 19 H18.5'),
    'N': (22, f'M0 {H} V0 L22 {H} V0'),
    'I': (0, f'M0 0 V{H}'),
}
WORD = 'LUDOMANIA'
FACE = 8      # stroke width of the coloured letter face
RIM = 14      # stroke width of the dark outline behind it
GAP = 10      # distance between letters (centre line to centre line, minus letter width)
DROP = 3      # how far the 3D "extrusion" hangs below the letters
RIM_COLOR = '#2e1065'

def wordmark(tag):
    """Returns (svg body, width, height). Layers: extrusion, outline, face. Outlines of all letters are drawn before any face, so
    neighbouring letters merge into one sticker shape instead of covering each other."""
    pad = RIM / 2
    x = pad
    paths = []
    for ch in WORD:
        w, d = LETTERS[ch]
        paths.append((x, d))
        x += w + GAP
    width = x - GAP + pad
    height = H + RIM + DROP
    def layer(stroke, sw, dy=0):
        g = ''.join(f'<path transform="translate({lx:.1f} {pad + dy:.1f})" d="{d}"/>' for lx, d in paths)
        return f'<g fill="none" stroke="{stroke}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">{g}</g>'
    body = (layer('#1a0b3b', RIM, DROP) + layer(RIM_COLOR, RIM) + layer(f'url(#{tag}f)', FACE))
    return body, width, height

def word_defs(tag, height):
    # one vertical gradient across the whole word: bright yellow on top, orange to pink below
    return (f'<linearGradient id="{tag}f" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="{height:.1f}">'
            '<stop offset="0" stop-color="#fef08a"/><stop offset=".5" stop-color="#fbbf24"/><stop offset="1" stop-color="#f97316"/></linearGradient>')

def lockup(tag):
    body, ww, wh = wordmark(tag)
    mark_size = 46
    scale = mark_size / 128
    gap = 8
    total_w = mark_size + gap + ww
    height = max(mark_size, wh)
    inner = (f'<defs>{MARK_DEFS(tag)}{word_defs(tag, wh)}</defs>'
             f'<g transform="translate(0 {(height - mark_size) / 2:.1f}) scale({scale})">{mark_body(tag)}</g>'
             f'<g transform="translate({mark_size + gap} {(height - wh) / 2:.1f})">{body}</g>')
    return svg(f'0 0 {total_w:.0f} {height:.0f}', f'{total_w:.0f}', f'{height:.0f}', inner, 'Ludomania'), total_w, height

def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)

mark = svg('0 0 128 128', 128, 128, f'<defs>{MARK_DEFS("m")}</defs>{mark_body("m")}', 'Ludomania')
dark, dw, dh = lockup('a')
light, _, _ = lockup('b')  # the outlined sticker lettering reads on light and dark backgrounds alike

for folder in ('brand', 'apps/web/public/brand'):
    write(os.path.join(ROOT, folder, 'ludomania-mark.svg'), mark)
    write(os.path.join(ROOT, folder, 'ludomania-logo.svg'), dark)
    write(os.path.join(ROOT, folder, 'ludomania-logo-light.svg'), light)
write(os.path.join(ROOT, 'apps/web/src/app/icon.svg'), mark)

# ---------- TypeScript copy for the <Logo> component (the SVG text itself, so the site and the files never drift apart) ----------
import json
ts = ['// Generated by brand/build-logo.py. Do not edit by hand.',
      f'export const MARK_SVG = {json.dumps(mark.strip())};',
      f'export const LOGO_DARK_SVG = {json.dumps(dark.strip())};',
      f'export const LOGO_LIGHT_SVG = {json.dumps(light.strip())};',
      f'export const LOGO_RATIO = {dw / dh:.3f};', '']
write(os.path.join(ROOT, 'apps/web/src/lib/brand.ts'), chr(10).join(ts))
print(f'logo built: lockup {dw:.0f}x{dh:.0f}')
