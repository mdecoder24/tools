// ImageFx-engine definitions for social images: templated makers, resizer, avatars, screenshot frames.
import { canvasOf } from '../../lib/util.js';
import { roundRect, wrapText, blur } from '../../lib/imgfx.js';

const FONT = '"Inter Variable", Inter, system-ui, sans-serif';
const rng = (k, label, min, max, def, suffix = '', step = 1, show) => ({ k, type: 'range', label, min, max, def, suffix, step, show });
const fmtOut = { k: 'fmt', type: 'select', label: 'Format', options: [['image/png', 'PNG'], ['image/jpeg', 'JPG'], ['image/webp', 'WebP']] };
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

/** Draws src covering (or containing) a box. */
function drawCover(x, src, X, Y, W, H, { contain = false, fx = 0.5, fy = 0.5 } = {}) {
  const k = contain ? Math.min(W / src.width, H / src.height) : Math.max(W / src.width, H / src.height); const w = src.width * k, h = src.height * k;
  x.drawImage(src, X + (W - w) * fx, Y + (H - h) * fy, w, h);
}
const PLATFORMS = {
  'ig-post': ['Instagram post', 1080, 1080], 'ig-portrait': ['Instagram portrait', 1080, 1350], 'ig-story': ['Instagram story / Reel', 1080, 1920], 'x-post': ['X post', 1600, 900], 'x-header': ['X header', 1500, 500],
  'li-post': ['LinkedIn post', 1200, 627], 'li-banner': ['LinkedIn banner', 1584, 396], 'fb-post': ['Facebook post', 1200, 630], 'fb-cover': ['Facebook cover', 1640, 624], 'yt-thumb': ['YouTube thumbnail', 1280, 720],
  'yt-banner': ['YouTube banner', 2560, 1440], 'og': ['Open Graph', 1200, 630], 'pin': ['Pinterest pin', 1000, 1500], 'tiktok': ['TikTok', 1080, 1920], 'square': ['Square', 1080, 1080],
};
/** Safe-area guides drawn on previews only. */
const GUIDES = {
  'ig-story': (x, W, H) => { band(x, 0, 0, W, 250 * H / 1920); band(x, 0, H - 340 * H / 1920, W, 340 * H / 1920); label(x, 'Keep text out of the shaded areas (UI overlays)', 12, 250 * H / 1920 + 20); },
  'tiktok': (x, W, H) => { band(x, 0, 0, W, 160 * H / 1920); band(x, 0, H - 480 * H / 1920, W, 480 * H / 1920); band(x, W - 140 * W / 1080, 0, 140 * W / 1080, H); },
  'x-header': (x, W, H) => { x.save(); x.strokeStyle = '#ffffffcc'; x.setLineDash([8, 6]); x.lineWidth = 3; x.beginPath(); x.arc(W * 0.1, H * 1.02, H * 0.42, 0, Math.PI * 2); x.stroke(); x.restore(); label(x, 'Profile photo overlaps here', W * 0.02, H * 0.55); },
  'li-banner': (x, W, H) => { band(x, 0, H * 0.45, W * 0.28, H * 0.55); label(x, 'Profile photo area', W * 0.02, H * 0.52); },
  'yt-banner': (x, W, H) => { const sw = 1546 * W / 2560, sh = 423 * H / 1440; x.save(); x.strokeStyle = '#ffffffdd'; x.setLineDash([10, 8]); x.lineWidth = 4; x.strokeRect((W - sw) / 2, (H - sh) / 2, sw, sh); const dw = 2560 * W / 2560, dh = 423 * H / 1440; x.strokeStyle = '#ffd400aa'; x.strokeRect(0, (H - dh) / 2, dw, dh); x.restore(); label(x, 'Safe area for all devices (1546 × 423)', (W - sw) / 2 + 10, (H - sh) / 2 + 24); },
  'yt-thumb': (x, W, H) => { band(x, W - 190 * W / 1280, H - 70 * H / 720, 190 * W / 1280, 70 * H / 720); label(x, 'Timestamp', W - 175 * W / 1280, H - 30 * H / 720); },
  'fb-cover': (x, W, H) => { band(x, 0, H * 0.6, W * 0.25, H * 0.4); },
};
function band(x, X, Y, W, H) { x.save(); x.fillStyle = 'rgba(255, 60, 60, .22)'; x.fillRect(X, Y, W, H); x.strokeStyle = 'rgba(255,60,60,.7)'; x.setLineDash([6, 5]); x.strokeRect(X, Y, W, H); x.restore(); }
function label(x, t, X, Y) { x.save(); x.font = `600 ${Math.max(14, x.canvas.width / 70)}px ${FONT}`; x.fillStyle = '#fff'; x.shadowColor = '#000a'; x.shadowBlur = 4; x.textAlign = 'left'; x.fillText(t, X, Y); x.restore(); }

