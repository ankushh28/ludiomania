/* Contrast audit for Playwright (see e2e/a11y.spec.ts): returns the page title, then one line per piece of text that is too faint. */
(() => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blend = (top, bottom) => ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
  const page = { r: 245, g: 243, b: 255, a: 1 };
  const bgOf = (el) => {
    const layers = [];
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage !== 'none' && !cs.backgroundImage.startsWith('radial') && cs.backgroundImage.includes('gradient') && n !== document.body) return null; // gradients: skip
      const c = parse(cs.backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; }
    }
    return layers.reverse().reduce((acc, l) => blend(l, acc), { ...page, a: 1 });
  };
  const bad = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const text = t.textContent.trim();
    const el = t.parentElement;
    if (!text || /^[\p{Extended_Pictographic}\s\d%./:\-]*$/u.test(text) && !/\d/.test(text) || !el || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || el.getClientRects().length === 0) continue;
    const bg = bgOf(el);
    const fg0 = parse(cs.color);
    if (!bg || !fg0) continue;
    let opacity = 1;
    for (let n = el; n; n = n.parentElement) if (n.style.opacity === '') opacity *= Number(getComputedStyle(n).opacity); // inline opacity is an animation in progress
    const fg = blend({ ...fg0, a: fg0.a * opacity }, bg);
    const [a, b] = [lum(fg), lum(bg)];
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const size = parseFloat(cs.fontSize);
    const need = size >= 18 || (size >= 14 && Number(cs.fontWeight) >= 700) ? 3 : 4.5;
    if (ratio < need) {
      const key = `${text.slice(0, 40)} | ${ratio.toFixed(1)} | ${el.className.toString().slice(0, 70)}`;
      bad.set(key, true);
    }
  }
  return document.title + '\n' + [...bad.keys()].slice(0, 25).join('\n');
})()
