// ImageFx-engine definitions. apply(src, p, ctx) → canvas | Blob | [{ name, canvas|blob }].
import { canvasOf, toBlob } from '../../lib/util.js';
import {
  clone, px, mapPx, lum, blur, convolve, sobel, colorMatrix, adjust, vignette, grain, pixelate, palette, quantize, removeBackground, autoTrim,
  roundRect, wrapText, encodeIco, encodeGif, decodeGif, hex2rgb, clamp, ctx2d,
} from '../../lib/imgfx.js';

const FONT = '"Inter Variable", Inter, system-ui, sans-serif';
const FMT = [['image/png', 'PNG'], ['image/jpeg', 'JPG'], ['image/webp', 'WebP']];
const fmtOpt = (def = 'keep') => ({ k: 'fmt', type: 'select', label: 'Format', options: [['keep', 'Same as input'], ...FMT, ['image/avif', 'AVIF']], def, dropdown: true });
const qOpt = { k: 'q', type: 'range', label: 'Quality', min: 10, max: 100, def: 85, suffix: '%', show: (v) => v.fmt !== 'image/png' };
const sl = (k, label, min, max, def, suffix = '', step = 1, show) => ({ k, type: 'range', label, min, max, def, suffix, step, show });
const flat = (c, bg = '#ffffff') => { const o = canvasOf(c.width, c.height), x = o.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0); return o; };
const blank = (w, h, bg) => { const c = canvasOf(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); if (bg && bg !== 'transparent') { const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height); } return c; };
const fx = (apply, params = [], extra = {}) => ({ params, apply, ...extra });
const conv = (to, extra = {}) => ({
  params: to === 'image/png' ? [] : [{ k: 'q', type: 'range', label: 'Quality', min: 10, max: 100, def: 90, suffix: '%' }, { k: 'bg', type: 'color', label: 'Background for transparent areas', def: '#ffffff', show: () => to === 'image/jpeg' }],
  apply: (s, p) => (to === 'image/jpeg' ? flat(s, p.bg) : s), out: to, quality: (p) => (p.q ?? 90) / 100, ...extra,
});
async function loadAll(files) { const { loadImg } = await import('../../lib/util.js'); const out = []; for (const f of files) { const im = await loadImg(f); const c = canvasOf(im.naturalWidth || im.width, im.naturalHeight || im.height); c.getContext('2d').drawImage(im, 0, 0); out.push(c); } return out; }
const previewCap = (cs, ctx) => (ctx.preview ? cs.map((c) => { const k = Math.min(1, 900 / Math.max(c.width, c.height)); return k < 1 ? clone(c, Math.round(c.width * k), Math.round(c.height * k)) : c; }) : cs);

/* ---------- geometry ---------- */
/** Browsers silently return an empty picture above these limits. */
function checkSize(w, h) { if (w > 16384 || h > 16384 || w * h > 268e6) throw new Error(`${Math.round(w).toLocaleString()} × ${Math.round(h).toLocaleString()} px is larger than browsers can create. Keep each side under 16,384 px.`); }
function resize(src, p) {
  let w = +p.w || 0, h = +p.h || 0; const ar = src.width / src.height;
  if (p.mode === 'pct') { w = Math.round((src.width * p.pct) / 100); h = Math.round((src.height * p.pct) / 100); }
  else if (p.mode === 'long') { const k = (+p.long || 1600) / Math.max(src.width, src.height); if (k >= 1 && !p.up) return src; w = Math.round(src.width * k); h = Math.round(src.height * k); }
  else { if (!w && !h) return src; if (!w) w = Math.round(h * ar); if (!h) h = Math.round(w / ar); }
  w = Math.max(1, Math.abs(w)); h = Math.max(1, Math.abs(h)); checkSize(w, h);
  if (p.mode === 'fit' || p.mode === 'fill') {
    const k = p.mode === 'fit' ? Math.min(w / src.width, h / src.height) : Math.max(w / src.width, h / src.height);
    const c = blank(w, h, p.mode === 'fit' && p.pad ? p.bg : null), x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    if (p.mode === 'fit' && !p.pad) return stepDown(src, Math.round(src.width * k), Math.round(src.height * k));
    x.drawImage(src, (w - src.width * k) / 2, (h - src.height * k) / 2, src.width * k, src.height * k); return c;
  }
  return stepDown(src, w, h);
}
function stepDown(src, w, h) { w = Math.max(1, w); h = Math.max(1, h); let c = src; while (c.width > 1 && c.height > 1 && c.width / 2 >= w && c.height / 2 >= h) c = clone(c, Math.round(c.width / 2), Math.round(c.height / 2)); const o = canvasOf(w, h), x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, w, h); return o; }
const resizeParams = [
  { k: 'mode', type: 'select', label: 'Resize by', options: [['long', 'Longest side'], ['exact', 'Width × height'], ['fit', 'Fit inside'], ['fill', 'Fill & crop'], ['pct', 'Percent']], dropdown: true },
  { k: 'long', type: 'number', label: 'Longest side (px)', def: 1600, min: 1, max: 16384, show: (v) => v.mode === 'long' }, { k: 'up', type: 'check', label: 'Allow enlarging', show: (v) => v.mode === 'long' },
  { k: 'w', type: 'number', label: 'Width (px, blank = auto)', def: 1200, min: 1, max: 16384, show: (v) => ['exact', 'fit', 'fill'].includes(v.mode) }, { k: 'h', type: 'number', label: 'Height (px, blank = auto)', def: '', min: 1, max: 16384, show: (v) => ['exact', 'fit', 'fill'].includes(v.mode) },
  { k: 'pad', type: 'check', label: 'Pad to exact size', show: (v) => v.mode === 'fit' }, { k: 'bg', type: 'color', label: 'Padding color', def: '#ffffff', show: (v) => v.mode === 'fit' && v.pad },
  sl('pct', 'Scale', 5, 400, 50, '%', 1, (v) => v.mode === 'pct'),
];
function rotate(src, deg, bg) {
  const r = (deg * Math.PI) / 180, cos = Math.abs(Math.cos(r)), sin = Math.abs(Math.sin(r));
  const w = Math.round(src.width * cos + src.height * sin), h = Math.round(src.width * sin + src.height * cos);
  const c = blank(w, h, bg), x = c.getContext('2d'); x.translate(w / 2, h / 2); x.rotate(r); x.drawImage(src, -src.width / 2, -src.height / 2); return c;
}
const flip = (src, hz, vt) => { const c = canvasOf(src.width, src.height), x = c.getContext('2d'); x.translate(hz ? src.width : 0, vt ? src.height : 0); x.scale(hz ? -1 : 1, vt ? -1 : 1); x.drawImage(src, 0, 0); return c; };
const cropTo = (src, X, Y, W, H) => { X = Math.round(X); Y = Math.round(Y); W = Math.max(1, Math.round(W)); H = Math.max(1, Math.round(H)); const c = canvasOf(W, H); c.getContext('2d').drawImage(src, -X, -Y); return c; };
const ASPECTS = [['free', 'Free'], ['1', '1:1'], ['1.3333', '4:3'], ['1.5', '3:2'], ['1.7778', '16:9'], ['0.8', '4:5'], ['0.5625', '9:16'], ['2', '2:1']];
function centerCrop(src, aspect) { const a = src.width / src.height; if (a > aspect) { const w = src.height * aspect; return cropTo(src, (src.width - w) / 2, 0, w, src.height); } const h = src.width / aspect; return cropTo(src, 0, (src.height - h) / 2, src.width, h); }

/* ---------- combine ---------- */
function stitch(cs, { dir = 'v', gap = 0, bg = '#ffffff', align = 'center', match = true }) {
  const v = dir === 'v';
  if (match) { const t = v ? Math.min(...cs.map((c) => c.width)) : Math.min(...cs.map((c) => c.height)); cs = cs.map((c) => (v ? clone(c, t, Math.round(c.height * t / c.width)) : clone(c, Math.round(c.width * t / c.height), t))); }
  const W = v ? Math.max(...cs.map((c) => c.width)) : cs.reduce((a, c) => a + c.width, 0) + gap * (cs.length - 1);
  const H = v ? cs.reduce((a, c) => a + c.height, 0) + gap * (cs.length - 1) : Math.max(...cs.map((c) => c.height));
  const o = blank(W, H, bg), x = o.getContext('2d'); let off = 0;
  for (const c of cs) { const cross = v ? W - c.width : H - c.height; const k = align === 'start' ? 0 : align === 'end' ? cross : cross / 2; if (v) x.drawImage(c, k, off); else x.drawImage(c, off, k); off += (v ? c.height : c.width) + gap; }
  return o;
}
function grid(cs, { cols = 3, gap = 8, bg = '#ffffff', cell = 400, labels = [], fit = 'contain', labelSize = 14 }) {
  cols = Math.max(1, Math.min(cols, cs.length)); const rows = Math.ceil(cs.length / cols); const lh = labels.length ? labelSize * 2 : 0;
  const o = blank(cols * cell + gap * (cols + 1), rows * (cell + lh) + gap * (rows + 1), bg), x = o.getContext('2d');
  cs.forEach((c, i) => {
    const cx = gap + (i % cols) * (cell + gap), cy = gap + Math.floor(i / cols) * (cell + lh + gap);
    const k = fit === 'cover' ? Math.max(cell / c.width, cell / c.height) : Math.min(cell / c.width, cell / c.height);
    x.save(); x.beginPath(); x.rect(cx, cy, cell, cell); x.clip(); x.drawImage(c, cx + (cell - c.width * k) / 2, cy + (cell - c.height * k) / 2, c.width * k, c.height * k); x.restore();
    if (labels[i]) { x.fillStyle = lum(...hex2rgb(bg)) > 128 ? '#333' : '#eee'; x.font = `500 ${labelSize}px ${FONT}`; x.textAlign = 'center'; x.fillText(labels[i].length > 40 ? labels[i].slice(0, 38) + '…' : labels[i], cx + cell / 2, cy + cell + labelSize * 1.4); }
  });
  return o;
}

