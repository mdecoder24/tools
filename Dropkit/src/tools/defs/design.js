// Transform-engine definitions for design tools: colors, CSS generators and SVG utilities.
import { createElement as h } from 'react';
import { parseColor, formats, toHex, contrast, harmony, scale, readableOn, rgb2oklch, oklch2rgb, mix } from '../../lib/color.js';
import { fmtBytes, escHtml } from '../../lib/util.js';

const none = (opts, fn, extra = {}) => ({ in: 'none', opts, fn: (_, o, x) => fn(o, x), ...extra });
const col = (k, label, def) => ({ k, type: 'color', label, def });
const rng = (k, label, min, max, def, suffix = '', step = 1, show) => ({ k, type: 'range', label, min, max, def, suffix, step, show });
const sel = (k, label, options, def, dropdown) => ({ k, type: 'select', label, options, def, dropdown });
const rgba = (hex, a) => { const c = parseColor(hex) ?? [0, 0, 0]; return a >= 1 ? toHex(...c) : `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${+a.toFixed(2)})`; };
const stage = (children, bg = 'repeating-conic-gradient(#0000000a 0 25%, transparent 0 50%) 0 0 / 20px 20px', minHeight = 300) =>
  h('div', { className: 'panel', style: { display: 'grid', placeItems: 'center', minHeight, background: bg, overflow: 'hidden', position: 'relative' } }, children);
const cssOut = (css, extra = {}) => ({ text: css, label: 'CSS', downloadName: 'style.css', mime: 'text/css', ...extra });
const styleStr = (o) => Object.entries(o).map(([k, v]) => `  ${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}: ${v};`).join('\n');
const sw = (hex, label, sub) => h('div', { key: hex + label, style: { flex: '1 1 90px', minWidth: 90 } },
  h('div', { title: 'Click to copy', onClick: () => navigator.clipboard?.writeText(hex), style: { height: 84, background: hex, borderRadius: 10, border: '1px solid #0002', cursor: 'copy', display: 'grid', placeItems: 'end start', padding: 8, color: readableOn(parseColor(hex) ?? [0, 0, 0]), fontWeight: 700, fontSize: 12.5, fontFamily: 'var(--font-mono, monospace)' } }, hex),
  label != null && h('div', { style: { fontSize: 12, marginTop: 4, fontWeight: 650 } }, label), sub && h('div', { className: 'muted', style: { fontSize: 11 } }, sub));
const swatches = (list) => h('div', { className: 'panel', style: { display: 'flex', gap: 10, flexWrap: 'wrap' } }, list);
const rand = (seed) => { let s = (seed * 9301 + 49297) % 233280 || 1; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; };
const need = (c, what = 'color') => { if (!c) throw new Error(`That is not a valid ${what}. Try #3554f5, rgb(53 84 245), hsl(230 90% 58%) or a name like teal.`); return c; };

/* ---------- SVG helpers ---------- */
const SVG_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generator: Sketch 99 -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:sketch="http://www.bohemiancoding.com/sketch/ns" width="120" height="120" viewBox="0 0 120 120">
  <title>Badge</title>
  <metadata>created with an editor</metadata>
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffd400"/><stop offset="1" stop-color="#ff7a00"/></linearGradient>
  </defs>
  <circle cx="60.000000" cy="60.000000" r="54.123456" fill="url(#g)" sketch:type="MSShapeGroup"/>
  <path d="M 38.500000 62.250000 L 53.000000 76.000000 L 83.750000 44.500000" fill="none" stroke="#111111" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
