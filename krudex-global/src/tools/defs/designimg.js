// ImageFx-engine definitions for design tools that output images.
import { canvasOf, loadImg } from '../../lib/util.js';
import { clamp } from '../../lib/imgfx.js';
import { parseColor } from '../../lib/color.js';

const rng = (k, label, min, max, def, suffix = '', step = 1, show) => ({ k, type: 'range', label, min, max, def, suffix, step, show });
const SIZES = [['1920x1080', '1920 × 1080 (Full HD)'], ['2560x1440', '2560 × 1440 (QHD)'], ['3840x2160', '3840 × 2160 (4K)'], ['1080x1920', '1080 × 1920 (phone)'], ['1290x2796', '1290 × 2796 (iPhone Pro Max)'], ['1080x1080', '1080 × 1080 (square)'], ['1200x630', '1200 × 630 (social)'], ['1024x1024', '1024 × 1024'], ['512x512', '512 × 512'], ['custom', 'Custom…']];
const sizeOpts = (def = '1920x1080') => [{ k: 'sz', type: 'select', label: 'Size', options: SIZES, def, dropdown: true }, { k: 'w', type: 'number', label: 'Width', def: 1600, show: (v) => v.sz === 'custom' }, { k: 'h', type: 'number', label: 'Height', def: 900, show: (v) => v.sz === 'custom' }];
const dims = (p) => { const [w, h] = p.sz === 'custom' ? [+p.w || 1600, +p.h || 900] : p.sz.split('x').map(Number); return [Math.min(8000, Math.max(16, w)), Math.min(8000, Math.max(16, h))]; };
/** At preview time, draw at a reduced scale so sliders stay responsive. */
const surface = (p, ctx) => { const [w, h] = dims(p); const k = ctx.preview ? Math.min(1, 900 / Math.max(w, h)) : 1; const c = canvasOf(w * k, h * k); return { c, x: c.getContext('2d'), w: c.width, h: c.height, k }; };
const fmtOut = { k: 'fmt', type: 'select', label: 'Format', options: [['image/png', 'PNG'], ['image/jpeg', 'JPG'], ['image/webp', 'WebP']] };
const rgbOf = (hex) => parseColor(hex) ?? [0, 0, 0];
function prng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e6) / 1e6; }; }
/** Smooth value noise for organic textures. */
function valueNoise(w, h, scale, octaves, R) {
  const out = new Float32Array(w * h); let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const gs = Math.max(2, Math.round(scale / 2 ** o)); const gw = Math.ceil(w / gs) + 2, gh = Math.ceil(h / gs) + 2; const g = new Float32Array(gw * gh).map(() => R());
    for (let y = 0; y < h; y++) { const gy = y / gs, y0 = Math.floor(gy), fy = gy - y0, sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < w; x++) { const gx = x / gs, x0 = Math.floor(gx), fx = gx - x0, sx = fx * fx * (3 - 2 * fx);
        const a = g[y0 * gw + x0], b = g[y0 * gw + x0 + 1], c = g[(y0 + 1) * gw + x0], d = g[(y0 + 1) * gw + x0 + 1];
        out[y * w + x] += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy); } }
    total += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total; return out;
}