/* ---------- frames & mockups ---------- */
function shadowed(inner, { pad = 64, bg = '#e9ecf5', bg2 = '', radius = 12, shadow = true }) {
  const W = inner.width + pad * 2, H = inner.height + pad * 2; const o = canvasOf(W, H), x = o.getContext('2d');
  if (bg !== 'transparent') { if (bg2) { const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, bg); g.addColorStop(1, bg2); x.fillStyle = g; } else x.fillStyle = bg; x.fillRect(0, 0, W, H); }
  if (shadow) { x.save(); x.shadowColor = 'rgba(0,0,0,.28)'; x.shadowBlur = pad * 0.6; x.shadowOffsetY = pad * 0.18; roundRect(x, pad, pad, inner.width, inner.height, radius); x.fillStyle = '#000'; x.fill(); x.restore(); }
  x.save(); roundRect(x, pad, pad, inner.width, inner.height, radius); x.clip(); x.drawImage(inner, pad, pad); x.restore(); return o;
}
function windowFrame(src, kind, p) {
  const k = Math.max(1, src.width / 1200), bar = Math.round((kind === 'win' ? 32 : kind === 'browser' ? 76 : 38) * k);
  const dark = p.theme === 'dark'; const inner = canvasOf(src.width, src.height + bar), x = inner.getContext('2d');
  x.fillStyle = dark ? (kind === 'win' ? '#202020' : '#2b2b2f') : (kind === 'win' ? '#f3f3f3' : '#ececef'); x.fillRect(0, 0, inner.width, bar);
  x.drawImage(src, 0, bar);
  x.fillStyle = dark ? '#ddd' : '#333'; x.font = `500 ${13 * k}px ${FONT}`;
  if (kind === 'win') {
    x.textAlign = 'left'; x.fillText(p.title || '', 14 * k, bar / 2 + 4.5 * k);
    const bw = 46 * k; ['—', '☐', '✕'].forEach((g, i) => { const X = inner.width - bw * (3 - i); if (i === 2 && p.redClose) { x.fillStyle = '#c42b1c'; x.fillRect(X, 0, bw, bar); } x.fillStyle = i === 2 && p.redClose ? '#fff' : dark ? '#ddd' : '#333'; x.textAlign = 'center'; x.font = `${12 * k}px ${FONT}`; x.fillText(g, X + bw / 2, bar / 2 + 4 * k); });
  } else {
    const cy = kind === 'browser' ? 20 * k : bar / 2; ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { x.beginPath(); x.arc((20 + i * 20) * k, cy, 6 * k, 0, 7); x.fillStyle = c; x.fill(); });
    if (kind === 'browser') {
      x.fillStyle = dark ? '#3b3b40' : '#fff'; roundRect(x, 90 * k, 6 * k, Math.min(240 * k, inner.width * 0.3), 28 * k, 8 * k); x.fill();
      x.fillStyle = dark ? '#ddd' : '#333'; x.textAlign = 'left'; x.fillText((p.title || 'New Tab').slice(0, 28), 104 * k, 24.5 * k);
      x.fillStyle = dark ? '#1e1e22' : '#fff'; x.fillRect(0, 40 * k, inner.width, bar - 40 * k);
      x.fillStyle = dark ? '#3b3b40' : '#f1f2f5'; roundRect(x, 90 * k, 45 * k, inner.width - 180 * k, 26 * k, 13 * k); x.fill();
      x.fillStyle = dark ? '#aaa' : '#666'; x.font = `${12.5 * k}px ${FONT}`; x.fillText('🔒 ' + (p.url || 'example.com'), 106 * k, 62.5 * k);
      x.font = `${16 * k}px ${FONT}`; x.fillText('‹  ›  ↻', 16 * k, 63 * k);
    } else { x.textAlign = 'center'; x.fillText(p.title || '', inner.width / 2, bar / 2 + 4.5 * k); }
  }
  return shadowed(inner, { pad: Math.round((+p.pad || 0) * k), bg: p.bgOn ? p.bg : 'transparent', bg2: p.bgOn && p.grad ? p.bg2 : '', radius: kind === 'win' ? 8 * k : 11 * k, shadow: p.shadow });
}
const frameParams = (extra = []) => [{ k: 'theme', type: 'select', label: 'Theme', options: [['light', 'Light'], ['dark', 'Dark']] }, ...extra,
  { k: 'shadow', type: 'check', label: 'Drop shadow', def: true }, { k: 'bgOn', type: 'check', label: 'Background', def: true }, sl('pad', 'Padding', 0, 200, 64, 'px'),
  { k: 'bg', type: 'color', label: 'Background', def: '#c7d2fe', show: (v) => v.bgOn }, { k: 'grad', type: 'check', label: 'Gradient', def: true, show: (v) => v.bgOn }, { k: 'bg2', type: 'color', label: 'Gradient end', def: '#fbcfe8', show: (v) => v.bgOn && v.grad }];
function device(src, kind, p) {
  const dark = p.color === 'dark', body = dark ? '#1d1d1f' : p.color === 'silver' ? '#d9dadf' : '#f5e9d8';
  if (kind === 'phone') {
    const sw = 1170 * 0.5, sh = 2532 * 0.5, bz = 26, W = sw + bz * 2, H = sh + bz * 2; const inner = canvasOf(W, H), x = inner.getContext('2d');
    roundRect(x, 0, 0, W, H, 92); x.fillStyle = body; x.fill(); roundRect(x, 6, 6, W - 12, H - 12, 86); x.fillStyle = '#0a0a0a'; x.fill();
    x.save(); roundRect(x, bz, bz, sw, sh, 68); x.clip(); const k = Math.max(sw / src.width, sh / src.height); x.drawImage(src, bz + (sw - src.width * k) / 2, bz + (sh - src.height * k) / (p.top ? 1e9 : 2), src.width * k, src.height * k); x.restore();
    roundRect(x, W / 2 - 62, bz + 18, 124, 36, 18); x.fillStyle = '#000'; x.fill();
    x.fillStyle = body; [[-4, 230, 70], [-4, 320, 70], [W - 2, 280, 110]].forEach(([X, Y, h]) => x.fillRect(X, Y, 6, h));
    return shadowed(inner, { pad: +p.pad, bg: p.bgOn ? p.bg : 'transparent', bg2: p.bgOn && p.grad ? p.bg2 : '', radius: 92, shadow: p.shadow });
  }
  const sw = 1440 * 0.75, sh = 900 * 0.75, bz = 22, top = 30; const W = sw + bz * 2 + 140, H = sh + bz + top + 46;
  const inner = canvas_laptop(src, { sw, sh, bz, top, W, H, body, dark, fit: p.fit });
  return shadowed(inner, { pad: +p.pad, bg: p.bgOn ? p.bg : 'transparent', bg2: p.bgOn && p.grad ? p.bg2 : '', radius: 0, shadow: false });
}
function canvas_laptop(src, { sw, sh, bz, top, W, H, body, dark, fit }) {
  const c = canvasOf(W, H), x = c.getContext('2d'), L = 70;
  roundRect(x, L, 0, sw + bz * 2, sh + bz + top, 26); x.fillStyle = dark ? '#2a2a2d' : '#c9cacf'; x.fill();
  roundRect(x, L + 4, 4, sw + bz * 2 - 8, sh + bz + top - 8, 22); x.fillStyle = '#0b0b0c'; x.fill();
  x.save(); x.beginPath(); x.rect(L + bz, top, sw, sh); x.clip(); const k = fit === 'contain' ? Math.min(sw / src.width, sh / src.height) : Math.max(sw / src.width, sh / src.height);
  x.fillStyle = '#000'; x.fillRect(L + bz, top, sw, sh); x.drawImage(src, L + bz + (sw - src.width * k) / 2, top + (sh - src.height * k) / 2, src.width * k, src.height * k); x.restore();
  x.beginPath(); x.arc(W / 2, top / 2, 4, 0, 7); x.fillStyle = '#333'; x.fill();
  const by = sh + bz + top; x.beginPath(); x.moveTo(0, by + 10); x.lineTo(W, by + 10); x.lineTo(W - 30, H - 4); x.quadraticCurveTo(W / 2, H + 4, 30, H - 4); x.closePath();
  const g = x.createLinearGradient(0, by, 0, H); g.addColorStop(0, dark ? '#4a4a4f' : '#e3e4e8'); g.addColorStop(1, dark ? '#202023' : '#9fa1a8'); x.fillStyle = g; x.fill();
  x.fillStyle = dark ? '#2a2a2d' : '#b9bbc1'; roundRect(x, W / 2 - 90, by + 10, 180, 12, 6); x.fill(); x.fillStyle = body; return c;
}
const deviceParams = (kind) => [{ k: 'color', type: 'select', label: 'Color', options: [['dark', 'Black'], ['silver', 'Silver'], ...(kind === 'phone' ? [['gold', 'Gold']] : [])] },
  ...(kind === 'phone' ? [{ k: 'top', type: 'check', label: 'Align screenshot to top' }] : [{ k: 'fit', type: 'select', label: 'Screenshot', options: [['cover', 'Fill screen'], ['contain', 'Fit whole']] }]),
  { k: 'shadow', type: 'check', label: 'Drop shadow', def: true }, { k: 'bgOn', type: 'check', label: 'Background', def: true }, sl('pad', 'Padding', 0, 240, 90, 'px'),
  { k: 'bg', type: 'color', label: 'Background', def: '#dbeafe', show: (v) => v.bgOn }, { k: 'grad', type: 'check', label: 'Gradient', def: true, show: (v) => v.bgOn }, { k: 'bg2', type: 'color', label: 'Gradient end', def: '#ede9fe', show: (v) => v.bgOn && v.grad }];