function parseSvg(s) {
  const d = new DOMParser().parseFromString(s, 'image/svg+xml'); const err = d.querySelector('parsererror'); const root = d.documentElement;
  if (err || root.nodeName.toLowerCase() !== 'svg') throw new Error(s.trim() ? 'This is not valid SVG markup.' : 'Paste some SVG code first.');
  return { d, root };
}
async function safeSvg(s) { const { default: DOMPurify } = await import('dompurify'); return DOMPurify.sanitize(s, { USE_PROFILES: { svg: true, svgFilters: true } }); }
const svgUrl = (s) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`;
function svgReport(s) {
  const { d, root } = parseSvg(s); const all = [...d.getElementsByTagName('*')]; const counts = {};
  all.forEach((e) => { counts[e.localName] = (counts[e.localName] ?? 0) + 1; });
  const risky = [];
  if (counts.script) risky.push(`${counts.script} <script> element(s)`);
  const handlers = all.flatMap((e) => [...e.attributes].filter((a) => /^on/i.test(a.name)).map((a) => `${e.localName}[${a.name}]`)); if (handlers.length) risky.push(`Event handlers: ${handlers.slice(0, 6).join(', ')}${handlers.length > 6 ? '…' : ''}`);
  const ext = all.flatMap((e) => [...e.attributes].filter((a) => /href$/i.test(a.name) && /^(https?:|\/\/)/i.test(a.value)).map((a) => a.value)); if (ext.length) risky.push(`External references: ${ext.slice(0, 3).join(', ')}`);
  if (all.some((e) => [...e.attributes].some((a) => /^\s*javascript:/i.test(a.value)))) risky.push('javascript: URLs');
  if (counts.foreignObject) risky.push(`${counts.foreignObject} <foreignObject> (can embed HTML)`);
  if (/<!ENTITY/i.test(s)) risky.push('XML entity declarations');
  return { root, counts, risky, all };
}
const NUM = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
const roundTo = (m, p) => String(+(+m).toFixed(p) || 0);
/** Rounds every number in a list, adding a space where rounding removed the only separator (.999.999 → 1 1, not 11). */
function roundList(v, p) {
  let out = '', last = 0, prev = false;
  for (const m of v.matchAll(NUM)) { const gap = v.slice(last, m.index), n = roundTo(m[0], p); out += gap; if (!gap && prev && n[0] !== '-') out += ' '; out += n; prev = true; last = m.index + m[0].length; }
  return (out + v.slice(last)).replace(/\s+/g, ' ').trim();
}
/** Path data needs its own reader: arc flags are single digits that may be glued to the next number (a1 1 0 01.5.5). */
function roundPath(d, p) {
  return d.replace(/([MLHVCSQTAZ])([^MLHVCSQTAZ]*)/gi, (_, c, args) => {
    if (c.toLowerCase() !== 'a') return c + roundList(args, p);
    const out = []; let i = 0;
    while (i < args.length) {
      const sep = args.slice(i).match(/^[\s,]+/); if (sep) { i += sep[0].length; continue; }
      const k = out.length % 7; const m = args.slice(i).match(k === 3 || k === 4 ? /^[01]/ : /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i);
      if (!m) return c + args; // not valid arc data: leave it alone
      out.push(k === 3 || k === 4 ? m[0] : roundTo(m[0], p)); i += m[0].length;
    }
    return c + out.join(' ');
  }).trim();
}
function optimizeSvg(s, o) {
  const { d, root } = parseSvg(s);
  const walk = (n) => {
    for (const c of [...n.childNodes]) {
      if (c.nodeType === 8 && o.comments) { c.remove(); continue; }
      if (c.nodeType === 3 && !c.textContent.trim() && !['text', 'tspan', 'textPath'].includes(n.localName)) { c.remove(); continue; }
      if (c.nodeType !== 1) continue;
      if (o.meta && ['metadata', 'title', 'desc'].includes(c.localName) && n === root) { c.remove(); continue; }
      if (o.meta && c.namespaceURI !== 'http://www.w3.org/2000/svg') { c.remove(); continue; }
      for (const a of [...c.attributes]) {
        if (o.meta && (a.prefix && !['xlink', 'xml'].includes(a.prefix) || /^(sketch|inkscape|sodipodi|data-name|serif|figma)/i.test(a.name))) { c.removeAttribute(a.name); continue; }
        if (o.precision >= 0 && /^(d|points|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|width|height|transform|viewBox|offset|stroke-width)$/.test(a.name)) c.setAttribute(a.name, a.name === 'd' ? roundPath(a.value, +o.precision) : roundList(a.value, +o.precision));
      }
      if (o.empty && ['g', 'defs'].includes(c.localName) && !c.childNodes.length && !c.attributes.length) { c.remove(); continue; }
      walk(c);
    }
  };
  for (const a of [...root.attributes]) if (o.meta && a.name.startsWith('xmlns:') && !['xmlns:xlink'].includes(a.name)) root.removeAttribute(a.name);
  walk(root);
  if (o.meta) for (const n of [...d.childNodes]) if (n !== root) n.remove();
  let out = new XMLSerializer().serializeToString(root);
  if (!/xlink:/.test(out)) out = out.replace(/\s+xmlns:xlink="[^"]*"/, '');
  if (o.minify) out = (/<(text|style)[\s>]/.test(out) ? out : out.replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ')).replace(/\s*\/>/g, '/>');
  return out;
}

/* ---------- font metadata (sfnt name table) ---------- */
function sfntNames(buf) {
  const v = new DataView(buf); const tag = v.getUint32(0);
  if (tag !== 0x00010000 && tag !== 0x4f54544f && tag !== 0x74727565) return null;
  const n = v.getUint16(4); const tables = {};
  for (let i = 0; i < n; i++) { const o = 12 + i * 16; tables[String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3))] = { off: v.getUint32(o + 8), len: v.getUint32(o + 12) }; }
  const out = { tables: Object.keys(tables) };
  if (tables.maxp) out.glyphs = v.getUint16(tables.maxp.off + 4);
  if (tables.name) {
    const base = tables.name.off; const count = v.getUint16(base + 2), strOff = base + v.getUint16(base + 4); const ids = { 0: 'Copyright', 1: 'Family', 2: 'Style', 4: 'Full name', 5: 'Version', 6: 'PostScript name', 8: 'Manufacturer', 9: 'Designer', 11: 'Vendor URL', 13: 'License', 14: 'License URL', 16: 'Typographic family' };
    for (let i = 0; i < count; i++) {
      const r = base + 6 + i * 12; const pid = v.getUint16(r), eid = v.getUint16(r + 2), lang = v.getUint16(r + 4), id = v.getUint16(r + 6), len = v.getUint16(r + 8), off = v.getUint16(r + 10);
      if (!ids[id] || out[ids[id]]) continue; const bytes = new Uint8Array(buf, strOff + off, len);
      if (pid === 3 || pid === 0) { if (pid === 3 && lang !== 0x409 && eid !== 0) continue; let s = ''; for (let k = 0; k < len; k += 2) s += String.fromCharCode((bytes[k] << 8) | bytes[k + 1]); out[ids[id]] = s; }
      else if (pid === 1) out[ids[id]] = String.fromCharCode(...bytes);
    }
  }
  if (tables['OS/2']) { const o = tables['OS/2'].off; out.weight = v.getUint16(o + 4); }
  out.variable = !!tables.fvar; out.color = !!(tables.COLR || tables.CBDT || tables.sbix || tables.SVG);
  return out;
}

const FONT_STACKS = {
  Inter: '"Inter Variable", Inter, system-ui, sans-serif', 'System UI': 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', Helvetica: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  Avenir: 'Avenir, "Avenir Next", Montserrat, "Segoe UI", sans-serif', Futura: 'Futura, "Century Gothic", "Trebuchet MS", sans-serif', 'Gill Sans': '"Gill Sans", "Gill Sans MT", Calibri, sans-serif',
  Verdana: 'Verdana, Geneva, Tahoma, sans-serif', Optima: 'Optima, Candara, "Noto Sans", sans-serif', Georgia: 'Georgia, Cambria, "Times New Roman", serif', Palatino: '"Palatino Linotype", Palatino, "Book Antiqua", serif',
  Garamond: 'Garamond, "EB Garamond", Baskerville, serif', Baskerville: 'Baskerville, "Baskerville Old Face", Georgia, serif', Didot: 'Didot, "Bodoni MT", "Bodoni 72", serif', 'Times': '"Times New Roman", Times, serif',
  Rockwell: 'Rockwell, "Roboto Slab", "Courier New", serif', 'Courier': '"Courier New", Courier, monospace', 'Monospace': 'ui-monospace, "SF Mono", Menlo, Consolas, monospace', Impact: 'Impact, Haettenschweiler, "Arial Narrow Bold", sans-serif',
};
const PAIRS = [['Didot', 'Inter'], ['Georgia', 'Verdana'], ['Futura', 'Garamond'], ['Helvetica', 'Georgia'], ['Baskerville', 'Gill Sans'], ['Rockwell', 'System UI'], ['Avenir', 'Palatino'], ['Impact', 'Helvetica'], ['Inter', 'Inter'], ['Optima', 'Baskerville']];

/* ---------- patterns as CSS ---------- */
function cssPattern(p) {
  const a = p.fg, b = p.bg, s = +p.size;
  switch (p.kind) {
    case 'dots': return { 'background-color': b, 'background-image': `radial-gradient(${a} ${(s * p.weight) / 100}px, transparent ${(s * p.weight) / 100 + 0.5}px)`, 'background-size': `${s}px ${s}px` };
    case 'grid': return { 'background-color': b, 'background-image': `linear-gradient(${a} ${p.weight / 10}px, transparent ${p.weight / 10}px), linear-gradient(90deg, ${a} ${p.weight / 10}px, transparent ${p.weight / 10}px)`, 'background-size': `${s}px ${s}px` };
    case 'stripes': return { 'background': `repeating-linear-gradient(${p.angle}deg, ${a} 0 ${(s * p.weight) / 100}px, ${b} ${(s * p.weight) / 100}px ${s}px)` };
    case 'checks': return { 'background-color': b, 'background-image': `repeating-conic-gradient(${a} 0 25%, transparent 0 50%)`, 'background-size': `${s}px ${s}px` };
    case 'diagonal': return { 'background-color': b, 'background-image': `repeating-linear-gradient(45deg, ${a} 0 ${p.weight / 10}px, transparent ${p.weight / 10}px ${s / 2}px), repeating-linear-gradient(-45deg, ${a} 0 ${p.weight / 10}px, transparent ${p.weight / 10}px ${s / 2}px)` };
    case 'zigzag': return { 'background': `linear-gradient(135deg, ${a} 25%, transparent 25%) -${s / 2}px 0 / ${s}px ${s}px, linear-gradient(225deg, ${a} 25%, transparent 25%) -${s / 2}px 0 / ${s}px ${s}px, linear-gradient(315deg, ${a} 25%, transparent 25%) 0 0 / ${s}px ${s}px, linear-gradient(45deg, ${a} 25%, ${b} 25%) 0 0 / ${s}px ${s}px` };
    case 'triangles': return { 'background-color': b, 'background-image': `linear-gradient(45deg, ${a} 50%, transparent 50%)`, 'background-size': `${s}px ${s}px` };
    case 'waves': return { 'background-color': b, 'background-image': `radial-gradient(circle at 100% 50%, transparent ${s * 0.2}px, ${a} ${s * 0.21}px ${s * 0.3}px, transparent ${s * 0.31}px), radial-gradient(circle at 0% 50%, transparent ${s * 0.2}px, ${a} ${s * 0.21}px ${s * 0.3}px, transparent ${s * 0.31}px)`, 'background-size': `${s}px ${s}px`, 'background-position': `0 0, ${s / 2}px ${s / 2}px` };
    case 'plus': return { 'background-color': b, 'background-image': `linear-gradient(${a} ${p.weight / 10}px, transparent ${p.weight / 10}px), linear-gradient(90deg, ${a} ${p.weight / 10}px, transparent ${p.weight / 10}px)`, 'background-size': `${s}px ${s}px`, 'background-position': `${s / 2 - p.weight / 20}px ${s / 2 - p.weight / 20}px` };
    default: return { 'background': `radial-gradient(circle, ${a} 0 ${s / 6}px, transparent ${s / 6}px) 0 0 / ${s}px ${s}px, radial-gradient(circle, ${a} 0 ${s / 6}px, ${b} ${s / 6}px) ${s / 2}px ${s / 2}px / ${s}px ${s}px` };
  }
}
const cssBlock = (sel, o) => `${sel} {\n${Object.entries(o).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}`;
const reactStyle = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), v]));

export const defs = {
  'color-tools': none([col('c', 'Pick a color', '#3554f5'), { k: 'txt', type: 'text', label: 'Or type any CSS color', placeholder: 'e.g. rgb(255 80 0), hsl(200 80% 50%), oklch(70% 0.15 150), tomato' }, rng('alpha', 'Opacity', 0, 100, 100, '%')], (o) => {
    const c = need(parseColor(o.txt?.trim() || o.c)); const a = o.txt?.trim() && c[3] < 1 ? c[3] : o.alpha / 100; const f = formats(c[0], c[1], c[2], a); const hex = toHex(c[0], c[1], c[2]);
    const tints = [0.85, 0.7, 0.5, 0.3, 0.15].map((t) => toHex(...mix(c, [255, 255, 255], t))); const shades = [0.15, 0.3, 0.5, 0.7, 0.85].map((t) => toHex(...mix(c, [0, 0, 0], t)));
    return { custom: h('div', { className: 'stack' }, stage(h('div', { style: { width: 180, height: 180, borderRadius: 24, background: f.RGB.startsWith('rgb(') && a < 1 ? `rgba(${c[0]},${c[1]},${c[2]},${a})` : hex, boxShadow: '0 10px 30px #0003' } }), undefined, 240),
      swatches([...tints.map((x) => sw(x, null)), sw(hex, 'Base'), ...shades.map((x) => sw(x, null))])),
      rows: [...Object.entries(f), ['CSS variable', `--color: ${f.HEX};`], ['Contrast on white', `${contrast(c, [255, 255, 255]).toFixed(2)} : 1`], ['Contrast on black', `${contrast(c, [0, 0, 0]).toFixed(2)} : 1`]], rowsTitle: 'Formats' };
  }),
  'contrast-checker': none([col('fg', 'Text color', '#1f2937'), col('bg', 'Background', '#fde68a'), { k: 'fgT', type: 'text', label: 'Or type text color', placeholder: 'any CSS color' }, { k: 'bgT', type: 'text', label: 'Or type background', placeholder: 'any CSS color' }], (o) => {
    const fg = need(parseColor(o.fgT?.trim() || o.fg)), bg = need(parseColor(o.bgT?.trim() || o.bg)); const r = contrast(fg, bg); const ok = (t) => (r >= t ? '✅ Pass' : '❌ Fail');
    let suggestion = null;
    if (r < 4.5) { const [L, C, H] = rgb2oklch(...fg); const bgL = rgb2oklch(...bg)[0]; for (let i = 1; i <= 100; i++) { const L2 = bgL > 0.5 ? L - i * 0.01 : L + i * 0.01; if (L2 < 0 || L2 > 1) break; const c2 = oklch2rgb(L2, C, H).map(Math.round); if (contrast(c2, bg) >= 4.5) { suggestion = toHex(...c2); break; } } }
    return { big: ['Contrast ratio', `${r.toFixed(2)} : 1`],
      custom: h('div', { className: 'panel', style: { background: toHex(...bg), color: toHex(...fg), padding: 28 } }, h('div', { style: { fontSize: 32, fontWeight: 800, marginBottom: 8 } }, 'Large heading text'), h('div', { style: { fontSize: 15 } }, 'Normal body text at 15px. The quick brown fox jumps over the lazy dog.'), h('div', { style: { fontSize: 12, marginTop: 6 } }, 'Small print at 12px.'),
        h('button', { style: { marginTop: 14, border: `2px solid ${toHex(...fg)}`, color: toHex(...fg), background: 'transparent', padding: '8px 14px', borderRadius: 8, fontWeight: 700 } }, 'Button outline')),
      rows: [['Normal text · AA (4.5:1)', ok(4.5)], ['Normal text · AAA (7:1)', ok(7)], ['Large text · AA (3:1)', ok(3)], ['Large text · AAA (4.5:1)', ok(4.5)], ['UI components & icons (3:1)', ok(3)], suggestion && ['Nearest passing text color (AA)', suggestion]], rowsTitle: 'WCAG 2.2 results' };
  }),
  'palette-generator': none([col('c', 'Base color', '#3554f5'), sel('mode', 'Palette', [['analogous', 'Analogous'], ['complementary', 'Complementary'], ['triadic', 'Triadic'], ['tetradic', 'Tetradic'], ['split', 'Split complementary'], ['monochrome', 'Monochrome'], ['scale', 'Full scale 50–950'], ['random', 'Random']], 'analogous', true), { k: 'name', type: 'text', label: 'Variable name', def: 'brand' }], (o, x) => {
    let base = need(parseColor(o.c)); let list;
    if (o.mode === 'random') { const R = rand(x.seed + 7); base = oklch2rgb(0.55 + R() * 0.25, 0.08 + R() * 0.12, R() * 360).map(Math.round); list = harmony(base, ['analogous', 'triadic', 'tetradic', 'split'][Math.floor(R() * 4)]).map((c, i) => [i, c]); }
    else if (o.mode === 'scale') list = scale(base); else list = harmony(base, o.mode).map((c, i) => [i + 1, c]);
    const name = (o.name || 'color').replace(/[^\w-]/g, '');
    const hexes = list.map(([k, c]) => [k, toHex(...c)]);
    return { custom: swatches(hexes.map(([k, hx]) => sw(hx, o.mode === 'scale' ? String(k) : null, formats(...parseColor(hx)).HSL))),
      text: `:root {\n${hexes.map(([k, hx]) => `  --${name}-${k}: ${hx};`).join('\n')}\n}\n\n/* Tailwind */\n${name}: {\n${hexes.map(([k, hx]) => `  ${typeof k === 'number' && o.mode === 'scale' ? k : `'${k}'`}: '${hx}',`).join('\n')}\n}\n\n/* JSON */\n${JSON.stringify(hexes.map((x) => x[1]))}`, label: 'Code', downloadName: `${name}-palette.css` };
  }, { regen: true, button: 'Shuffle' }),
  'gradient-generator': none([sel('type', 'Type', [['linear', 'Linear'], ['radial', 'Radial'], ['conic', 'Conic']]), rng('angle', 'Angle', 0, 360, 135, '°', 1, (v) => v.type !== 'radial'), sel('shape', 'Shape', [['circle', 'Circle'], ['ellipse', 'Ellipse']], 'circle', false),
      { k: 'stops', type: 'textarea', label: 'Color stops (color and optional %, one per line)', def: '#ff7a00 0%\n#ff2d95 50%\n#6b3cff 100%', rows: 4, wide: true }, sel('pos', 'Center', [['center', 'Center'], ['top left', 'Top left'], ['top', 'Top'], ['top right', 'Top right'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right']], 'center', true), { k: 'repeat', type: 'check', label: 'Repeating' }], (o) => {
    const stops = o.stops.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const m = l.match(/^(.*?)(?:\s+(-?[\d.]+%?))?$/); const c = parseColor(m[1].trim()); if (!c) throw new Error(`“${m[1]}” is not a color.`); return `${m[1].trim()}${m[2] ? ` ${m[2].endsWith('%') ? m[2] : `${m[2]}%`}` : ''}`; });
    if (stops.length < 2) throw new Error('Add at least two colors.');
    const fn = `${o.repeat ? 'repeating-' : ''}${o.type}-gradient`; const head = o.type === 'linear' ? `${o.angle}deg` : o.type === 'radial' ? `${o.shape} at ${o.pos}` : `from ${o.angle}deg at ${o.pos}`;
    const g = `${fn}(${head}, ${stops.join(', ')})`; const fallback = toHex(...parseColor(stops[0].replace(/\s+-?[\d.]+%$/, '')).slice(0, 3));
    return { custom: stage(h('div', { style: { width: '100%', height: 280, borderRadius: 14, background: g } }), 'transparent'), ...cssOut(`.gradient {\n  background: ${fallback};\n  background: ${g};\n}`) };
  }),
  'css-shadow': none([rng('x', 'Offset X', -60, 60, 0, 'px'), rng('y', 'Offset Y', -60, 60, 12, 'px'), rng('blur', 'Blur', 0, 120, 32, 'px'), rng('spread', 'Spread', -40, 40, -6, 'px'), col('color', 'Shadow color', '#0f172a'), rng('op', 'Opacity', 0, 100, 18, '%'),
      rng('layers', 'Layers (smoother)', 1, 6, 3), col('box', 'Box color', '#ffffff'), col('bg', 'Background', '#eef1f6'), { k: 'inset', type: 'check', label: 'Inset' }], (o) => {
    const n = +o.layers; const parts = Array.from({ length: n }, (_, i) => { const k = n === 1 ? 1 : (i + 1) / n; const e = k * k; return `${o.inset ? 'inset ' : ''}${Math.round(o.x * e)}px ${Math.round(o.y * e)}px ${Math.round(o.blur * e)}px ${Math.round(o.spread * k)}px ${rgba(o.color, (o.op / 100) * (n === 1 ? 1 : 0.4 + 0.6 / n))}`; });
    const sh = parts.join(',\n    ');
    return { custom: stage(h('div', { style: { width: 220, height: 160, borderRadius: 18, background: o.box, boxShadow: parts.join(', ') } }), o.bg), ...cssOut(`.card {\n  box-shadow:\n    ${sh};\n}`) };
  }),
  'border-radius': none([rng('tl', 'Top left', 0, 200, 24, 'px'), rng('tr', 'Top right', 0, 200, 24, 'px'), rng('br', 'Bottom right', 0, 200, 24, 'px'), rng('bl', 'Bottom left', 0, 200, 24, 'px'), { k: 'pct', type: 'check', label: 'Use % instead of px' }, { k: 'link', type: 'check', label: 'All corners = top left' }, col('fill', 'Fill', '#3554f5')], (o) => {
    const u = o.pct ? '%' : 'px'; const v = (k) => Math.min(o.pct ? 50 : 999, o.link ? o.tl : o[k]); const vals = [v('tl'), v('tr'), v('br'), v('bl')]; const r = new Set(vals).size === 1 ? `${vals[0]}${u}` : vals.map((x) => `${x}${u}`).join(' ');
    return { custom: stage(h('div', { style: { width: 260, height: 200, background: o.fill, borderRadius: r } })), ...cssOut(`.box {\n  border-radius: ${r};\n}`) };
  }),
  'text-shadow-generator': none([{ k: 'text', type: 'text', label: 'Text', def: 'Krudex' }, sel('style', 'Style', [['soft', 'Soft'], ['3d', '3D extrude'], ['neon', 'Neon glow'], ['brutal', 'Neo-brutal'], ['outline', 'Outline'], ['long', 'Long shadow'], ['retro', 'Retro double']], 'soft', true),
      col('fg', 'Text color', '#ffd400'), col('sc', 'Shadow color', '#111111'), rng('depth', 'Depth / size', 1, 30, 8), rng('size', 'Font size', 24, 140, 88, 'px'), col('bg', 'Background', '#2b2f3a')], (o) => {
    const d = +o.depth, c = o.sc; let ts;
    switch (o.style) {
      case '3d': ts = Array.from({ length: d }, (_, i) => `${i + 1}px ${i + 1}px 0 ${toHex(...mix(parseColor(c), [0, 0, 0], i / (d * 2)))}`).join(', ') + `, ${d + 2}px ${d + 4}px ${d * 1.5}px ${rgba('#000000', 0.4)}`; break;
      case 'neon': ts = [`0 0 ${d / 2}px #fff`, `0 0 ${d}px ${o.fg}`, `0 0 ${d * 2}px ${o.fg}`, `0 0 ${d * 4}px ${o.fg}`, `0 0 ${d * 6}px ${c}`].join(', '); break;
      case 'brutal': ts = `${d}px ${d}px 0 ${c}`; break;
      case 'outline': { const w = Math.max(1, Math.round(d / 3)); ts = [[-w, -w], [w, -w], [-w, w], [w, w], [0, -w], [0, w], [-w, 0], [w, 0]].map(([x, y]) => `${x}px ${y}px 0 ${c}`).join(', '); break; }
      case 'long': ts = Array.from({ length: d * 4 }, (_, i) => `${i + 1}px ${i + 1}px 0 ${rgba(c, 0.6 - (0.5 * i) / (d * 4))}`).join(', '); break;
      case 'retro': ts = `${d / 2}px ${d / 2}px 0 ${c}, ${d}px ${d}px 0 ${toHex(...mix(parseColor(o.fg), [255, 255, 255], 0.0))}66`; break;
      default: ts = `0 ${d / 2}px ${d * 1.5}px ${rgba(c, 0.45)}, 0 ${d / 6}px ${d / 3}px ${rgba(c, 0.3)}`;
    }
    return { custom: stage(h('div', { style: { fontSize: +o.size, fontWeight: 900, color: o.fg, textShadow: ts, fontFamily: '"Inter Variable", sans-serif', letterSpacing: '-0.02em' } }, o.text || 'Text'), o.bg), ...cssOut(`.title {\n  color: ${o.fg};\n  text-shadow: ${ts};\n}`) };
  }),
  'glassmorphism-generator': none([rng('blur', 'Blur', 0, 40, 14, 'px'), rng('alpha', 'Transparency', 0, 100, 22, '%'), col('tint', 'Tint', '#ffffff'), rng('sat', 'Saturation', 100, 250, 180, '%'), rng('radius', 'Radius', 0, 48, 20, 'px'), rng('border', 'Border opacity', 0, 100, 35, '%'),
      sel('bgk', 'Backdrop', [['blobs', 'Color blobs'], ['photo', 'Gradient'], ['dark', 'Dark']], 'blobs')], (o) => {
    const css = { background: rgba(o.tint, o.alpha / 100), backdropFilter: `blur(${o.blur}px) saturate(${o.sat}%)`, WebkitBackdropFilter: `blur(${o.blur}px) saturate(${o.sat}%)`, border: `1px solid ${rgba(o.tint, o.border / 100)}`, borderRadius: `${o.radius}px`, boxShadow: '0 8px 32px rgba(15, 23, 42, 0.18)' };
    const bg = o.bgk === 'dark' ? 'radial-gradient(circle at 20% 30%, #6b3cff 0 90px, transparent 91px), radial-gradient(circle at 80% 70%, #ff2d95 0 110px, transparent 111px), #0b0d14' : o.bgk === 'photo' ? 'linear-gradient(135deg, #ff7a00, #ff2d95 40%, #6b3cff 75%, #00c2ff)' : 'radial-gradient(circle at 25% 30%, #ffd400 0 80px, transparent 81px), radial-gradient(circle at 75% 65%, #ff2d95 0 120px, transparent 121px), radial-gradient(circle at 55% 20%, #00c2ff 0 60px, transparent 61px), #eef1f6';
    return { custom: stage(h('div', { style: { ...css, width: 300, height: 180, padding: 22, color: o.bgk === 'blobs' ? '#111' : '#fff' } }, h('div', { style: { fontWeight: 800, fontSize: 20 } }, 'Glass card'), h('div', { style: { opacity: 0.8, marginTop: 6, fontSize: 13 } }, 'Frosted background with backdrop blur.')), bg, 320),
      ...cssOut(`.glass {\n${styleStr({ background: css.background, backdropFilter: css.backdropFilter, '-webkit-backdrop-filter': css.backdropFilter, border: css.border, borderRadius: css.borderRadius, boxShadow: css.boxShadow })}\n}`) };
  }),
  'neumorphism-generator': none([col('c', 'Surface color', '#e0e5ec'), rng('size', 'Size', 80, 300, 180, 'px'), rng('radius', 'Radius', 0, 150, 40, 'px'), rng('dist', 'Distance', 2, 50, 18, 'px'), rng('int', 'Intensity', 5, 60, 22, '%'), rng('blur', 'Blur', 0, 100, 40, 'px'), sel('shape', 'Shape', [['flat', 'Flat'], ['concave', 'Concave'], ['convex', 'Convex'], ['pressed', 'Pressed']], 'flat')], (o) => {
    const c = need(parseColor(o.c)); const dark = toHex(...mix(c, [0, 0, 0], o.int / 100)); const light = toHex(...mix(c, [255, 255, 255], o.int / 100 * 1.6)); const d = +o.dist, b = +o.blur;
    const bs = o.shape === 'pressed' ? `inset ${d}px ${d}px ${b}px ${dark}, inset -${d}px -${d}px ${b}px ${light}` : `${d}px ${d}px ${b}px ${dark}, -${d}px -${d}px ${b}px ${light}`;
    const bg = o.shape === 'concave' ? `linear-gradient(145deg, ${toHex(...mix(c, [0, 0, 0], 0.07))}, ${toHex(...mix(c, [255, 255, 255], 0.12))})` : o.shape === 'convex' ? `linear-gradient(145deg, ${toHex(...mix(c, [255, 255, 255], 0.12))}, ${toHex(...mix(c, [0, 0, 0], 0.07))})` : toHex(...c);
    return { custom: stage(h('div', { style: { width: +o.size, height: +o.size, borderRadius: +o.radius, background: bg, boxShadow: bs } }), toHex(...c), 360), ...cssOut(`.neu {\n  border-radius: ${o.radius}px;\n  background: ${bg};\n  box-shadow: ${bs};\n}`) };
  }),
  'neo-brutalism-generator': none([col('bg', 'Card color', '#ffd400'), col('ink', 'Border & shadow', '#111111'), col('accent', 'Button color', '#ff5ca8'), rng('bw', 'Border width', 1, 8, 3, 'px'), rng('off', 'Shadow offset', 0, 16, 6, 'px'), rng('radius', 'Radius', 0, 24, 8, 'px'), col('page', 'Page color', '#fff8e7')], (o) => {
    const card = { background: o.bg, border: `${o.bw}px solid ${o.ink}`, borderRadius: `${o.radius}px`, boxShadow: `${o.off}px ${o.off}px 0 ${o.ink}` }; const id = 'nb' + Math.random().toString(36).slice(2, 7);
    const btn = `.${id}-btn { background: ${o.accent}; color: ${o.ink}; border: ${o.bw}px solid ${o.ink}; border-radius: ${o.radius}px; box-shadow: ${Math.max(2, o.off / 1.5)}px ${Math.max(2, o.off / 1.5)}px 0 ${o.ink}; padding: 10px 18px; font-weight: 800; cursor: pointer; transition: transform .08s, box-shadow .08s; }\n.${id}-btn:hover { transform: translate(-2px, -2px); box-shadow: ${Math.max(2, o.off / 1.5) + 2}px ${Math.max(2, o.off / 1.5) + 2}px 0 ${o.ink}; }\n.${id}-btn:active { transform: translate(${Math.max(2, o.off / 1.5)}px, ${Math.max(2, o.off / 1.5)}px); box-shadow: 0 0 0 ${o.ink}; }`;
    return { custom: h('div', null, h('style', null, btn), stage(h('div', { style: { ...card, width: 300, padding: 22, color: o.ink } }, h('div', { style: { fontWeight: 900, fontSize: 22 } }, 'Neo-brutal card'), h('p', { style: { margin: '8px 0 16px', fontSize: 14 } }, 'Thick borders, flat colors, hard shadows.'), h('button', { className: `${id}-btn` }, 'Press me')), o.page, 320)),
      ...cssOut(`.card {\n${styleStr(card)}\n}\n\n${btn.replaceAll(`.${id}-btn`, '.button')}`) };
  }),
  'css-button-generator': none([sel('style', 'Style', [['solid', 'Solid'], ['outline', 'Outline'], ['soft', 'Soft'], ['gradient', 'Gradient'], ['brutal', 'Neo-brutal'], ['pill', 'Pill + shadow']], 'solid', true), { k: 'label', type: 'text', label: 'Label', def: 'Get started' }, col('c', 'Color', '#3554f5'), rng('radius', 'Radius', 0, 30, 10, 'px'), rng('px', 'Padding X', 8, 48, 22, 'px'), rng('py', 'Padding Y', 4, 24, 12, 'px'), rng('fs', 'Font size', 11, 24, 15, 'px'), rng('fw', 'Weight', 400, 900, 700, '', 100)], (o) => {
    const c = need(parseColor(o.c)); const hex = toHex(...c); const on = readableOn(c); const darker = toHex(...mix(c, [0, 0, 0], 0.15)); const soft = toHex(...mix(c, [255, 255, 255], 0.85));
    const base = { display: 'inline-flex', alignItems: 'center', gap: '8px', padding: `${o.py}px ${o.px}px`, fontSize: `${o.fs}px`, fontWeight: o.fw, borderRadius: `${o.style === 'pill' ? 999 : o.radius}px`, border: '2px solid transparent', cursor: 'pointer', transition: 'all .15s ease', fontFamily: 'inherit' };
    const s = { solid: [{ background: hex, color: on }, { background: darker }], outline: [{ background: 'transparent', color: hex, borderColor: hex }, { background: hex, color: on }], soft: [{ background: soft, color: darker }, { background: toHex(...mix(c, [255, 255, 255], 0.75)) }],
      gradient: [{ background: `linear-gradient(135deg, ${hex}, ${toHex(...oklch2rgb(...(() => { const [L, C, H] = rgb2oklch(...c); return [L, C, (H + 40) % 360]; })()))})`, color: on }, { filter: 'brightness(1.08)', transform: 'translateY(-1px)' }],
      brutal: [{ background: hex, color: '#111', borderColor: '#111', boxShadow: '4px 4px 0 #111' }, { transform: 'translate(-2px,-2px)', boxShadow: '6px 6px 0 #111' }], pill: [{ background: hex, color: on, boxShadow: `0 8px 20px ${rgba(hex, 0.35)}` }, { transform: 'translateY(-2px)', boxShadow: `0 12px 26px ${rgba(hex, 0.45)}` }] }[o.style];
    const id = 'bt' + Math.random().toString(36).slice(2, 7); const toCss = (obj) => Object.entries(obj).map(([k, v]) => `  ${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}: ${v};`).join('\n');
    const css = `.button {\n${toCss({ ...base, ...s[0] })}\n}\n.button:hover {\n${toCss(s[1])}\n}\n.button:active {\n  transform: translateY(1px);\n}\n.button:focus-visible {\n  outline: 3px solid ${rgba(hex, 0.45)};\n  outline-offset: 2px;\n}`;
    return { custom: h('div', null, h('style', null, css.replaceAll('.button', `.${id}`)), stage(h('button', { className: id }, o.label || 'Button'), '#f6f7fb', 220)), ...cssOut(css, { text: `${css}\n\n<!-- HTML -->\n<button class="button">${escHtml(o.label)}</button>` }) };
  }),
  'css-blob-generator': none([rng('rand', 'Randomness', 0, 50, 30, '%'), rng('size', 'Size', 120, 360, 260, 'px'), col('c1', 'Color 1', '#ff7a00'), col('c2', 'Color 2', '#ff2d95'), { k: 'anim', type: 'check', label: 'Animate (morph)' }], (o, x) => {
    const R = rand(x.seed * 13 + 5); const v = () => Math.round(50 + (R() * 2 - 1) * o.rand); const shape = () => { const a = [v(), v(), v(), v()]; return `${a[0]}% ${100 - a[0]}% ${a[1]}% ${100 - a[1]}% / ${a[2]}% ${a[3]}% ${100 - a[3]}% ${100 - a[2]}%`; };
    const r1 = shape(), r2 = shape(); const bg = `linear-gradient(135deg, ${o.c1}, ${o.c2})`; const id = 'bl' + Math.random().toString(36).slice(2, 7);
    const kf = `@keyframes blob-morph {\n  0%, 100% { border-radius: ${r1}; }\n  50% { border-radius: ${r2}; }\n}`;
    return { custom: h('div', null, h('style', null, kf.replace('blob-morph', id)), stage(h('div', { style: { width: +o.size, height: +o.size, borderRadius: r1, background: bg, animation: o.anim ? `${id} 6s ease-in-out infinite` : 'none' } }))),
      ...cssOut(`.blob {\n  width: ${o.size}px;\n  height: ${o.size}px;\n  background: ${bg};\n  border-radius: ${r1};${o.anim ? '\n  animation: blob-morph 6s ease-in-out infinite;' : ''}\n}${o.anim ? `\n\n${kf}` : ''}`) };
  }, { regen: true, button: 'New shape' }),
  'css-noise-generator': none([rng('freq', 'Grain size (frequency)', 20, 200, 80, '', 1), rng('oct', 'Detail (octaves)', 1, 6, 3), rng('op', 'Opacity', 2, 100, 35, '%'), col('bg', 'Base color', '#ff7a00'), sel('blend', 'Blend', [['overlay', 'Overlay'], ['multiply', 'Multiply'], ['soft-light', 'Soft light'], ['normal', 'Normal']], 'overlay')], (o) => {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${(o.freq / 100).toFixed(2)}' numOctaves='${o.oct}' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)' opacity='${(o.op / 100).toFixed(2)}'/></svg>`;
    const url = `url("data:image/svg+xml;utf8,${encodeURIComponent(svg).replace(/%20/g, ' ').replace(/%3D/g, '=').replace(/%3A/g, ':').replace(/%2F/g, '/')}")`;
    const css = { 'background-color': o.bg, 'background-image': url, 'background-blend-mode': o.blend };
    return { custom: stage(h('div', { style: { width: '100%', height: 280, borderRadius: 14, ...reactStyle(css) } }), 'transparent'), ...cssOut(cssBlock('.grain', css), { note: `Inline SVG, ${fmtBytes(url.length)}. No image files needed.` }) };
  }),
  'mesh-gradient-generator': none([{ k: 'colors', type: 'text', label: 'Colors (comma separated)', def: '#ff7a00, #ff2d95, #6b3cff, #00c2ff, #ffd400', wide: true }, col('base', 'Base color', '#fff4e6'), rng('soft', 'Softness', 30, 100, 65, '%'), rng('n', 'Blobs', 2, 8, 5)], (o, x) => {
    const R = rand(x.seed * 31 + 11); const cs = (o.colors.match(/[a-z]+\([^)]*\)|[^,;\s]+/gi) ?? []).map((c) => { if (!parseColor(c)) throw new Error(`“${c}” is not a color.`); return c; }); if (!cs.length) throw new Error('Add at least one color.');
    const layers = Array.from({ length: +o.n }, (_, i) => `radial-gradient(at ${Math.round(R() * 100)}% ${Math.round(R() * 100)}%, ${cs[i % cs.length]} 0px, transparent ${o.soft}%)`);
    const css = { 'background-color': o.base, 'background-image': layers.join(',\n    ') };
    return { custom: stage(h('div', { style: { width: '100%', height: 320, borderRadius: 14, backgroundColor: o.base, backgroundImage: layers.join(', ') } }), 'transparent'), ...cssOut(cssBlock('.mesh', css)) };
  }, { regen: true, button: 'Shuffle' }),
  'css-pattern-generator': none([sel('kind', 'Pattern', [['dots', 'Dots'], ['grid', 'Grid'], ['stripes', 'Stripes'], ['checks', 'Checkerboard'], ['diagonal', 'Cross-hatch'], ['zigzag', 'Zigzag'], ['triangles', 'Triangles'], ['waves', 'Rings'], ['plus', 'Plus grid'], ['polka', 'Polka']], 'dots', true), col('fg', 'Pattern color', '#3554f5'), col('bg', 'Background', '#eef1ff'), rng('size', 'Size', 6, 120, 28, 'px'), rng('weight', 'Weight', 4, 60, 15), rng('angle', 'Angle', 0, 180, 45, '°', 1, (v) => v.kind === 'stripes')], (o) => {
    const css = cssPattern(o); return { custom: stage(h('div', { style: { width: '100%', height: 300, borderRadius: 14, ...reactStyle(css) } }), 'transparent'), ...cssOut(cssBlock('.pattern', css)) };
  }),
  'font-pairing': none([sel('pair', 'Curated pairing', [['', 'Custom (choose below)'], ...PAIRS.map(([a, b]) => [`${a}|${b}`, `${a} + ${b}`])], '', true), sel('head', 'Heading font', Object.keys(FONT_STACKS), 'Didot', true), sel('body', 'Body font', Object.keys(FONT_STACKS), 'Inter', true), rng('hs', 'Heading size', 24, 72, 44, 'px'), rng('bs', 'Body size', 12, 22, 16, 'px'), rng('hw', 'Heading weight', 300, 900, 700, '', 100), { k: 'title', type: 'text', label: 'Heading text', def: 'The art of good typography' }], (o) => {
    const [hd, bd] = o.pair ? o.pair.split('|') : [o.head, o.body];
    return { custom: h('div', { className: 'panel', style: { padding: 32, background: '#fffdf8', color: '#1b1b1b' } },
      h('div', { style: { fontFamily: FONT_STACKS[hd], fontSize: +o.hs, fontWeight: +o.hw, lineHeight: 1.1, letterSpacing: '-0.01em' } }, o.title), h('div', { style: { fontFamily: FONT_STACKS[bd], fontSize: +o.bs * 1.15, color: '#555', margin: '10px 0 16px' } }, 'A subtitle that sets up the story'),
      h('p', { style: { fontFamily: FONT_STACKS[bd], fontSize: +o.bs, lineHeight: 1.65, maxWidth: 640 } }, 'Good pairings contrast in structure but share proportions. Pair a high-contrast serif headline with a calm sans body, or a geometric sans with a humanist serif. Read a full paragraph before deciding: rhythm, x-height and spacing matter more than any single letter.'),
      h('div', { className: 'muted', style: { fontSize: 12, marginTop: 12 } }, `${hd} + ${bd}`)),
      ...cssOut(`h1, h2, h3 {\n  font-family: ${FONT_STACKS[hd]};\n  font-weight: ${o.hw};\n}\nbody {\n  font-family: ${FONT_STACKS[bd]};\n  font-size: ${o.bs}px;\n  line-height: 1.65;\n}`) };
  }),
  'font-inspector': {
    in: 'file', accept: '.ttf,.otf,.woff,.woff2,font/*', acceptFn: (f) => /\.(ttf|otf|woff2?)$/i.test(f.name), hint: 'TTF, OTF, WOFF or WOFF2 · read on this device',
    opts: [{ k: 'sample', type: 'text', label: 'Sample text', def: 'Sphinx of black quartz, judge my vow' }, rng('size', 'Size', 12, 120, 48, 'px')],
    fn: async (f, o) => {
      const buf = await f.arrayBuffer(); const fam = `kf-${Math.random().toString(36).slice(2, 8)}`; const face = new FontFace(fam, buf); await face.load(); document.fonts.add(face);
      const meta = sfntNames(buf) ?? {}; const st = { fontFamily: `"${fam}"` };
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ\nabcdefghijklmnopqrstuvwxyz\n0123456789 !?&@#$%*()[]{}.,:;“”‘’—–';
      return { custom: h('div', { className: 'stack' },
        h('div', { className: 'panel', style: { ...st, fontSize: +o.size, lineHeight: 1.2, wordBreak: 'break-word' } }, o.sample || 'Sample'),
        h('div', { className: 'panel', style: { ...st, fontSize: 22, whiteSpace: 'pre-wrap', lineHeight: 1.5 } }, chars),
        h('div', { className: 'panel', style: st }, [72, 48, 32, 24, 18, 14, 11].map((s) => h('div', { key: s, style: { fontSize: s, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, h('span', { className: 'muted', style: { fontFamily: 'var(--font-sans)', fontSize: 11, display: 'inline-block', width: 34 } }, s), o.sample)))),
        rows: [['File', `${f.name} · ${fmtBytes(f.size)}`], ['Family', meta['Typographic family'] ?? meta.Family ?? '—'], ['Style', meta.Style ?? '—'], ['Full name', meta['Full name']], ['PostScript name', meta['PostScript name']], ['Version', meta.Version], ['Weight class', meta.weight], ['Glyphs', meta.glyphs], ['Variable font', meta.tables ? (meta.variable ? 'Yes' : 'No') : null], ['Color glyphs', meta.tables ? (meta.color ? 'Yes' : 'No') : null], ['Designer', meta.Designer], ['Manufacturer', meta.Manufacturer], ['License', meta.License?.slice(0, 160)], ['Tables', meta.tables?.join(' ')]].filter((r) => r[1] != null), rowsTitle: /woff/i.test(f.name) ? 'Details (WOFF files are compressed, so name data is limited)' : 'Details',
        text: `@font-face {\n  font-family: "${meta.Family ?? 'MyFont'}";\n  src: url("${f.name}") format("${/woff2$/i.test(f.name) ? 'woff2' : /woff$/i.test(f.name) ? 'woff' : /otf$/i.test(f.name) ? 'opentype' : 'truetype'}");\n  font-weight: ${meta.weight ?? 400};\n  font-display: swap;\n}`, label: 'CSS' };
    },
  },
  'svg-tools': {
    sample: SVG_SAMPLE, inLabel: 'SVG markup', placeholder: 'Paste SVG code, or drop an .svg file on the page', layout: 'stack', inHeight: 180,
    opts: [sel('bg', 'Preview background', [['check', 'Checkerboard'], ['#ffffff', 'White'], ['#111111', 'Black']], 'check'), rng('zoom', 'Zoom', 25, 400, 100, '%')],
    fn: async (s, o) => {
      const clean = await safeSvg(s); const { root, counts, risky } = svgReport(s); const vb = root.getAttribute('viewBox');
      return { custom: stage(h('img', { src: svgUrl(clean), alt: 'SVG preview', style: { maxWidth: `${o.zoom}%`, width: root.getAttribute('width') ? undefined : 240, transform: o.zoom > 100 ? `scale(${o.zoom / 100})` : undefined } }), o.bg === 'check' ? undefined : o.bg),
        stats: [['Size', fmtBytes(new Blob([s]).size)], ['Elements', Object.values(counts).reduce((a, b) => a + b, 0)], ['viewBox', vb ?? '—'], ['Safety', risky.length ? '⚠ Review' : 'Clean']],
        note: risky.length ? `Removed for preview: ${risky.join(' · ')}` : 'Rendered safely as an image (scripts never run).', noteKind: risky.length ? '' : 'ok' };
    },
  },
  'svg-inspector': {
    sample: SVG_SAMPLE, inLabel: 'SVG markup', layout: 'stack', inHeight: 180,
    fn: (s) => {
      const { root, counts, risky, all } = svgReport(s); const vb = root.getAttribute('viewBox'); const w = root.getAttribute('width'), hh = root.getAttribute('height');
      const colors = new Set(); all.forEach((e) => ['fill', 'stroke', 'stop-color', 'color'].forEach((a) => { const v = e.getAttribute(a); if (v && !/^(none|currentColor|url|inherit|transparent)/i.test(v)) colors.add(v.toLowerCase()); }));
      const ids = all.filter((e) => e.id).map((e) => e.id); const dupIds = ids.filter((x, i) => ids.indexOf(x) !== i);
      const pathData = all.filter((e) => e.localName === 'path').reduce((a, e) => a + (e.getAttribute('d')?.length ?? 0), 0);
      return { stats: [['Size', fmtBytes(new Blob([s]).size)], ['Elements', all.length + 1], ['Paths', counts.path ?? 0], ['Colors', colors.size]],
        rows: [['width × height', w || hh ? `${w ?? 'auto'} × ${hh ?? 'auto'}` : 'not set (scales to container)'], ['viewBox', vb ?? 'missing ⚠ (scaling may break)'], ['Aspect ratio', vb ? (() => { const [, , a, b] = vb.split(/[\s,]+/).map(Number); return b ? (a / b).toFixed(4) : '—'; })() : '—'], ['xmlns', root.getAttribute('xmlns') ? 'present' : 'missing ⚠ (required as a file)'],
          ['Title / desc (accessibility)', counts.title || counts.desc ? 'Yes' : 'No'], ['role / aria-label', root.getAttribute('role') || root.getAttribute('aria-label') ? 'Yes' : 'No'], ['Path data', `${pathData.toLocaleString()} chars`], ['Duplicate IDs', dupIds.length ? dupIds.join(', ') : 'None'],
          ['Colors used', [...colors].slice(0, 20).join(', ') || '—'], ['Uses <text>', counts.text ? `Yes (${counts.text}) — fonts may differ` : 'No'], ['Embedded images', counts.image ? `${counts.image}` : 'None']], rowsTitle: 'Document',
        note: risky.length ? `⚠ Safety: ${risky.join(' · ')}. Do not inline this SVG from untrusted sources.` : '✓ No scripts, event handlers or external references.', noteKind: risky.length ? '' : 'ok',
        table: { title: 'Element counts', head: ['Element', 'Count'], rows: Object.entries(counts).sort((a, b) => b[1] - a[1]) } };
    },
  },
  'svg-optimizer': {
    sample: SVG_SAMPLE, inLabel: 'SVG markup',
    opts: [rng('precision', 'Decimal places', 0, 5, 2), { k: 'meta', type: 'check', label: 'Remove editor metadata, title & XML declaration', def: true }, { k: 'comments', type: 'check', label: 'Remove comments', def: true }, { k: 'empty', type: 'check', label: 'Remove empty groups', def: true }, { k: 'minify', type: 'check', label: 'Minify whitespace', def: true }],
    fn: (s, o) => { const out = optimizeSvg(s, o); const a = new Blob([s]).size, b = new Blob([out]).size;
      return { stats: [['Before', fmtBytes(a)], ['After', fmtBytes(b)], ['Saved', `${Math.max(0, ((1 - b / a) * 100)).toFixed(1)}%`]], text: out, label: 'Optimized SVG', downloadName: 'optimized.svg', mime: 'image/svg+xml' }; },
  },
};