/* Color-vision deficiency matrices (Machado et al. 2009, severity 1.0) */
const CVD = {
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
  protanomaly: [0.458064, 0.679578, -0.137642, 0.092785, 0.846313, 0.060902, -0.007494, -0.016807, 1.024301],
  deuteranomaly: [0.547494, 0.607765, -0.155259, 0.181692, 0.781742, 0.036566, -0.01041, 0.027275, 0.983136],
  tritanomaly: [1.017277, 0.027029, -0.044306, -0.006113, 0.958479, 0.047634, 0.006379, 0.248708, 0.744913],
  achromatopsia: [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722],
};
const CVD_LABEL = { protanopia: 'Protanopia (no red)', deuteranopia: 'Deuteranopia (no green)', tritanopia: 'Tritanopia (no blue)', protanomaly: 'Protanomaly (weak red)', deuteranomaly: 'Deuteranomaly (weak green)', tritanomaly: 'Tritanomaly (weak blue)', achromatopsia: 'Achromatopsia (no color)' };
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const gam = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const LUT = Float32Array.from({ length: 256 }, (_, i) => lin(i));
function simulate(src, kind) {
  const m = CVD[kind]; const c = canvasOf(src.width, src.height); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height); const a = d.data;
  for (let i = 0; i < a.length; i += 4) { const r = LUT[a[i]], g = LUT[a[i + 1]], b = LUT[a[i + 2]];
    a[i] = clamp(gam(m[0] * r + m[1] * g + m[2] * b)); a[i + 1] = clamp(gam(m[3] * r + m[4] * g + m[5] * b)); a[i + 2] = clamp(gam(m[6] * r + m[7] * g + m[8] * b)); }
  x.putImageData(d, 0, 0); return c;
}
function labeled(c, label) { const pad = Math.max(28, Math.round(c.width / 30)); const o = canvasOf(c.width, c.height + pad); const x = o.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, pad); x.fillStyle = '#111'; x.font = `600 ${Math.round(pad * 0.55)}px Inter, system-ui, sans-serif`; x.textBaseline = 'middle'; x.fillText(label, 8, pad / 2); return o; }

/* Patterns drawn on canvas */
function drawPattern(x, w, h, p, k) {
  const s = Math.max(4, p.size * k), fg = p.fg, lw = Math.max(1, (p.weight / 10) * k);
  x.fillStyle = p.bg; x.fillRect(0, 0, w, h); x.fillStyle = fg; x.strokeStyle = fg; x.lineWidth = lw;
  const each = (fn, stagger) => { for (let yy = -s, row = 0; yy < h + s; yy += s, row++) for (let xx = -s; xx < w + s; xx += s) fn(xx + (stagger && row % 2 ? s / 2 : 0), yy); };
  switch (p.kind) {
    case 'dots': each((a, b) => { x.beginPath(); x.arc(a + s / 2, b + s / 2, s * p.weight / 100, 0, 7); x.fill(); }, p.stagger); break;
    case 'grid': x.beginPath(); for (let a = 0; a < w + s; a += s) { x.moveTo(a, 0); x.lineTo(a, h); } for (let b = 0; b < h + s; b += s) { x.moveTo(0, b); x.lineTo(w, b); } x.stroke(); break;
    case 'stripes': x.save(); x.translate(w / 2, h / 2); x.rotate((p.angle * Math.PI) / 180); const D = Math.hypot(w, h); for (let a = -D; a < D; a += s) x.fillRect(a, -D, s * p.weight / 100, D * 2); x.restore(); break;
    case 'checks': each((a, b) => { if ((Math.round(a / s) + Math.round(b / s)) % 2 === 0) x.fillRect(a, b, s, s); }); break;
    case 'waves': for (let b = 0; b < h + s; b += s / 2) { x.beginPath(); for (let a = 0; a <= w; a += 4) x.lineTo(a, b + Math.sin((a / s) * Math.PI * 2) * s * 0.2); x.stroke(); } break;
    case 'triangles': each((a, b) => { x.beginPath(); x.moveTo(a, b + s); x.lineTo(a + s / 2, b + s * (1 - p.weight / 60)); x.lineTo(a + s, b + s); x.fill(); }, true); break;
    case 'hex': { const r = s / 2; const hw = Math.sqrt(3) * r; for (let row = 0, b = 0; b < h + s; b += r * 1.5, row++) for (let a = row % 2 ? hw / 2 : 0; a < w + hw; a += hw) { x.beginPath(); for (let i = 0; i < 6; i++) { const t = (Math.PI / 3) * i + Math.PI / 6; x.lineTo(a + r * 0.92 * Math.cos(t), b + r * 0.92 * Math.sin(t)); } x.closePath(); x.stroke(); } break; }
    case 'zigzag': for (let b = 0; b < h + s; b += s / 2) { x.beginPath(); for (let a = 0, up = 0; a <= w + s; a += s / 2, up ^= 1) x.lineTo(a, b + (up ? -s / 4 : s / 4)); x.stroke(); } break;
    case 'plus': each((a, b) => { const c2 = s * 0.18; x.fillRect(a + s / 2 - lw / 2, b + s / 2 - c2, lw, c2 * 2); x.fillRect(a + s / 2 - c2, b + s / 2 - lw / 2, c2 * 2, lw); }, p.stagger); break;
    case 'circles': each((a, b) => { x.beginPath(); x.arc(a + s / 2, b + s / 2, s * 0.38, 0, 7); x.stroke(); }, p.stagger); break;
    default: break;
  }
}
const PATTERNS = [['dots', 'Dots'], ['grid', 'Grid'], ['stripes', 'Stripes'], ['waves', 'Waves'], ['checks', 'Checks'], ['triangles', 'Triangles'], ['hex', 'Hexagons'], ['zigzag', 'Zigzag'], ['plus', 'Plus'], ['circles', 'Circles']];