/* ---------- text ---------- */
function drawText(src, p, ctx) {
  const c = clone(src), x = c.getContext('2d'), k = Math.min(c.width, c.height) / 1000;
  const size = Math.max(6, p.size * k * 2); x.font = `${p.weight ?? 700} ${size}px ${p.font === 'impact' ? 'Impact, "Anton", "Arial Black", sans-serif' : p.font === 'serif' ? 'Georgia, serif' : p.font === 'mono' ? 'ui-monospace, Menlo, monospace' : FONT}`;
  x.fillStyle = p.color; x.textBaseline = 'middle';
  if (p.shadow) { x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = size * 0.25; x.shadowOffsetY = size * 0.05; }
  x.lineJoin = 'round'; x.strokeStyle = p.stroke; x.lineWidth = p.strokeOn ? Math.max(1, size * (p.strokeW ?? 8) / 100) : 0;
  if (p.bgOn) { const lines = String(p.text).split('\n'); const tw = Math.max(...lines.map((l) => x.measureText(l).width)); const th = lines.length * size * 1.2; const X = (p.x / 100) * c.width, Y = (p.y / 100) * c.height; x.save(); x.shadowColor = 'transparent'; x.fillStyle = p.bg; const ax = p.align === 'left' ? X : p.align === 'right' ? X - tw : X - tw / 2; roundRect(x, ax - size * 0.4, Y - th / 2 - size * 0.25, tw + size * 0.8, th + size * 0.3, size * 0.25); x.fill(); x.restore(); }
  const lines = String(p.text).split('\n'); const lh = size * 1.2; const y0 = (p.y / 100) * c.height - ((lines.length - 1) * lh) / 2;
  lines.forEach((l, i) => { x.textAlign = p.align ?? 'center'; if (x.lineWidth) x.strokeText(l, (p.x / 100) * c.width, y0 + i * lh); x.fillText(l, (p.x / 100) * c.width, y0 + i * lh); });
  void ctx; return c;
}
function meme(src, p) {
  const c = clone(src), x = c.getContext('2d'); const size = Math.max(12, (c.width * p.size) / 100);
  x.font = `900 ${size}px Impact, "Anton", "Arial Black", sans-serif`; x.fillStyle = p.color; x.strokeStyle = '#000'; x.lineWidth = size / 8; x.lineJoin = 'round'; x.textAlign = 'center';
  const draw = (t, top) => { if (!t) return; t = p.caps ? t.toUpperCase() : t; x.textBaseline = top ? 'top' : 'bottom'; const lines = []; let cur = ''; for (const w of t.split(' ')) { const tt = cur ? cur + ' ' + w : w; if (x.measureText(tt).width > c.width * 0.94 && cur) { lines.push(cur); cur = w; } else cur = tt; } lines.push(cur);
    const lh = size * 1.05; lines.forEach((l, i) => { const y = top ? c.height * 0.03 + i * lh : c.height * 0.97 - (lines.length - 1 - i) * lh; x.strokeText(l, c.width / 2, y); x.fillText(l, c.width / 2, y); }); };
  draw(p.top, true); draw(p.bottom, false); return c;
}
function caption(src, p) {
  const k = src.width / 1000, size = p.size * k * 1.6, padY = size * 0.8; const m = canvasOf(10, 10).getContext('2d'); m.font = `${p.weight} ${size}px ${FONT}`;
  const lineH = size * 1.3; const th = wrapText(m, p.text, 0, 0, src.width - size * 2, lineH, { measureOnly: true }) + padY * 2;
  const c = canvasOf(src.width, src.height + th), x = c.getContext('2d'); x.fillStyle = p.bg; x.fillRect(0, 0, c.width, c.height);
  const imgY = p.pos === 'top' ? th : 0; x.drawImage(src, 0, imgY);
  x.font = `${p.weight} ${size}px ${FONT}`; x.fillStyle = p.color; x.textBaseline = 'top'; x.lineWidth = 0;
  const ty = (p.pos === 'top' ? 0 : src.height) + padY; const ax = p.align === 'left' ? size : p.align === 'right' ? c.width - size : c.width / 2;
  wrapText(x, p.text, ax, ty, src.width - size * 2, lineH, { align: p.align }); return c;
}
const textParams = [{ k: 'text', type: 'textarea', label: 'Text', def: 'Your text here', rows: 2, wide: true }, sl('size', 'Size', 4, 200, 48), { k: 'color', type: 'color', label: 'Color', def: '#ffffff' },
  { k: 'font', type: 'select', label: 'Font', options: [['sans', 'Sans'], ['serif', 'Serif'], ['mono', 'Mono'], ['impact', 'Impact']], dropdown: true }, { k: 'weight', type: 'select', label: 'Weight', options: [['400', 'Regular'], ['700', 'Bold'], ['900', 'Black']], def: '700' },
  { k: 'align', type: 'select', label: 'Align', options: [['left', 'Left'], ['center', 'Center'], ['right', 'Right']], def: 'center' }, sl('x', 'Horizontal position', 0, 100, 50, '%'), sl('y', 'Vertical position', 0, 100, 85, '%'),
  { k: 'strokeOn', type: 'check', label: 'Outline' }, { k: 'stroke', type: 'color', label: 'Outline color', def: '#000000', show: (v) => v.strokeOn }, sl('strokeW', 'Outline width', 1, 30, 10, '%', 1, (v) => v.strokeOn),
  { k: 'shadow', type: 'check', label: 'Shadow', def: true }, { k: 'bgOn', type: 'check', label: 'Background box' }, { k: 'bg', type: 'color', label: 'Box color', def: '#000000', show: (v) => v.bgOn }];

/* ---------- icons ---------- */
async function iconSet(src, sizes, extra = []) { const out = []; for (const [name, s, opts] of sizes) { const c = canvasOf(s, s), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; if (opts?.bg) { x.fillStyle = opts.bg; x.fillRect(0, 0, s, s); } const pad = (opts?.pad ?? 0) * s; const k = Math.min((s - pad * 2) / src.width, (s - pad * 2) / src.height); x.drawImage(stepDownSq(src, k), (s - src.width * k) / 2, (s - src.height * k) / 2, src.width * k, src.height * k); out.push({ name, canvas: c }); } return [...out, ...extra]; }
const stepDownSq = (src, k) => (k < 0.5 ? stepDown(src, Math.max(1, Math.round(src.width * k * 2)), Math.max(1, Math.round(src.height * k * 2))) : src);
const MANIFEST = (name, color) => JSON.stringify({ name, short_name: name, icons: [{ src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' }, { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' }], theme_color: color, background_color: color, display: 'standalone' }, null, 2);
const FAV_HTML = `<link rel="icon" href="/favicon.ico" sizes="48x48">\n<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">\n<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">\n<link rel="apple-touch-icon" href="/apple-touch-icon.png">\n<link rel="manifest" href="/site.webmanifest">\n`;
async function faviconPack(src, p) {
  const ico = await encodeIco(src, [16, 32, 48]);
  return iconSet(src, [['favicon-16x16.png', 16], ['favicon-32x32.png', 32], ['apple-touch-icon.png', 180, { bg: p.appleBg, pad: 0.08 }], ['android-chrome-192x192.png', 192], ['android-chrome-512x512.png', 512]],
    [{ name: 'favicon.ico', blob: ico }, { name: 'site.webmanifest', blob: new Blob([MANIFEST(p.name || 'App', p.appleBg)]) }, { name: 'head-snippet.html', blob: new Blob([FAV_HTML]) }]);
}
function textIcon(p, s = 512) {
  const c = canvasOf(s, s), x = c.getContext('2d'); x.fillStyle = p.bg;
  if (p.shape === 'circle') { x.beginPath(); x.arc(s / 2, s / 2, s / 2, 0, 7); x.fill(); } else if (p.shape === 'rounded') { roundRect(x, 0, 0, s, s, s * 0.22); x.fill(); } else x.fillRect(0, 0, s, s);
  const t = [...p.text].slice(0, 3).join(''); x.fillStyle = p.fg; x.textAlign = 'center'; x.textBaseline = 'middle';
  let size = s * (t.length > 2 ? 0.42 : t.length === 2 ? 0.52 : 0.66); x.font = `${p.weight} ${size}px ${p.font === 'serif' ? 'Georgia, serif' : p.font === 'mono' ? 'ui-monospace, Menlo, monospace' : FONT}`;
  while (x.measureText(t).width > s * 0.8 && size > 10) { size -= 4; x.font = x.font.replace(/\d+(\.\d+)?px/, `${size}px`); }
  x.fillText(t, s / 2, s / 2 + size * 0.04); return c;
}

/* ---------- color blindness ---------- */
const CB = {
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998], deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039], achromatopsia: [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722],
};
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, unlin = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const simulateCB = (src, type, sev = 1) => { const m = CB[type]; return mapPx(src, (r, g, b) => { const R = lin(r), G = lin(g), B = lin(b); const o = [m[0] * R + m[1] * G + m[2] * B, m[3] * R + m[4] * G + m[5] * B, m[6] * R + m[7] * G + m[8] * B]; return [unlin(R + (o[0] - R) * sev), unlin(G + (o[1] - G) * sev), unlin(B + (o[2] - B) * sev)]; }); };

/* ---------- presets ---------- */
const EFFECTS = {
  vintage: (s) => vignette(adjust(s, { sepia: 45, contrast: 90, saturation: 80, brightness: 105, warmth: 12 }), 0.45),
  warm: (s) => adjust(s, { warmth: 22, saturation: 110 }), cool: (s) => adjust(s, { warmth: -22, saturation: 95 }),
  dramatic: (s) => vignette(adjust(s, { contrast: 140, saturation: 85, brightness: 95 }), 0.5), fade: (s) => mapPx(adjust(s, { contrast: 80, saturation: 75 }), (r, g, b) => [r * 0.85 + 30, g * 0.85 + 28, b * 0.85 + 34]),
  noir: (s) => vignette(adjust(s, { grayscale: 100, contrast: 150 }), 0.55), vivid: (s) => adjust(s, { saturation: 160, contrast: 115 }),
  polaroid: (s) => colorMatrix(s, [1.438, -0.062, -0.062, 0, 0, -0.122, 1.378, -0.122, 0, 0, -0.016, -0.016, 1.483, 0, 0, 0, 0, 0, 1, 0].map((v, i) => ([4, 9, 14].includes(i) ? -7.65 : v))),
  lomo: (s) => vignette(adjust(s, { contrast: 135, saturation: 135 }), 0.65, 0.45), kodachrome: (s) => colorMatrix(s, [1.1285, -0.3967, -0.0399, 0, 63.72, -0.1640, 1.0835, -0.0550, 0, 24.73, -0.1679, -0.5603, 1.6015, 0, 35.62, 0, 0, 0, 1, 0]),
  technicolor: (s) => colorMatrix(s, [1.9125, -0.8545, -0.0916, 0, 11.79, -0.3088, 1.7659, -0.106, 0, -70.35, -0.2311, -0.75, 1.8475, 0, 30.95, 0, 0, 0, 1, 0]),
  cross: (s) => mapPx(s, (r, g, b) => [255 * (1 / (1 + Math.exp(-(r / 255 - 0.5) * 7))), 255 * (1 / (1 + Math.exp(-(g / 255 - 0.5) * 5))), b * 0.8 + 30]),
};