/* ---------- templated maker ---------- */
const makerParams = (d = {}) => [
  { k: 'title', type: 'textarea', label: 'Headline', def: d.title ?? 'Your big idea, in a few words', rows: 2, wide: true },
  { k: 'sub', type: 'text', label: 'Subtitle', def: d.sub ?? 'A short supporting line' }, { k: 'handle', type: 'text', label: 'Brand / handle / URL', def: d.handle ?? '@yourbrand' },
  { k: 'layout', type: 'select', label: 'Layout', options: [['center', 'Centered'], ['left', 'Left'], ['bottom', 'Bottom left'], ['top', 'Top left'], ['split', 'Photo right, text left']], def: d.layout ?? 'center', dropdown: true },
  { k: 'bg', type: 'select', label: 'Background', options: [['gradient', 'Gradient'], ['solid', 'Solid'], ['photo', 'Photo (add one above)']], def: 'gradient' },
  { k: 'c1', type: 'color', label: 'Color 1', def: d.c1 ?? '#6b3cff' }, { k: 'c2', type: 'color', label: 'Color 2', def: d.c2 ?? '#ff2d95', show: (v) => v.bg === 'gradient' },
  { k: 'ink', type: 'color', label: 'Text color', def: '#ffffff' }, { k: 'accent', type: 'color', label: 'Accent', def: d.accent ?? '#ffd400' },
  rng('scale', 'Text size', 50, 180, d.scale ?? 100, '%'), rng('dim', 'Photo darkening', 0, 90, 45, '%', 1, (v) => v.bg === 'photo' || v.layout === 'split'),
  { k: 'stroke', type: 'check', label: 'Text outline (thumbnail style)', def: !!d.stroke }, { k: 'guides', type: 'check', label: 'Show safe-area guides in preview', def: true }, fmtOut,
];
function renderMaker(src, p, ctx, key, sizeOverride) {
  const [, W0, H0] = PLATFORMS[key]; const [W1, H1] = sizeOverride ?? [W0, H0]; const k = ctx.preview ? Math.min(1, 900 / Math.max(W1, H1)) : 1; const W = Math.round(W1 * k), H = Math.round(H1 * k);
  const c = canvasOf(W, H); const x = c.getContext('2d'); const S = Math.min(W, H) / 1080 * (Math.max(W, H) / Math.min(W, H) > 2.2 ? 1.25 : 1); const split = p.layout === 'split' && src;
  // background
  if (p.bg === 'gradient' || (p.bg === 'photo' && !src)) { const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, p.c1); g.addColorStop(1, p.c2 || p.c1); x.fillStyle = g; } else x.fillStyle = p.c1;
  x.fillRect(0, 0, W, H);
  if (src && p.bg === 'photo' && !split) { drawCover(x, src, 0, 0, W, H); x.fillStyle = `rgba(0,0,0,${p.dim / 100})`; x.fillRect(0, 0, W, H); const g = x.createLinearGradient(0, H * 0.45, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${Math.min(0.8, p.dim / 100 + 0.2)})`); x.fillStyle = g; x.fillRect(0, 0, W, H); }
  if (split) { x.save(); roundRect(x, W * 0.52, H * 0.08, W * 0.42, H * 0.84, 28 * S); x.clip(); drawCover(x, src, W * 0.52, H * 0.08, W * 0.42, H * 0.84); x.restore(); }
  else if (p.bg !== 'photo') { x.save(); x.globalAlpha = 0.18; x.fillStyle = '#fff'; x.beginPath(); x.arc(W * 0.92, H * 0.1, Math.max(W, H) * 0.22, 0, 7); x.fill(); x.beginPath(); x.arc(W * 0.05, H * 0.95, Math.max(W, H) * 0.16, 0, 7); x.fill(); x.restore(); }
  // text
  const pad = Math.max(W, H) * 0.06; const area = split ? W * 0.46 - pad : W - pad * 2; const center = p.layout === 'center';
  const tSize = 92 * S * (p.scale / 100) * (Math.max(W, H) / Math.min(W, H) > 2.5 ? 0.8 : 1); const sSize = tSize * 0.38;
  x.font = `900 ${tSize}px ${FONT}`; x.textBaseline = 'top'; const tH = wrapText(x, p.title, 0, 0, area, tSize * 1.08, { measureOnly: true });
  x.font = `500 ${sSize}px ${FONT}`; const sH = p.sub ? wrapText(x, p.sub, 0, 0, area, sSize * 1.35, { measureOnly: true }) + sSize * 0.6 : 0;
  const block = tH + sH + sSize * 0.9; let y = p.layout === 'bottom' ? H - pad - block - sSize * 1.6 : p.layout === 'top' ? pad + sSize * 1.2 : (H - block) / 2;
  const X = center ? W / 2 : pad; const align = center ? 'center' : 'left';
  x.fillStyle = p.accent; if (!center) x.fillRect(X, y - sSize * 0.9, tSize * 1.1, Math.max(4, tSize * 0.09)); else x.fillRect(W / 2 - tSize * 0.55, y - sSize * 0.9, tSize * 1.1, Math.max(4, tSize * 0.09));
  x.font = `900 ${tSize}px ${FONT}`; x.fillStyle = p.ink; x.lineJoin = 'round';
  if (p.stroke) { x.lineWidth = tSize * 0.14; x.strokeStyle = '#000'; } else { x.lineWidth = 0; x.shadowColor = 'rgba(0,0,0,.25)'; x.shadowBlur = tSize * 0.15; x.shadowOffsetY = tSize * 0.04; }
  wrapText(x, p.title, X, y, area, tSize * 1.08, { align }); x.shadowColor = 'transparent'; x.lineWidth = 0; y += tH + sSize * 0.6;
  if (p.sub) { x.font = `500 ${sSize}px ${FONT}`; x.globalAlpha = 0.9; wrapText(x, p.sub, X, y, area, sSize * 1.35, { align }); x.globalAlpha = 1; }
  if (p.handle) { x.font = `700 ${sSize * 0.85}px ${FONT}`; x.fillStyle = p.ink; x.globalAlpha = 0.85; x.textAlign = center ? 'center' : 'left'; x.textBaseline = 'bottom'; x.fillText(p.handle, center ? W / 2 : pad, H - pad * 0.7); x.globalAlpha = 1; }
  if (ctx.preview && p.guides && GUIDES[key]) GUIDES[key](x, W, H);
  return c;
}
const maker = (key, d = {}) => ({
  optionalImage: true, single: true, hint: 'Optional photo for the background · processed on this device',
  params: d.platformPick ? [{ k: 'plat', type: 'select', label: 'Platform', options: Object.entries(PLATFORMS).map(([k2, v]) => [k2, `${v[0]} · ${v[1]}×${v[2]}`]), def: key, dropdown: true }, ...makerParams(d)] : makerParams(d),
  out: (p) => p.fmt, quality: () => 0.93,
  fileName: (p) => { const kk = d.platformPick ? p.plat : key; const [, w, h] = PLATFORMS[kk]; return `${kk}-${w}x${h}.${EXT[p.fmt]}`; },
  apply: (src, p, ctx) => renderMaker(src, { ...p, bg: src && p.bg === 'gradient' && d.autoPhoto !== false ? 'photo' : p.bg }, ctx, d.platformPick ? p.plat : key),
  button: 'Download image',
});

/* ---------- resizer ---------- */
function resizeTo(src, p, ctx) {
  const [, W1, H1] = p.plat === 'custom' ? ['', +p.w || 1080, +p.h || 1080] : PLATFORMS[p.plat]; const k = ctx.preview ? Math.min(1, 900 / Math.max(W1, H1)) : 1; const W = Math.round(W1 * k), H = Math.round(H1 * k);
  const c = canvasOf(W, H); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
  if (p.fit === 'cover') drawCover(x, src, 0, 0, W, H, { fx: p.fx / 100, fy: p.fy / 100 });
  else { if (p.fit === 'blur') { drawCover(x, src, 0, 0, W, H); const small = canvasOf(Math.max(1, W / 8), Math.max(1, H / 8)); small.getContext('2d').drawImage(c, 0, 0, small.width, small.height); const b = blur(small, 4); x.drawImage(b, 0, 0, W, H); x.fillStyle = 'rgba(0,0,0,.15)'; x.fillRect(0, 0, W, H); } else { x.fillStyle = p.bg; x.fillRect(0, 0, W, H); }
    const pad = Math.min(W, H) * (p.pad / 100); drawCover(x, src, pad, pad, W - pad * 2, H - pad * 2, { contain: true }); }
  if (ctx.preview && p.guides && GUIDES[p.plat]) GUIDES[p.plat](x, W, H);
  return c;
}

/* ---------- avatars ---------- */
function avatar(src, p, ctx) {
  const S = ctx.preview ? Math.min(+p.size, 600) : +p.size; const c = canvasOf(S, S); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
  const side = Math.min(src.width, src.height); const ring = (p.ring / 100) * S * 0.12; const inner = S - ring * 2 - (p.gap ? ring * 0.6 : 0) * 2;
  x.save(); if (p.shape === 'circle') { x.beginPath(); x.arc(S / 2, S / 2, S / 2, 0, 7); x.clip(); } else if (p.shape === 'rounded') { roundRect(x, 0, 0, S, S, S * 0.22); x.clip(); }
  if (ring > 0) { const g = x.createLinearGradient(0, 0, S, S); g.addColorStop(0, p.r1); g.addColorStop(1, p.r2); x.fillStyle = g; x.fillRect(0, 0, S, S); if (p.gap) { x.fillStyle = p.bgc; if (p.shape === 'circle') { x.beginPath(); x.arc(S / 2, S / 2, S / 2 - ring, 0, 7); x.fill(); } else { roundRect(x, ring, ring, S - ring * 2, S - ring * 2, p.shape === 'rounded' ? S * 0.18 : 0); x.fill(); } } }
  else { x.fillStyle = p.bgc; x.fillRect(0, 0, S, S); }
  const o = (S - inner) / 2; x.save(); if (p.shape === 'circle') { x.beginPath(); x.arc(S / 2, S / 2, inner / 2, 0, 7); x.clip(); } else if (p.shape === 'rounded') { roundRect(x, o, o, inner, inner, inner * 0.2); x.clip(); }
  const zoom = p.zoom / 100; const zs = side / zoom; const zx = (src.width - zs) * (p.fx / 100), zy = (src.height - zs) * (p.fy / 100);
  x.drawImage(src, zx, zy, zs, zs, o, o, inner, inner); x.restore(); x.restore();
  return c;
}

/* ---------- screenshot frame ---------- */
function frame(src, p, ctx) {
  const pad = (p.pad / 100) * Math.max(src.width, src.height) * 0.35; const bar = p.chrome === 'none' ? 0 : Math.max(28, src.width * 0.035); const R = (p.radius / 100) * Math.min(src.width, src.height) * 0.08;
  const iw = src.width, ih = src.height + bar; let W = iw + pad * 2, H = ih + pad * 2;
  if (p.ratio !== 'auto') { const ar = +p.ratio; if (W / H > ar) H = W / ar; else W = H * ar; }
  const k = ctx.preview ? Math.min(1, 1100 / Math.max(W, H)) : 1; const c = canvasOf(W * k, H * k); const x = c.getContext('2d'); x.scale(k, k);
  if (p.bgType === 'gradient') { const a = (p.angle * Math.PI) / 180; const g = x.createLinearGradient(W / 2 - Math.cos(a) * W / 2, H / 2 - Math.sin(a) * H / 2, W / 2 + Math.cos(a) * W / 2, H / 2 + Math.sin(a) * H / 2); g.addColorStop(0, p.c1); g.addColorStop(1, p.c2); x.fillStyle = g; x.fillRect(0, 0, W, H); }
  else if (p.bgType === 'solid') { x.fillStyle = p.c1; x.fillRect(0, 0, W, H); }
  else if (p.bgType === 'blur') { drawCover(x, src, 0, 0, W, H); const s = canvasOf(Math.max(1, W * k / 10), Math.max(1, H * k / 10)); s.getContext('2d').drawImage(c, 0, 0, s.width, s.height); x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(blur(s, 3), 0, 0, c.width, c.height); x.scale(k, k); }
  const X = (W - iw) / 2, Y = (H - ih) / 2;
  if (p.shadow > 0) { x.save(); x.shadowColor = `rgba(0,0,0,${0.15 + p.shadow / 250})`; x.shadowBlur = p.shadow * 1.4; x.shadowOffsetY = p.shadow * 0.5; roundRect(x, X, Y, iw, ih, R); x.fillStyle = '#fff'; x.fill(); x.restore(); }
  x.save(); roundRect(x, X, Y, iw, ih, R); x.clip();
  if (bar) { x.fillStyle = p.chrome === 'dark' ? '#2a2b30' : '#eceef2'; x.fillRect(X, Y, iw, bar); const d = bar * 0.22; ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => { x.fillStyle = col; x.beginPath(); x.arc(X + bar * 0.6 + i * d * 3, Y + bar / 2, d, 0, 7); x.fill(); });
    if (p.url) { x.fillStyle = p.chrome === 'dark' ? '#3b3c42' : '#ffffff'; const uw = Math.min(iw * 0.5, iw - bar * 4); roundRect(x, X + (iw - uw) / 2, Y + bar * 0.2, uw, bar * 0.6, bar * 0.3); x.fill(); x.fillStyle = p.chrome === 'dark' ? '#c9cbd2' : '#555a66'; x.font = `500 ${bar * 0.34}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(p.url, X + iw / 2, Y + bar / 2); } }
  x.drawImage(src, X, Y + bar); x.restore();
  if (p.caption) { x.font = `700 ${Math.max(18, W * 0.028)}px ${FONT}`; x.fillStyle = p.captionColor; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(p.caption, W / 2, Y / 2); }
  return c;
}