export const defs = {
  'svg-to-png': {
    hint: 'One or more SVG files', accept: '.svg,image/svg+xml',
    params: [{ k: 'mode', type: 'select', label: 'Size by', options: [['scale', 'Scale'], ['width', 'Width'], ['height', 'Height']] }, rng('scale', 'Scale', 1, 10, 4, '×', 1, (v) => v.mode === 'scale'), { k: 'w', type: 'number', label: 'Width (px)', def: 1024, show: (v) => v.mode === 'width' }, { k: 'hh', type: 'number', label: 'Height (px)', def: 1024, show: (v) => v.mode === 'height' },
      { k: 'bg', type: 'select', label: 'Background', options: [['transparent', 'Transparent'], ['#ffffff', 'White'], ['#000000', 'Black']] }, fmtOut],
    out: (p) => p.fmt,
    apply: async (src, p, ctx) => {
      const f = ctx.preview ? ctx.files[0] : ctx.file; const im = await loadImg(f); const w0 = im.naturalWidth || im.width || 300, h0 = im.naturalHeight || im.height || 150;
      let k = p.mode === 'width' ? (+p.w || 1024) / w0 : p.mode === 'height' ? (+p.hh || 1024) / h0 : +p.scale; if (ctx.preview) k = Math.min(k, 900 / Math.max(w0, h0));
      const c = canvasOf(w0 * k, h0 * k); const x = c.getContext('2d'); if (p.bg !== 'transparent' || p.fmt === 'image/jpeg') { x.fillStyle = p.bg === 'transparent' ? '#ffffff' : p.bg; x.fillRect(0, 0, c.width, c.height); }
      x.drawImage(im, 0, 0, c.width, c.height); return c;
    },
  },
  'color-blindness-simulator': {
    params: [{ k: 'kind', type: 'select', label: 'Simulate', options: [['all', 'All types side by side'], ...Object.entries(CVD_LABEL)], dropdown: true }],
    apply: (src, p, ctx) => {
      if (p.kind !== 'all') return simulate(src, p.kind);
      const kinds = ['protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia']; const tiles = [labeled(src, 'Original'), ...kinds.map((k) => labeled(simulate(src, k), CVD_LABEL[k]))];
      if (!ctx.preview) return tiles.map((t, i) => ({ name: `${i ? kinds[i - 1] : 'original'}.png`, canvas: t }));
      const cols = 3, tw = tiles[0].width, th = tiles[0].height, g = 10; const o = canvasOf(cols * tw + g * (cols - 1), 2 * th + g); const x = o.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height);
      tiles.forEach((t, i) => x.drawImage(t, (i % cols) * (tw + g), Math.floor(i / cols) * (th + g))); return o;
    }, suffix: '-cvd',
  },
  'noise-texture-generator': {
    needsImage: false, params: [...sizeOpts('1024x1024'), { k: 'type', type: 'select', label: 'Noise', options: [['grain', 'Film grain'], ['smooth', 'Smooth / cloudy'], ['paper', 'Paper'], ['color', 'Color noise']] }, rng('amount', 'Intensity', 1, 100, 35, '%'), { k: 'base', type: 'color', label: 'Base color', def: '#e9e4da' }, { k: 'transparent', type: 'check', label: 'Transparent (overlay layer)' }, rng('seed', 'Seed', 1, 999, 42)],
    out: 'image/png', fileName: (p) => `noise-${dims(p).join('x')}.png`, button: 'Download PNG',
    apply: (_, p, ctx) => {
      const { c, x, w, h, k } = surface(p, ctx); const R = prng(p.seed * 7919); const img = x.createImageData(w, h); const d = img.data; const [br, bg, bb] = rgbOf(p.base); const amt = p.amount / 100;
      const field = p.type === 'smooth' || p.type === 'paper' ? valueNoise(w, h, (p.type === 'paper' ? 24 : 160) * k, p.type === 'paper' ? 4 : 5, R) : null;
      for (let i = 0, j = 0; i < d.length; i += 4, j++) {
        const n = field ? field[j] * 2 - 1 + (p.type === 'paper' ? (R() - 0.5) * 0.6 : 0) : R() * 2 - 1;
        if (p.transparent) { const v = n > 0 ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = Math.abs(n) * 255 * amt; continue; }
        if (p.type === 'color') { d[i] = clamp(br + (R() * 2 - 1) * 255 * amt); d[i + 1] = clamp(bg + (R() * 2 - 1) * 255 * amt); d[i + 2] = clamp(bb + (R() * 2 - 1) * 255 * amt); }
        else { const v = n * 255 * amt * (p.type === 'smooth' ? 1.4 : 1); d[i] = clamp(br + v); d[i + 1] = clamp(bg + v); d[i + 2] = clamp(bb + v); }
        d[i + 3] = 255;
      }
      x.putImageData(img, 0, 0); return c;
    },
  },
  'background-generator': {
    needsImage: false, params: [...sizeOpts(), { k: 'style', type: 'select', label: 'Style', options: [['mesh', 'Mesh gradient'], ['linear', 'Linear gradient'], ['radial', 'Radial glow'], ['aurora', 'Aurora waves'], ['pattern', 'Dot pattern'], ['solid', 'Solid + grain']], dropdown: true },
      { k: 'colors', type: 'text', label: 'Colors', def: '#0f172a, #6b3cff, #ff2d95, #00c2ff', wide: true }, rng('angle', 'Angle', 0, 360, 135, '°', 1, (v) => v.style === 'linear'), rng('grain', 'Grain', 0, 40, 8, '%'), rng('blur', 'Softness', 10, 100, 60, '%', 1, (v) => v.style === 'mesh' || v.style === 'aurora'), rng('seed', 'Seed', 1, 999, 7, '', 1, (v) => v.style === 'mesh' || v.style === 'aurora'), fmtOut],
    out: (p) => p.fmt, quality: () => 0.92, fileName: (p) => `background-${dims(p).join('x')}.${{ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[p.fmt]}`, button: 'Download background',
    apply: (_, p, ctx) => {
      const { c, x, w, h, k } = surface(p, ctx); const cs = p.colors.split(/[,;\s]+/).filter((s) => parseColor(s)); if (!cs.length) throw new Error('Enter at least one valid color.'); const R = prng(p.seed * 104729);
      x.fillStyle = cs[0]; x.fillRect(0, 0, w, h);
      if (p.style === 'linear') { const a = (p.angle * Math.PI) / 180, L = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a)); const g = x.createLinearGradient(w / 2 - (Math.sin(a) * L) / 2, h / 2 + (Math.cos(a) * L) / 2, w / 2 + (Math.sin(a) * L) / 2, h / 2 - (Math.cos(a) * L) / 2); cs.forEach((col, i) => g.addColorStop(cs.length > 1 ? i / (cs.length - 1) : 0, col)); x.fillStyle = g; x.fillRect(0, 0, w, h); }
      else if (p.style === 'radial') { const g = x.createRadialGradient(w / 2, h * 0.35, 0, w / 2, h * 0.35, Math.hypot(w, h) * 0.6); cs.slice(1).concat(cs[0]).forEach((col, i, arr) => g.addColorStop(i / Math.max(1, arr.length - 1), col)); x.fillStyle = g; x.fillRect(0, 0, w, h); }
      else if (p.style === 'mesh') { x.filter = `blur(${(Math.max(w, h) * p.blur) / 600}px)`; for (let i = 0; i < Math.max(4, cs.length * 2); i++) { const col = cs[1 + (i % Math.max(1, cs.length - 1))] ?? cs[0]; const rx = R() * w, ry = R() * h, r = (0.25 + R() * 0.45) * Math.max(w, h); const g = x.createRadialGradient(rx, ry, 0, rx, ry, r); g.addColorStop(0, col); g.addColorStop(1, 'transparent'); x.globalAlpha = 0.85; x.fillStyle = g; x.fillRect(0, 0, w, h); } x.filter = 'none'; x.globalAlpha = 1; }
      else if (p.style === 'aurora') { x.filter = `blur(${(Math.max(w, h) * p.blur) / 500}px)`; x.globalCompositeOperation = 'lighter'; for (let i = 1; i < Math.max(2, cs.length); i++) { x.beginPath(); const y0 = h * (0.25 + R() * 0.5), amp = h * (0.1 + R() * 0.2), ph = R() * 6; x.moveTo(0, h); for (let a = 0; a <= w; a += w / 60) x.lineTo(a, y0 + Math.sin(a / w * Math.PI * 2 + ph) * amp); x.lineTo(w, h); x.closePath(); x.globalAlpha = 0.55; x.fillStyle = cs[i]; x.fill(); } x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.filter = 'none'; }
      else if (p.style === 'pattern') drawPattern(x, w, h, { kind: 'dots', bg: cs[0], fg: cs[1] ?? '#ffffff33', size: 28, weight: 12, stagger: true }, k);
      if (p.grain > 0) { const img = x.getImageData(0, 0, w, h); const d = img.data; const a = (p.grain / 100) * 90; for (let i = 0; i < d.length; i += 4) { const n = (R() - 0.5) * a; d[i] = clamp(d[i] + n); d[i + 1] = clamp(d[i + 1] + n); d[i + 2] = clamp(d[i + 2] + n); } x.putImageData(img, 0, 0); }
      return c;
    },
  },
  'pattern-generator': {
    needsImage: false, params: [{ k: 'kind', type: 'select', label: 'Pattern', options: PATTERNS, dropdown: true }, { k: 'fg', type: 'color', label: 'Pattern color', def: '#3554f5' }, { k: 'bg', type: 'color', label: 'Background', def: '#eef1ff' }, rng('size', 'Tile size', 8, 200, 40, 'px'), rng('weight', 'Weight', 4, 60, 18), rng('angle', 'Angle', 0, 180, 45, '°', 1, (v) => v.kind === 'stripes'), { k: 'stagger', type: 'check', label: 'Staggered rows', def: true }, ...sizeOpts('1920x1080'), fmtOut],
    out: (p) => p.fmt, fileName: (p) => `pattern-${p.kind}-${dims(p).join('x')}.${{ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[p.fmt]}`, button: 'Download pattern',
    apply: (_, p, ctx) => { const { c, x, w, h, k } = surface(p, ctx); drawPattern(x, w, h, p, k); return c; },
  },
};