export const defs = {
  /* ---------- core ---------- */
  'remove-metadata': fx((s) => s, [fmtOpt(), qOpt], { out: (p) => p.fmt, quality: (p) => p.q / 100, suffix: '-clean', hint: 'Re-encodes the pixels only: EXIF, GPS, camera and editing data are dropped.' }),
  'exif-remover': fx((s) => s, [fmtOpt(), qOpt], { out: (p) => p.fmt, quality: (p) => p.q / 100, suffix: '-no-exif', hint: 'Strips EXIF, GPS location, camera and XMP data by re-encoding the pixels.' }),
  'image-optimizer': fx((s, p) => resize(s, { mode: 'long', long: p.max, up: false }), [{ k: 'fmt', type: 'select', label: 'Output', options: [['image/webp', 'WebP (smallest)'], ['image/jpeg', 'JPG'], ['image/avif', 'AVIF'], ['image/png', 'PNG']], def: 'image/webp' }, qOpt, { k: 'max', type: 'number', label: 'Max width/height (px)', def: 2000, min: 1, max: 16384 }], { out: (p) => p.fmt, quality: (p) => p.q / 100, suffix: '-optimized' }),
  'batch-images': fx((s, p) => {
    let c = p.mode === 'none' ? s : resize(s, p);
    if (p.gray) c = mapPx(c, (r, g, b) => { const y = 0.2126 * r + 0.7152 * g + 0.0722 * b; return [y, y, y]; });
    if (p.fmt === 'image/jpeg') c = flat(c, p.jbg ?? '#ffffff');
    return c;
  }, [{ ...resizeParams[0], options: [['none', 'Keep size'], ...resizeParams[0].options] }, ...resizeParams.slice(1), fmtOpt('image/webp'), qOpt,
    { k: 'gray', type: 'check', label: 'Convert to grayscale' }, { k: 'jbg', type: 'color', label: 'Background for transparency (JPG)', def: '#ffffff', show: (v) => v.fmt === 'image/jpeg' }],
  { out: (p) => p.fmt, quality: (p) => p.q / 100, suffix: '', zipName: 'processed-images' }),
  'batch-resize': fx((s, p) => resize(s, p), resizeParams, { suffix: '-resized', zipName: 'resized' }),
  'batch-convert': fx((s, p) => (p.fmt === 'image/jpeg' ? flat(s, '#ffffff') : s), [{ k: 'fmt', type: 'select', label: 'Convert to', options: [...FMT, ['image/avif', 'AVIF']] }, qOpt], { out: (p) => p.fmt, quality: (p) => p.q / 100, zipName: 'converted' }),
  'batch-compress': fx((s, p) => (p.fmt === 'image/jpeg' ? flat(s) : s), [{ k: 'fmt', type: 'select', label: 'Format', options: [['image/jpeg', 'JPG'], ['image/webp', 'WebP'], ['image/avif', 'AVIF']] }, { ...qOpt, def: 72 }], { out: (p) => p.fmt, quality: (p) => p.q / 100, suffix: '-compressed', zipName: 'compressed' }),
  'image-crop': fx((s, p) => { const r = p.regions[0]; return r ? cropTo(s, r.x * s.width, r.y * s.height, r.w * s.width, r.h * s.height) : p.aspect !== 'free' ? centerCrop(s, +p.aspect) : s; },
    [{ k: 'aspect', type: 'select', label: 'Aspect ratio', options: ASPECTS, dropdown: true }], { single: true, regions: 'one', previewSource: true, aspect: (p) => (p.aspect === 'free' ? null : +p.aspect), suffix: '-cropped', regionHint: 'Drag to select the area to keep. With no selection, a centered crop at the chosen ratio is used.' }),
  'batch-crop': fx((s, p) => { if (p.mode === 'aspect') return centerCrop(s, +p.aspect); const [t, r, b, l] = [p.t, p.r, p.b, p.l].map((v) => (+v || 0) / 100); return cropTo(s, l * s.width, t * s.height, s.width * (1 - l - r), s.height * (1 - t - b)); },
    [{ k: 'mode', type: 'select', label: 'Crop by', options: [['aspect', 'Aspect ratio (centered)'], ['margins', 'Trim margins']] }, { k: 'aspect', type: 'select', label: 'Ratio', options: ASPECTS.slice(1), dropdown: true, show: (v) => v.mode === 'aspect' },
      ...['t', 'r', 'b', 'l'].map((k, i) => sl(k, ['Top', 'Right', 'Bottom', 'Left'][i] + ' trim', 0, 45, 5, '%', 1, (v) => v.mode === 'margins'))], { suffix: '-cropped', zipName: 'cropped' }),
  'image-redact': fx((s, p, ctx) => { const c = clone(s), x = c.getContext('2d'); let out = c;
    for (const r of p.regions) { const R = [r.x * s.width, r.y * s.height, r.w * s.width, r.h * s.height];
      if (p.style === 'box') { x.fillStyle = p.color; x.fillRect(...R); } else if (p.style === 'pixel') out = pixelate(out, Math.max(4, (p.block * s.width) / 500), r); else { const b = blur(cropTo(out, ...R), Math.max(2, (p.block * s.width) / 1500)); out.getContext('2d').drawImage(b, R[0], R[1]); } }
    return out; }, [{ k: 'style', type: 'select', label: 'Style', options: [['box', 'Solid box'], ['pixel', 'Pixelate'], ['blur', 'Blur']] }, { k: 'color', type: 'color', label: 'Box color', def: '#000000', show: (v) => v.style === 'box' }, sl('block', 'Strength', 4, 60, 18, '', 1, (v) => v.style !== 'box')],
  { single: true, regions: 'many', suffix: '-redacted', regionHint: 'Drag over each area to hide. Solid boxes are irreversible; strong pixelation is safer than light blur for text.' }),
  'image-pixelate': fx((s, p, ctx) => { const b = Math.max(2, (p.block * s.width) / 1000 * 2 * (ctx.preview ? 1 : 1)); return p.regions.length ? p.regions.reduce((c, r) => pixelate(c, b, r), s) : pixelate(s, b); },
    [sl('block', 'Block size', 2, 80, 12)], { single: true, regions: 'many', suffix: '-pixelated', regionHint: 'Drag to pixelate specific areas, or leave empty to pixelate the whole image.' }),
  'image-split': fx((s, p) => { const out = []; const w = s.width / p.cols, h = s.height / p.rows; for (let r = 0; r < p.rows; r++) for (let c = 0; c < p.cols; c++) out.push({ name: `tile-r${r + 1}-c${c + 1}.png`, canvas: cropTo(s, c * w, r * h, w, h) }); return out; },
    [sl('rows', 'Rows', 1, 10, 3), sl('cols', 'Columns', 1, 10, 3)], { single: true, preview: (s, p) => { const c = clone(s), x = c.getContext('2d'); x.strokeStyle = '#fff'; x.lineWidth = Math.max(2, s.width / 300); x.setLineDash([10, 6]); for (let i = 1; i < p.cols; i++) { x.beginPath(); x.moveTo((s.width * i) / p.cols, 0); x.lineTo((s.width * i) / p.cols, s.height); x.stroke(); } for (let i = 1; i < p.rows; i++) { x.beginPath(); x.moveTo(0, (s.height * i) / p.rows); x.lineTo(s.width, (s.height * i) / p.rows); x.stroke(); } return c; }, button: 'Download tiles (ZIP)' }),
  'image-combine': fx(async (_, p, ctx) => { const cs = previewCap(await loadAll(ctx.files), ctx); return p.layout === 'grid' ? grid(cs, { cols: p.cols, gap: p.gap, bg: p.bg, cell: ctx.preview ? 300 : p.cell }) : stitch(cs, { dir: p.layout, gap: p.gap, bg: p.bg, align: p.align }); },
    [{ k: 'layout', type: 'select', label: 'Layout', options: [['h', 'Side by side'], ['v', 'Stacked'], ['grid', 'Grid']] }, sl('cols', 'Columns', 1, 8, 2, '', 1, (v) => v.layout === 'grid'), { k: 'cell', type: 'number', label: 'Cell size (px)', def: 800, show: (v) => v.layout === 'grid' },
      sl('gap', 'Gap', 0, 80, 0, 'px'), { k: 'bg', type: 'color', label: 'Background', def: '#ffffff' }, { k: 'align', type: 'select', label: 'Align', options: [['start', 'Start'], ['center', 'Center'], ['end', 'End']], def: 'center', show: (v) => v.layout !== 'grid' }], { combine: true, out: 'image/png', fileName: () => 'combined.png' }),
  'contact-sheet': fx(async (_, p, ctx) => { const cs = previewCap(await loadAll(ctx.files), ctx); return grid(cs, { cols: p.cols, gap: p.gap, bg: p.bg, cell: ctx.preview ? 220 : p.cell, labels: p.labels ? ctx.files.map((f) => f.name) : [], fit: p.fit }); },
    [sl('cols', 'Columns', 1, 12, 4), { k: 'cell', type: 'number', label: 'Thumbnail size (px)', def: 360 }, sl('gap', 'Gap', 0, 60, 12, 'px'), { k: 'bg', type: 'color', label: 'Background', def: '#ffffff' }, { k: 'labels', type: 'check', label: 'File names', def: true }, { k: 'fit', type: 'select', label: 'Thumbnails', options: [['contain', 'Whole image'], ['cover', 'Square crop']] }],
    { combine: true, minFiles: 1, out: (p) => p.fmt ?? 'image/jpeg', quality: () => 0.9, fileName: () => 'contact-sheet.jpg' }),
  'image-watermark': fx((s, p) => { const c = clone(s), x = c.getContext('2d'); const size = (s.width * p.size) / 400; x.globalAlpha = p.opacity / 100; x.fillStyle = p.color; x.font = `700 ${size}px ${FONT}`; x.textBaseline = 'middle'; x.textAlign = 'center';
    if (p.pos === 'tile') { x.translate(c.width / 2, c.height / 2); x.rotate((-p.angle * Math.PI) / 180); const tw = x.measureText(p.text).width + size * 3, th = size * 4, R = Math.hypot(c.width, c.height); for (let y = -R; y < R; y += th) for (let xx = -R; xx < R; xx += tw) x.fillText(p.text, xx + ((y / th) % 2 ? tw / 2 : 0), y); return c; }
    const m = size; const [ax, ay, al] = { br: [c.width - m, c.height - m, 'right'], bl: [m, c.height - m, 'left'], tr: [c.width - m, m, 'right'], tl: [m, m, 'left'], c: [c.width / 2, c.height / 2, 'center'] }[p.pos]; x.textAlign = al;
    x.shadowColor = 'rgba(0,0,0,.4)'; x.shadowBlur = size / 6; x.fillText(p.text, ax, ay); return c; },
    [{ k: 'text', label: 'Watermark text', def: '© Your Name' }, { k: 'pos', type: 'select', label: 'Position', options: [['br', 'Bottom right'], ['bl', 'Bottom left'], ['tr', 'Top right'], ['tl', 'Top left'], ['c', 'Center'], ['tile', 'Tiled']], dropdown: true },
      sl('size', 'Size', 4, 60, 14), sl('opacity', 'Opacity', 5, 100, 45, '%'), { k: 'color', type: 'color', label: 'Color', def: '#ffffff' }, sl('angle', 'Tile angle', 0, 90, 30, '°', 1, (v) => v.pos === 'tile')], { suffix: '-watermarked' }),
  'image-filters': fx((s, p, ctx) => { let c = adjust(s, p); if (p.blur) c = blur(c, (p.blur * Math.max(s.width, s.height)) / 1000); void ctx; return c; },
    [sl('brightness', 'Brightness', 0, 200, 100, '%'), sl('contrast', 'Contrast', 0, 200, 100, '%'), sl('saturation', 'Saturation', 0, 300, 100, '%'), sl('hue', 'Hue rotate', -180, 180, 0, '°'), sl('exposure', 'Exposure', -2, 2, 0, ' EV', 0.1), sl('warmth', 'Warmth', -50, 50, 0),
      sl('blur', 'Blur', 0, 40, 0), sl('grayscale', 'Grayscale', 0, 100, 0, '%'), sl('sepia', 'Sepia', 0, 100, 0, '%'), sl('invert', 'Invert', 0, 100, 0, '%')], { suffix: '-edited' }),
  'image-effects': fx((s, p) => { const o = EFFECTS[p.fx](s); if (p.mix >= 100) return o; const c = clone(s), x = c.getContext('2d'); x.globalAlpha = p.mix / 100; x.drawImage(o, 0, 0); return c; },
    [{ k: 'fx', type: 'select', label: 'Effect', options: Object.keys(EFFECTS).map((k) => [k, k[0].toUpperCase() + k.slice(1)]), dropdown: true }, sl('mix', 'Intensity', 0, 100, 100, '%')], { suffix: '-fx' }),
  'grayscale-image': fx((s, p) => (p.method === 'avg' ? mapPx(s, (r, g, b) => { const v = (r + g + b) / 3; return [v, v, v]; }) : p.method === 'desat' ? mapPx(s, (r, g, b) => { const v = (Math.max(r, g, b) + Math.min(r, g, b)) / 2; return [v, v, v]; }) : adjust(s, { grayscale: 100 })),
    [{ k: 'method', type: 'select', label: 'Method', options: [['lum', 'Luminance (natural)'], ['avg', 'Average'], ['desat', 'Desaturate']] }], { suffix: '-bw' }),
  'sepia-filter': fx((s, p) => adjust(s, { sepia: p.amt }), [sl('amt', 'Strength', 0, 100, 100, '%')], { suffix: '-sepia' }),
  'invert-image': fx((s, p) => mapPx(s, (r, g, b, a) => [p.r ? 255 - r : r, p.g ? 255 - g : g, p.b ? 255 - b : b, p.a ? 255 - a : a]), [{ k: 'r', type: 'check', label: 'Red', def: true }, { k: 'g', type: 'check', label: 'Green', def: true }, { k: 'b', type: 'check', label: 'Blue', def: true }, { k: 'a', type: 'check', label: 'Alpha' }], { suffix: '-inverted' }),
  'duotone-generator': fx((s, p) => { const a = hex2rgb(p.dark), b = hex2rgb(p.light); const ct = p.contrast / 100; return mapPx(s, (r, g, bb) => { let t = lum(r, g, bb) / 255; t = Math.min(1, Math.max(0, (t - 0.5) * ct + 0.5)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }); },
    [{ k: 'preset', type: 'select', label: 'Preset', options: [['custom', 'Custom'], ['#1e1b4b|#f472b6', 'Indigo / pink'], ['#0f172a|#facc15', 'Navy / yellow'], ['#064e3b|#a7f3d0', 'Forest / mint'], ['#7c2d12|#fde68a', 'Rust / sand']], dropdown: true },
      { k: 'dark', type: 'color', label: 'Shadows', def: '#1e1b4b' }, { k: 'light', type: 'color', label: 'Highlights', def: '#f472b6' }, sl('contrast', 'Contrast', 50, 250, 120, '%')], { suffix: '-duotone' }),
  'posterize-image': fx((s, p) => { const n = p.levels - 1; return mapPx(s, (r, g, b) => [Math.round((r / 255) * n) * (255 / n), Math.round((g / 255) * n) * (255 / n), Math.round((b / 255) * n) * (255 / n)]); }, [sl('levels', 'Levels per channel', 2, 16, 4)], { suffix: '-posterized' }),
  'threshold-image': fx((s, p) => { const a = hex2rgb(p.dark), b = hex2rgb(p.light); if (p.dither) { const g = adjust(s, { grayscale: 100, brightness: 100 + (128 - p.t) / 2.55 }); return quantize(g, [a, b], true); } return mapPx(s, (r, g, bb) => (lum(r, g, bb) >= p.t ? b : a)); },
    [sl('t', 'Threshold', 0, 255, 128), { k: 'dither', type: 'check', label: 'Dither (Floyd–Steinberg)' }, { k: 'dark', type: 'color', label: 'Dark', def: '#000000' }, { k: 'light', type: 'color', label: 'Light', def: '#ffffff' }], { suffix: '-threshold' }),
  'emboss-image': fx((s, p) => { const k = p.dir === 'tl' ? [-2, -1, 0, -1, 1, 1, 0, 1, 2] : [2, 1, 0, 1, 1, -1, 0, -1, -2]; const e = convolve(s, k.map((v, i) => (i === 4 ? v : v * p.amt / 50)), { div: 1, gray: p.gray, bias: p.gray ? 128 : 0 }); return e; },
    [sl('amt', 'Strength', 10, 150, 60), { k: 'gray', type: 'check', label: 'Gray relief', def: true }, { k: 'dir', type: 'select', label: 'Light from', options: [['tl', 'Top left'], ['br', 'Bottom right']] }], { suffix: '-emboss' }),
  'edge-detection': fx((s, p) => sobel(p.pre ? blur(s, 1) : s, { invert: p.invert, color: p.color, strength: p.str / 50 }), [sl('str', 'Strength', 10, 200, 60), { k: 'invert', type: 'check', label: 'Dark lines on white' }, { k: 'color', type: 'check', label: 'Keep colors' }, { k: 'pre', type: 'check', label: 'Reduce noise first', def: true }], { suffix: '-edges' }),
  'photo-to-sketch': fx((s, p, ctx) => { const g = adjust(s, { grayscale: 100 }); const inv = blur(mapPx(g, (r) => [255 - r, 255 - r, 255 - r]), Math.max(1, (p.r * s.width) / 1000));
    const gd = ctx2d(g).getImageData(0, 0, g.width, g.height).data; const id = ctx2d(inv).getImageData(0, 0, g.width, g.height).data; void ctx;
    let out = mapPx(g, (r, gg, b, a, i) => { const v = id[i] >= 255 ? 255 : Math.min(255, (gd[i] * 255) / (255 - id[i])); const d = 255 - (255 - v) * p.dark / 50; return [d, d, d]; });
    if (p.color) { const col = clone(s); const x = col.getContext('2d'); x.globalCompositeOperation = 'multiply'; x.drawImage(out, 0, 0); out = col; } return out; },
    [sl('r', 'Detail', 2, 40, 12), sl('dark', 'Pencil darkness', 20, 150, 70), { k: 'color', type: 'check', label: 'Colored pencil' }], { suffix: '-sketch' }),
  'halftone-generator': fx((s, p) => { const step = Math.max(3, (p.size * s.width) / 1000); const c = blank(s.width, s.height, p.bg), x = c.getContext('2d'); const d = ctx2d(s).getImageData(0, 0, s.width, s.height).data;
    x.fillStyle = p.ink; for (let y = 0; y < s.height; y += step) for (let xx = (p.grid === 'offset' && Math.round(y / step) % 2 ? step / 2 : 0); xx < s.width; xx += step) { const i = (Math.min(s.height - 1, Math.round(y + step / 2)) * s.width + Math.min(s.width - 1, Math.round(xx + step / 2))) * 4; const v = 1 - lum(d[i], d[i + 1], d[i + 2]) / 255; const r = (step / 2) * Math.sqrt(v) * 1.15;
      if (p.color) x.fillStyle = `rgb(${d[i]},${d[i + 1]},${d[i + 2]})`; if (r < 0.3) continue; x.beginPath(); if (p.shape === 'square') x.rect(xx + step / 2 - r, y + step / 2 - r, r * 2, r * 2); else x.arc(xx + step / 2, y + step / 2, r, 0, 7); x.fill(); } return c; },
    [sl('size', 'Dot spacing', 3, 40, 10), { k: 'shape', type: 'select', label: 'Dot', options: [['circle', 'Circle'], ['square', 'Square']] }, { k: 'grid', type: 'select', label: 'Grid', options: [['offset', 'Offset'], ['square', 'Square']] }, { k: 'color', type: 'check', label: 'Keep colors' },
      { k: 'ink', type: 'color', label: 'Ink', def: '#111111', show: (v) => !v.color }, { k: 'bg', type: 'color', label: 'Paper', def: '#fbf8ef' }], { suffix: '-halftone' }),
  'pixel-art-maker': fx((s, p) => { const w = Math.max(4, Math.round(p.w)), h = Math.max(1, Math.round((w * s.height) / s.width)); let small = stepDown(s, w, h);
    if (p.colors < 64) small = quantize(small, palette(small, p.colors).map((c) => c.slice(0, 3)), p.dither);
    const k = Math.max(1, Math.floor(p.out / w)); const o = canvasOf(w * k, h * k), x = o.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(small, 0, 0, w * k, h * k);
    if (p.grid && k >= 4) { x.strokeStyle = 'rgba(0,0,0,.18)'; x.lineWidth = 1; for (let i = 0; i <= w; i++) { x.beginPath(); x.moveTo(i * k + 0.5, 0); x.lineTo(i * k + 0.5, h * k); x.stroke(); } for (let i = 0; i <= h; i++) { x.beginPath(); x.moveTo(0, i * k + 0.5); x.lineTo(w * k, i * k + 0.5); x.stroke(); } } return o; },
    [sl('w', 'Pixels across', 8, 256, 48), sl('colors', 'Colors', 2, 64, 16), { k: 'dither', type: 'check', label: 'Dither' }, { k: 'out', type: 'number', label: 'Output width (px)', def: 960 }, { k: 'grid', type: 'check', label: 'Pixel grid' }], { out: 'image/png', suffix: '-pixel-art' }),
  'colorize-image': fx((s, p) => { const t = hex2rgb(p.color), a = p.amt / 100; if (p.mode === 'tint') return mapPx(s, (r, g, b) => [r + (t[0] - r) * a, g + (t[1] - g) * a, b + (t[2] - b) * a]);
    return mapPx(s, (r, g, b) => { const l = lum(r, g, b) / 255; const c = [t[0] * l * 2 > 255 ? 255 - (255 - t[0]) * (1 - l) * 2 : t[0] * l * 2, t[1] * l * 2 > 255 ? 255 - (255 - t[1]) * (1 - l) * 2 : t[1] * l * 2, t[2] * l * 2 > 255 ? 255 - (255 - t[2]) * (1 - l) * 2 : t[2] * l * 2]; return [r + (c[0] - r) * a, g + (c[1] - g) * a, b + (c[2] - b) * a]; }); },
    [{ k: 'color', type: 'color', label: 'Color', def: '#3b82f6' }, { k: 'mode', type: 'select', label: 'Mode', options: [['colorize', 'Colorize (keeps shading)'], ['tint', 'Tint overlay']] }, sl('amt', 'Strength', 0, 100, 80, '%')], { suffix: '-colorized' }),
  'vignette-effect': fx((s, p) => vignette(s, p.amt / 100, p.size / 100, p.color), [sl('amt', 'Darkness', 0, 100, 55, '%'), sl('size', 'Clear center', 10, 100, 60, '%'), { k: 'color', type: 'color', label: 'Color', def: '#000000' }], { suffix: '-vignette' }),
  'film-grain': fx((s, p) => { let c = grain(s, p.amt, !p.color); if (p.fade) c = mapPx(c, (r, g, b) => [r * 0.92 + 14, g * 0.92 + 12, b * 0.92 + 16]); return p.vig ? vignette(c, 0.35) : c; },
    [sl('amt', 'Grain', 0, 80, 22), { k: 'color', type: 'check', label: 'Color noise' }, { k: 'fade', type: 'check', label: 'Faded blacks', def: true }, { k: 'vig', type: 'check', label: 'Vignette' }], { suffix: '-grain' }),
  'blur-image': fx((s, p, ctx) => { const r = (p.r * Math.max(s.width, s.height)) / 1000; void ctx; if (p.kind === 'background') { const b = blur(s, r * 2); const x = b.getContext('2d'); const cx = s.width / 2, cy = s.height / 2, R = Math.min(s.width, s.height) * p.focus / 200; x.save(); x.beginPath(); x.ellipse(cx, cy, R * 1.2, R, 0, 0, 7); x.clip(); x.drawImage(s, 0, 0); x.restore(); return b; } return blur(s, r); },
    [sl('r', 'Amount', 1, 60, 8), { k: 'kind', type: 'select', label: 'Blur', options: [['all', 'Whole image'], ['background', 'Edges only (portrait focus)']] }, sl('focus', 'Focus size', 20, 100, 60, '%', 1, (v) => v.kind === 'background')], { suffix: '-blurred' }),
  'sharpen-image': fx((s, p, ctx) => { const r = Math.max(1, (p.r * s.width) / 2000); void ctx; const b = blur(s, r); const bd = ctx2d(b).getImageData(0, 0, s.width, s.height).data; const a = p.amt / 100;
    return mapPx(s, (rr, g, bb, al, i) => { const d = [rr - bd[i], g - bd[i + 1], bb - bd[i + 2]]; if (Math.abs(lum(...d)) < p.th) return [rr, g, bb]; return [rr + d[0] * a, g + d[1] * a, bb + d[2] * a]; }); },
    [sl('amt', 'Amount', 0, 300, 100, '%'), sl('r', 'Radius', 1, 20, 3), sl('th', 'Threshold', 0, 40, 2)], { suffix: '-sharpened' }),
  'gamma-correction': fx((s, p) => adjust(s, { gamma: p.g }), [sl('g', 'Gamma', 0.2, 3, 1.4, '', 0.05)], { suffix: '-gamma' }),
  'hue-shift': fx((s, p) => mapPx(s, (r, g, b) => { const [h, ss, l] = rgb(r, g, b); return hsl(((h + p.deg / 360) % 1 + 1) % 1, Math.min(1, ss * p.sat / 100), l); }), [sl('deg', 'Hue shift', -180, 180, 90, '°'), sl('sat', 'Saturation', 0, 200, 100, '%')], { suffix: '-hue' }),
  'solarize-image': fx((s, p) => mapPx(s, (r, g, b) => [r > p.t ? 255 - r : r, g > p.t ? 255 - g : g, b > p.t ? 255 - b : b]), [sl('t', 'Threshold', 0, 255, 128)], { suffix: '-solarized' }),
  'image-color-blindness': fx((s, p) => (p.type === 'all' ? grid([s, ...Object.keys(CB).map((k) => simulateCB(s, k, p.sev / 100))], { cols: 3, gap: 10, cell: Math.max(s.width, s.height) * 0.6, labels: ['Original', 'Protanopia', 'Deuteranopia', 'Tritanopia', 'Achromatopsia'], bg: '#ffffff', labelSize: Math.max(14, s.width / 50) }) : simulateCB(s, p.type, p.sev / 100)),
    [{ k: 'type', type: 'select', label: 'Simulate', options: [['all', 'All types'], ['protanopia', 'Protanopia (red-blind)'], ['deuteranopia', 'Deuteranopia (green-blind)'], ['tritanopia', 'Tritanopia (blue-blind)'], ['achromatopsia', 'Achromatopsia']], dropdown: true }, sl('sev', 'Severity', 0, 100, 100, '%')], { single: true, suffix: '-cvd' }),
  'image-transform': fx((s, p) => { let c = flip(s, p.fh, p.fv); if (p.deg) c = rotate(c, p.deg, p.bg === 'transparent' ? null : p.bgc); if (+p.scale !== 100) c = stepDown(c, Math.max(1, Math.round((c.width * p.scale) / 100)), Math.max(1, Math.round((c.height * p.scale) / 100)));
    if (p.skx || p.sky) { const tx = Math.tan((p.skx * Math.PI) / 180), ty = Math.tan((p.sky * Math.PI) / 180); const W = c.width + Math.abs(tx) * c.height, H = c.height + Math.abs(ty) * c.width; const o = canvasOf(W, H), x = o.getContext('2d'); x.setTransform(1, ty, tx, 1, tx < 0 ? -tx * c.height : 0, ty < 0 ? -ty * c.width : 0); x.drawImage(c, 0, 0); c = o; } return c; },
    [sl('deg', 'Rotate', -180, 180, 0, '°'), { k: 'fh', type: 'check', label: 'Flip horizontal' }, { k: 'fv', type: 'check', label: 'Flip vertical' }, sl('scale', 'Scale', 5, 300, 100, '%'), sl('skx', 'Skew X', -45, 45, 0, '°'), sl('sky', 'Skew Y', -45, 45, 0, '°'),
      { k: 'bg', type: 'select', label: 'Empty corners', options: [['transparent', 'Transparent'], ['color', 'Color']] }, { k: 'bgc', type: 'color', label: 'Corner color', def: '#ffffff', show: (v) => v.bg === 'color' }], { out: (p) => (p.bg === 'transparent' && (p.deg % 90 || p.skx || p.sky) ? 'image/png' : 'keep'), suffix: '-transformed' }),
  'image-flip': fx((s, p) => flip(s, p.dir !== 'v', p.dir !== 'h'), [{ k: 'dir', type: 'select', label: 'Flip', options: [['h', 'Horizontal (mirror)'], ['v', 'Vertical'], ['both', 'Both']] }], { suffix: '-flipped' }),
  'batch-rotate': fx((s, p) => rotate(s, +p.deg), [{ k: 'deg', type: 'select', label: 'Rotate', options: [['90', '90° right'], ['-90', '90° left'], ['180', '180°']] }], { suffix: '-rotated', zipName: 'rotated' }),
  'image-border': fx((s, p) => { const k = Math.max(s.width, s.height) / 1000, b = p.w * k, pad = p.style === 'polaroid' ? b : 0; const bottom = p.style === 'polaroid' ? b * 4 : b;
    const c = canvasOf(s.width + b * 2, s.height + b + bottom), x = c.getContext('2d'); x.fillStyle = p.color; if (p.radius) { roundRect(x, 0, 0, c.width, c.height, p.radius * k); x.fill(); } else x.fillRect(0, 0, c.width, c.height);
    if (p.style === 'double') { x.strokeStyle = p.color2; x.lineWidth = Math.max(1, b / 6); x.strokeRect(b / 2, b / 2, c.width - b, c.height - b); }
    x.save(); if (p.radius) { roundRect(x, b, b, s.width, s.height, Math.max(0, p.radius * k - b)); x.clip(); } x.drawImage(s, b, b); x.restore(); void pad; return c; },
    [sl('w', 'Width', 1, 200, 30, 'px'), { k: 'color', type: 'color', label: 'Color', def: '#ffffff' }, { k: 'style', type: 'select', label: 'Style', options: [['solid', 'Solid'], ['double', 'Double line'], ['polaroid', 'Polaroid']] }, { k: 'color2', type: 'color', label: 'Inner line', def: '#222222', show: (v) => v.style === 'double' }, sl('radius', 'Corner radius', 0, 200, 0, 'px')],
    { out: (p) => (p.radius ? 'image/png' : 'keep'), suffix: '-border' }),
  'rounded-corners': fx((s, p) => { const r = (Math.min(s.width, s.height) * p.r) / 100; const c = canvasOf(s.width, s.height), x = c.getContext('2d'); roundRect(x, 0, 0, s.width, s.height, r); x.clip(); x.drawImage(s, 0, 0); return c; }, [sl('r', 'Radius', 0, 50, 8, '% of short side')], { out: 'image/png', suffix: '-rounded' }),
  'circle-crop': fx((s, p) => { const d = Math.min(s.width, s.height), b = (d * p.bw) / 100; const c = canvasOf(d, d), x = c.getContext('2d'); x.beginPath(); x.arc(d / 2, d / 2, d / 2 - b / 2, 0, 7); x.save(); x.clip(); x.drawImage(s, (d - s.width) / 2 + ((s.width - d) * (50 - p.ox)) / 100, (d - s.height) / 2 + ((s.height - d) * (50 - p.oy)) / 100); x.restore(); if (b) { x.lineWidth = b; x.strokeStyle = p.bc; x.stroke(); } return c; },
    [sl('ox', 'Horizontal focus', 0, 100, 50, '%'), sl('oy', 'Vertical focus', 0, 100, 50, '%'), sl('bw', 'Ring width', 0, 15, 0, '%'), { k: 'bc', type: 'color', label: 'Ring color', def: '#ffffff' }], { out: 'image/png', suffix: '-circle' }),
  'screenshot-stitch-vertical': fx(async (_, p, ctx) => stitch(previewCap(await loadAll(ctx.files), ctx), { dir: 'v', gap: p.gap, bg: p.bg, match: p.match }), [sl('gap', 'Gap', 0, 80, 0, 'px'), { k: 'bg', type: 'color', label: 'Gap color', def: '#ffffff' }, { k: 'match', type: 'check', label: 'Match widths', def: true }], { combine: true, out: 'image/png', fileName: () => 'stitched-vertical.png' }),
  'screenshot-stitch-horizontal': fx(async (_, p, ctx) => stitch(previewCap(await loadAll(ctx.files), ctx), { dir: 'h', gap: p.gap, bg: p.bg, match: p.match }), [sl('gap', 'Gap', 0, 80, 0, 'px'), { k: 'bg', type: 'color', label: 'Gap color', def: '#ffffff' }, { k: 'match', type: 'check', label: 'Match heights', def: true }], { combine: true, out: 'image/png', fileName: () => 'stitched-horizontal.png' }),
  'browser-mockup': fx((s, p) => windowFrame(s, 'browser', p), frameParams([{ k: 'url', label: 'Address', def: 'krudex.global' }, { k: 'title', label: 'Tab title', def: 'Dropkit by Krudex' }]), { out: 'image/png', suffix: '-browser' }),
  'macos-window-frame': fx((s, p) => windowFrame(s, 'mac', p), frameParams([{ k: 'title', label: 'Window title', def: '' }]), { out: 'image/png', suffix: '-mac' }),
  'windows-window-frame': fx((s, p) => windowFrame(s, 'win', p), frameParams([{ k: 'title', label: 'Window title', def: 'Untitled - App' }, { k: 'redClose', type: 'check', label: 'Highlight close button' }]), { out: 'image/png', suffix: '-windows' }),
  'phone-mockup': fx((s, p) => device(s, 'phone', p), deviceParams('phone'), { out: 'image/png', suffix: '-phone' }),
  'laptop-mockup': fx((s, p) => device(s, 'laptop', p), deviceParams('laptop'), { out: 'image/png', suffix: '-laptop' }),
  /* ---------- format conversions ---------- */
  'jpg-to-png': conv('image/png'), 'png-to-jpg': conv('image/jpeg'), 'jpg-to-webp': conv('image/webp'), 'png-to-webp': conv('image/webp'), 'webp-to-jpg': conv('image/jpeg'),
  'webp-to-png': conv('image/png'), 'avif-to-jpg': conv('image/jpeg'), 'avif-to-png': conv('image/png'), 'bmp-to-png': conv('image/png'),
  'gif-to-png': fx(async (s, p, ctx) => { if (p.frames === 'first' || !ctx.file && ctx.preview) return s; const f = ctx.file ?? ctx.files[ctx.index]; if (!/gif$/i.test(f.type) && !/\.gif$/i.test(f.name)) return s; const fr = await decodeGif(f); return fr.length === 1 ? fr[0].canvas : fr.map((x, i) => ({ name: `frame-${String(i + 1).padStart(3, '0')}.png`, canvas: x.canvas })); },
    [{ k: 'frames', type: 'select', label: 'Export', options: [['first', 'First frame'], ['all', 'Every frame (ZIP)']] }], { out: 'image/png', preview: async (s, p, ctx) => { if (p.frames === 'first') return s; try { const fr = await decodeGif(ctx.files[0]); return fr.slice(0, 16).map((x) => ({ canvas: x.canvas })); } catch { return s; } } }),
  'gif-maker': fx(async (_, p, ctx) => { let cs = await loadAll(ctx.files); const w = Math.min(+p.w || 480, 1600); cs = cs.map((c) => { const k = w / c.width; const h = Math.round((p.fit === 'first' ? cs[0].height * (w / cs[0].width) : c.height * k)); const o = blank(w, h, p.bg); const x = o.getContext('2d'); const kk = Math.min(w / c.width, h / c.height); x.drawImage(c, (w - c.width * kk) / 2, (h - c.height * kk) / 2, c.width * kk, c.height * kk); return o; });
    if (p.boomerang && cs.length > 2) cs = [...cs, ...cs.slice(1, -1).reverse()]; if (ctx.preview) cs = cs.map((c) => clone(c, Math.round(c.width * Math.min(1, 360 / c.width)), Math.round(c.height * Math.min(1, 360 / c.width))));
    return encodeGif(cs, { delay: p.delay, loop: p.loop ? 0 : -1, colors: 256 }); },
    [sl('delay', 'Frame time', 40, 3000, 500, ' ms', 20), { k: 'w', type: 'number', label: 'Width (px)', def: 480 }, { k: 'fit', type: 'select', label: 'Frame size', options: [['first', 'Same as first image'], ['each', 'Keep each ratio']] }, { k: 'bg', type: 'color', label: 'Background', def: '#ffffff' }, { k: 'loop', type: 'check', label: 'Loop forever', def: true }, { k: 'boomerang', type: 'check', label: 'Boomerang (play back and forth)' }],
    { combine: true, fileName: () => 'animation.gif', hint: 'Add the frames in order (2 or more images)' }),
  /* ---------- icons ---------- */
  'favicon-generator': fx((s, p) => faviconPack(s, p), [{ k: 'name', label: 'Site name (for the manifest)', def: 'My Site' }, { k: 'appleBg', type: 'color', label: 'Apple touch icon background', def: '#ffffff' }],
    { single: true, preview: (s) => grid([16, 32, 48, 180].map((n) => stepDown(s, n, Math.round((n * s.height) / s.width))), { cols: 4, cell: 180, gap: 10, labels: ['16', '32', '48', '180'], bg: '#f4f4f6' }), button: 'Download favicon pack (ZIP)', zipName: 'favicons' }),
  'text-favicon': fx(async (_, p) => faviconPack(textIcon(p), p), [{ k: 'text', label: 'Letters or emoji (1-3)', def: 'K' }, { k: 'bg', type: 'color', label: 'Background', def: '#3554f5' }, { k: 'fg', type: 'color', label: 'Text', def: '#ffffff' }, { k: 'shape', type: 'select', label: 'Shape', options: [['rounded', 'Rounded'], ['circle', 'Circle'], ['square', 'Square']] },
    { k: 'font', type: 'select', label: 'Font', options: [['sans', 'Sans'], ['serif', 'Serif'], ['mono', 'Mono']] }, { k: 'weight', type: 'select', label: 'Weight', options: [['600', 'Semibold'], ['800', 'Extra bold']], def: '800' }, { k: 'name', label: 'Site name', def: 'My Site' }, { k: 'appleBg', type: 'color', label: 'Apple icon background', def: '#3554f5' }],
    { needsImage: false, preview: (_, p) => textIcon(p, 256), button: 'Download favicon pack (ZIP)', zipName: 'favicons' }),
  'image-to-ico': fx((s, p) => encodeIco(s, p.sizes.split(',').map(Number).filter((n) => n > 0 && n <= 256)), [{ k: 'sizes', type: 'select', label: 'Sizes inside the .ico', options: [['16,32,48', '16, 32, 48 (favicon)'], ['16,24,32,48,64,128,256', 'All, 16–256 (Windows app)'], ['256', '256 only'], ['32', '32 only']], dropdown: true }],
    { preview: (s) => stepDown(s, 256, Math.round((256 * s.height) / s.width)), fileName: (p, f) => `${(f?.name ?? 'icon').replace(/\.[^.]+$/, '')}.ico` }),
  'app-icon-generator': fx((s, p) => { const ios = [20, 29, 40, 58, 60, 76, 80, 87, 120, 152, 167, 180, 1024].map((n) => [`ios/AppIcon-${n}.png`, n, { bg: p.bg }]); const android = [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]].map(([d, n]) => [`android/mipmap-${d}/ic_launcher.png`, n, { pad: 0.04 }]);
    const pick = p.set === 'ios' ? ios : p.set === 'android' ? android : p.set === 'pwa' ? [['pwa/icon-192.png', 192], ['pwa/icon-512.png', 512], ['pwa/maskable-512.png', 512, { bg: p.bg, pad: 0.1 }]] : [...ios, ...android, ['android/playstore-512.png', 512, { bg: p.bg }], ['pwa/icon-192.png', 192], ['pwa/icon-512.png', 512], ['pwa/maskable-512.png', 512, { bg: p.bg, pad: 0.1 }]];
    return iconSet(s, pick); }, [{ k: 'set', type: 'select', label: 'Platforms', options: [['all', 'All'], ['ios', 'iOS'], ['android', 'Android'], ['pwa', 'PWA']] }, { k: 'bg', type: 'color', label: 'Background (iOS icons can’t be transparent)', def: '#ffffff' }],
    { single: true, preview: (s) => grid([1024, 180, 96, 48].map((n) => stepDown(s, Math.min(n, 300), Math.round((Math.min(n, 300) * s.height) / s.width))), { cols: 4, cell: 160, gap: 10, labels: ['App Store', 'iPhone', 'Android', 'Small'], bg: '#f4f4f6' }), button: 'Download icons (ZIP)', zipName: 'app-icons' }),
  /* ---------- background & keying ---------- */
  'remove-background': fx((s, p) => { let c = removeBackground(s, { tolerance: p.tol, feather: p.feather, color: p.pick ? p.color : null }); if (p.trim) c = autoTrim(c, 4); return c; },
    [sl('tol', 'Tolerance', 1, 80, 22, '%'), sl('feather', 'Edge softness', 0, 6, 2), { k: 'pick', type: 'check', label: 'Background color is…' }, { k: 'color', type: 'color', label: 'Background color', def: '#ffffff', show: (v) => v.pick }, { k: 'trim', type: 'check', label: 'Trim empty space' }],
    { out: 'image/png', suffix: '-nobg', hint: 'Works best on plain or studio backgrounds (product shots, logos, scans). Detection runs on this device.' }),
  'remove-white-background': fx((s, p) => mapPx(s, (r, g, b, a) => { const m = Math.min(r, g, b); if (m < p.t) return [r, g, b, a]; const al = Math.max(0, 1 - (m - p.t) / Math.max(1, 255 - p.t)); if (!p.soft) return [r, g, b, 0]; const k = al || 1e-6; return [clamp(255 - (255 - r) / k), clamp(255 - (255 - g) / k), clamp(255 - (255 - b) / k), a * al]; }),
    [sl('t', 'White threshold', 150, 254, 225), { k: 'soft', type: 'check', label: 'Soft edges (unmix white)', def: true }], { out: 'image/png', suffix: '-transparent' }),
  'signature-extractor': fx((s, p) => { const ink = hex2rgb(p.ink); let c = mapPx(s, (r, g, b) => { const l = lum(r, g, b); const a = l > p.t ? 0 : Math.min(255, ((p.t - l) / p.t) * 255 * 1.6); return p.recolor ? [...ink, a] : [r, g, b, a]; }); if (p.trim) c = autoTrim(c, Math.round(s.width / 60)); return c; },
    [sl('t', 'Paper threshold', 60, 245, 170), { k: 'recolor', type: 'check', label: 'Recolor ink', def: true }, { k: 'ink', type: 'color', label: 'Ink color', def: '#0b1f6b', show: (v) => v.recolor }, { k: 'trim', type: 'check', label: 'Trim to signature', def: true }], { out: 'image/png', suffix: '-signature', hint: 'Photograph or scan the signature on white paper.' }),
  'green-screen-remover': fx((s, p) => { const key = hex2rgb(p.color); const [kh] = rgb(...key); const tol = p.tol / 100, soft = p.soft / 100;
    return mapPx(s, (r, g, b, a) => { const [h, sat, l] = rgb(r, g, b); let dh = Math.abs(h - kh); dh = Math.min(dh, 1 - dh); const d = dh * 2 + (sat < 0.2 ? 0.5 : 0) + (l < 0.12 || l > 0.92 ? 0.4 : 0);
      let al = d < tol ? 0 : d < tol + soft ? (d - tol) / soft : 1; let [R, G, B] = [r, g, b]; if (p.spill && al > 0) { const avg = (R + B) / 2; if (key[1] > key[0] && key[1] > key[2] && G > avg) G = avg + (G - avg) * 0.3; if (key[2] > key[0] && key[2] > key[1] && B > (R + G) / 2) B = (R + G) / 2; } return [R, G, B, a * al]; }); },
    [{ k: 'color', type: 'color', label: 'Screen color', def: '#00b140' }, sl('tol', 'Tolerance', 1, 60, 16, '%'), sl('soft', 'Edge softness', 1, 40, 10, '%'), { k: 'spill', type: 'check', label: 'Remove color spill', def: true }], { out: 'image/png', suffix: '-keyed' }),
  /* ---------- text on images ---------- */
  'meme-generator': fx((s, p) => meme(s, p), [{ k: 'top', label: 'Top text', def: 'When the tool runs' }, { k: 'bottom', label: 'Bottom text', def: 'Without uploading anything' }, sl('size', 'Text size', 3, 20, 9, '%'), { k: 'color', type: 'color', label: 'Fill', def: '#ffffff' }, { k: 'caps', type: 'check', label: 'ALL CAPS', def: true }], { single: true, suffix: '-meme', out: 'image/jpeg', quality: () => 0.92 }),
  'add-caption': fx((s, p) => caption(s, p), [{ k: 'text', type: 'textarea', label: 'Caption', def: 'A caption that explains the picture.', rows: 2, wide: true }, { k: 'pos', type: 'select', label: 'Position', options: [['bottom', 'Below'], ['top', 'Above']] }, sl('size', 'Text size', 8, 80, 24), { k: 'weight', type: 'select', label: 'Weight', options: [['500', 'Regular'], ['700', 'Bold']] },
    { k: 'align', type: 'select', label: 'Align', options: [['left', 'Left'], ['center', 'Center'], ['right', 'Right']], def: 'center' }, { k: 'bg', type: 'color', label: 'Bar color', def: '#ffffff' }, { k: 'color', type: 'color', label: 'Text color', def: '#111111' }], { suffix: '-captioned' }),
  'add-text-to-image': fx((s, p, ctx) => drawText(s, p, ctx), textParams, { single: true, suffix: '-text' }),
  'sprite-sheet-generator': fx(async (_, p, ctx) => { const cs = await loadAll(ctx.files); const cw = Math.max(...cs.map((c) => c.width)), ch = Math.max(...cs.map((c) => c.height)); const cols = p.cols > 0 ? Math.min(p.cols, cs.length) : Math.ceil(Math.sqrt(cs.length)); const g = +p.gap;
    const sheet = canvasOf(cols * cw + (cols - 1) * g, Math.ceil(cs.length / cols) * ch + (Math.ceil(cs.length / cols) - 1) * g), x = sheet.getContext('2d'); const frames = {};
    cs.forEach((c, i) => { const X = (i % cols) * (cw + g) + (cw - c.width) / 2, Y = Math.floor(i / cols) * (ch + g) + (ch - c.height) / 2; x.drawImage(c, X, Y); frames[ctx.files[i].name.replace(/\.[^.]+$/, '')] = { x: Math.round(X), y: Math.round(Y), w: c.width, h: c.height }; });
    if (ctx.preview) return sheet;
    const css = `.sprite { background-image: url(sprite.png); background-repeat: no-repeat; display: inline-block; }\n` + Object.entries(frames).map(([n, f]) => `.sprite-${n.replace(/[^\w-]/g, '-')} { width: ${f.w}px; height: ${f.h}px; background-position: -${f.x}px -${f.y}px; }`).join('\n');
    return [{ name: 'sprite.png', canvas: sheet }, { name: 'sprite.css', blob: new Blob([css]) }, { name: 'sprite.json', blob: new Blob([JSON.stringify({ meta: { image: 'sprite.png', size: { w: sheet.width, h: sheet.height } }, frames }, null, 2)]) }]; },
    [{ k: 'cols', type: 'number', label: 'Columns (0 = auto)', def: 0 }, sl('gap', 'Padding between', 0, 32, 2, 'px')], { combine: true, minFiles: 1, button: 'Download sprite, CSS & JSON (ZIP)', zipName: 'sprite' }),
  'placeholder-image': fx((_, p) => { const c = blank(p.w, p.h, p.bg), x = c.getContext('2d'); const t = p.text || `${p.w} × ${p.h}`; let size = Math.min(p.w, p.h) / 6; x.font = `600 ${size}px ${FONT}`; while (x.measureText(t).width > p.w * 0.85 && size > 6) { size -= 2; x.font = `600 ${size}px ${FONT}`; }
    if (p.cross) { x.strokeStyle = p.fg; x.globalAlpha = 0.25; x.lineWidth = Math.max(1, Math.min(p.w, p.h) / 200); x.beginPath(); x.moveTo(0, 0); x.lineTo(p.w, p.h); x.moveTo(p.w, 0); x.lineTo(0, p.h); x.stroke(); x.globalAlpha = 1; }
    x.fillStyle = p.fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, p.w / 2, p.h / 2); return c; },
    [{ k: 'w', type: 'number', label: 'Width', def: 1200 }, { k: 'h', type: 'number', label: 'Height', def: 630 }, { k: 'text', label: 'Text (blank = size)', def: '' }, { k: 'bg', type: 'color', label: 'Background', def: '#e5e7eb' }, { k: 'fg', type: 'color', label: 'Text color', def: '#6b7280' }, { k: 'cross', type: 'check', label: 'Diagonal cross' },
      { k: 'fmt', type: 'select', label: 'Format', options: FMT }], { needsImage: false, out: (p) => p.fmt, fileName: (p) => `placeholder-${p.w}x${p.h}.${{ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[p.fmt]}` }),
};
// duotone presets fill the colors
defs['duotone-generator'].apply = ((orig) => (s, p) => { if (p.preset !== 'custom') { const [d, l] = p.preset.split('|'); return orig(s, { ...p, dark: d, light: l }); } return orig(s, p); })(defs['duotone-generator'].apply);
function rgb(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; }
function hsl(h, s, l) { if (!s) return [l * 255, l * 255, l * 255]; const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; const q = l < 0.5 ? l * (1 + s) : l + s - l * s, pp = 2 * l - q; return [f(pp, q, h + 1 / 3) * 255, f(pp, q, h) * 255, f(pp, q, h - 1 / 3) * 255]; }
export { px, toBlob };