export const defs = {
  'social-image-maker': maker('ig-post', { platformPick: true }),
  'instagram-post-image': maker('ig-post', { title: 'Five habits that changed my mornings', c1: '#ff7a00', c2: '#ff2d95' }),
  'instagram-story-image': maker('ig-story', { title: 'New drop\nthis Friday', layout: 'center', scale: 120, c1: '#111827', c2: '#6b3cff' }),
  'x-post-image': maker('x-post', { title: 'We just shipped dark mode', layout: 'left', c1: '#0f172a', c2: '#1d4ed8' }),
  'x-header-image': maker('x-header', { title: 'Building tools people love', sub: 'Design · Code · Writing', layout: 'left', scale: 70, c1: '#111827', c2: '#0ea5e9' }),
  'linkedin-post-image': maker('li-post', { title: '3 lessons from scaling our team to 50', layout: 'left', c1: '#0a66c2', c2: '#004182' }),
  'linkedin-banner-image': maker('li-banner', { title: 'Product designer · Speaker', sub: 'Helping teams ship calmer software', layout: 'left', scale: 70, c1: '#0f172a', c2: '#0a66c2' }),
  'youtube-thumbnail-image': maker('yt-thumb', { title: 'I TRIED IT FOR 30 DAYS', sub: '', handle: '', layout: 'left', scale: 140, stroke: true, c1: '#ff0033', c2: '#ff7a00' }),
  'youtube-banner-image': maker('yt-banner', { title: 'Weekly videos on design & code', sub: 'New uploads every Tuesday', scale: 60, c1: '#111827', c2: '#ff0033' }),
  'og-image-maker': maker('og', { title: 'How we cut our build time in half', sub: 'Engineering blog', handle: 'example.com', layout: 'left', c1: '#0f172a', c2: '#3554f5' }),
  'social-image-resizer': {
    single: false, params: [{ k: 'plat', type: 'select', label: 'Platform size', options: [...Object.entries(PLATFORMS).map(([k, v]) => [k, `${v[0]} · ${v[1]}×${v[2]}`]), ['custom', 'Custom…']], def: 'ig-post', dropdown: true },
      { k: 'w', type: 'number', label: 'Width', def: 1080, show: (v) => v.plat === 'custom' }, { k: 'h', type: 'number', label: 'Height', def: 1080, show: (v) => v.plat === 'custom' },
      { k: 'fit', type: 'select', label: 'Fit', options: [['cover', 'Fill & crop'], ['blur', 'Fit with blurred background'], ['contain', 'Fit with solid color']] }, { k: 'bg', type: 'color', label: 'Padding color', def: '#ffffff', show: (v) => v.fit === 'contain' },
      rng('pad', 'Inner margin', 0, 25, 0, '%', 1, (v) => v.fit !== 'cover'), rng('fx', 'Focus left ↔ right', 0, 100, 50, '%', 1, (v) => v.fit === 'cover'), rng('fy', 'Focus top ↕ bottom', 0, 100, 50, '%', 1, (v) => v.fit === 'cover'), { k: 'guides', type: 'check', label: 'Safe-area guides in preview', def: true }, fmtOut],
    out: (p) => p.fmt, quality: () => 0.92, suffix: '', fileName: (p, f) => `${(f?.name ?? 'image').replace(/\.[^.]+$/, '')}-${p.plat}.${EXT[p.fmt]}`, apply: resizeTo,
  },
  'profile-picture-maker': {
    single: true,
    params: [{ k: 'shape', type: 'select', label: 'Shape', options: [['circle', 'Circle'], ['rounded', 'Rounded'], ['square', 'Square']] }, { k: 'size', type: 'select', label: 'Size', options: [['400', '400 px'], ['800', '800 px'], ['1024', '1024 px'], ['2048', '2048 px']], def: '800' },
      rng('zoom', 'Zoom', 100, 300, 100, '%'), rng('fx', 'Position left ↔ right', 0, 100, 50, '%'), rng('fy', 'Position top ↕ bottom', 0, 100, 30, '%'), rng('ring', 'Ring', 0, 100, 0, '%'), { k: 'r1', type: 'color', label: 'Ring color 1', def: '#ff7a00', show: (v) => v.ring > 0 }, { k: 'r2', type: 'color', label: 'Ring color 2', def: '#ff2d95', show: (v) => v.ring > 0 }, { k: 'gap', type: 'check', label: 'Gap inside ring', def: true, show: (v) => v.ring > 0 }, { k: 'bgc', type: 'color', label: 'Background', def: '#ffffff' }],
    out: 'image/png', suffix: '-avatar', apply: avatar,
  },
  'screenshot-studio': {
    params: [{ k: 'bgType', type: 'select', label: 'Background', options: [['gradient', 'Gradient'], ['solid', 'Solid'], ['blur', 'Blurred screenshot'], ['none', 'Transparent']] }, { k: 'c1', type: 'color', label: 'Color 1', def: '#6b3cff', show: (v) => v.bgType === 'gradient' || v.bgType === 'solid' }, { k: 'c2', type: 'color', label: 'Color 2', def: '#ff7a00', show: (v) => v.bgType === 'gradient' }, rng('angle', 'Angle', 0, 360, 45, '°', 1, (v) => v.bgType === 'gradient'),
      rng('pad', 'Padding', 0, 100, 30, '%'), rng('radius', 'Corner radius', 0, 100, 40, '%'), rng('shadow', 'Shadow', 0, 100, 50), { k: 'chrome', type: 'select', label: 'Window', options: [['light', 'macOS light'], ['dark', 'macOS dark'], ['none', 'None']] }, { k: 'url', type: 'text', label: 'Address bar text', def: '', placeholder: 'e.g. krudex.app', show: (v) => v.chrome !== 'none' },
      { k: 'ratio', type: 'select', label: 'Canvas ratio', options: [['auto', 'Auto'], ['1.7778', '16:9'], ['1', '1:1'], ['1.3333', '4:3'], ['0.8', '4:5'], ['0.5625', '9:16']], dropdown: true }, { k: 'caption', type: 'text', label: 'Caption above', def: '' }, { k: 'captionColor', type: 'color', label: 'Caption color', def: '#ffffff', show: (v) => !!v.caption }, fmtOut],
    out: (p) => p.fmt, quality: () => 0.95, suffix: '-framed', apply: frame,
  },
};
