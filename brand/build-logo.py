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

# ---------- the wordmark: monoline letters, height 40, drawn as stroked paths ----------
LETTERS = {  # name: (width, path)
    'L': (24, 'M0 0 V40 H24'),
    'U': (24, 'M0 0 V26 Q0 40 12 40 Q24 40 24 26 V0'),
    'D': (26, 'M0 0 H8 Q26 0 26 20 Q26 40 8 40 H0 Z'),
    'O': (28, 'M14 0 C 26 0 28 10 28 20 C 28 30 26 40 14 40 C 2 40 0 30 0 20 C 0 10 2 0 14 0 Z'),
    'M': (30, 'M0 40 V0 L15 26 L30 0 V40'),
    'A': (28, 'M0 40 L14 0 L28 40 M5.5 27 H22.5'),
    'N': (26, 'M0 40 V0 L26 40 V0'),
    'I': (0, 'M0 0 V40'),
}
WORD = 'LUDOMANIA'
STROKE = 7
GAP = 17

def wordmark(grad_id):
    """Returns the letters plus a per-letter gradient list. Each letter lives in its own shifted coordinate system, so each
    gradient is shifted back by the same amount; together they form one smooth gradient across the whole word."""
    x = STROKE / 2
    letters = []
    for i, ch in enumerate(WORD):
        w, d = LETTERS[ch]
        letters.append((i, x, d))
        x += w + GAP
    width = x - GAP + STROKE / 2
    height = 40 + STROKE
    parts = ''.join(f'<path transform="translate({lx:.1f} {STROKE / 2})" d="{d}" stroke="url(#{grad_id}{i})"/>' for i, lx, d in letters)
    body = f'<g fill="none" stroke-width="{STROKE}" stroke-linecap="round" stroke-linejoin="round">{parts}</g>'
    offsets = [lx for _, lx, _ in letters]
    return body, width, height, offsets

def word_defs(grad_id, width, stops, offsets):
    s = ''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in stops)
    return ''.join(
        f'<linearGradient id="{grad_id}{i}" gradientUnits="userSpaceOnUse" x1="{-off:.1f}" y1="0" x2="{width - off:.1f}" y2="0">{s}</linearGradient>'
        for i, off in enumerate(offsets))

DARK_STOPS = [(0, '#c4b5fd'), (0.5, '#f0abfc'), (1, '#fdba74')]
LIGHT_STOPS = [(0, '#5b21b6'), (0.5, '#a21caf'), (1, '#c2410c')]

def lockup(stops, tag):
    body, ww, wh, offs = wordmark(f'{tag}w')
    mark_size = 64
    scale = mark_size / 128
    gap = 18
    total_w = mark_size + gap + ww
    height = max(mark_size, wh)
    inner = (f'<defs>{MARK_DEFS(tag)}{word_defs(f"{tag}w", ww, stops, offs)}</defs>'
             f'<g transform="scale({scale})">{mark_body(tag)}</g>'
             f'<g transform="translate({mark_size + gap} {(height - wh) / 2:.1f})">{body}</g>')
    return svg(f'0 0 {total_w:.0f} {height:.0f}', f'{total_w:.0f}', f'{height:.0f}', inner, 'Ludomania'), total_w, height

def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)

mark = svg('0 0 128 128', 128, 128, f'<defs>{MARK_DEFS("m")}</defs>{mark_body("m")}', 'Ludomania')
dark, dw, dh = lockup(DARK_STOPS, 'a')
light, _, _ = lockup(LIGHT_STOPS, 'b')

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
