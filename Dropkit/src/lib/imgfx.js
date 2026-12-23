// Canvas pixel operations shared by the image tools. All functions return new canvases.
import { canvasOf, toBlob } from './util.js';

export const ctx2d = (c) => c.getContext('2d', { willReadFrequently: true });
export const clone = (src, w = src.width, h = src.height) => { const c = canvasOf(w, h); c.getContext('2d').drawImage(src, 0, 0, w, h); return c; };
export const hex2rgb = (h) => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map((x) => x + x).join(''); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Runs f(data, w, h) on a copy of src's pixels. */
export function px(src, f) {
  const c = clone(src); const x = ctx2d(c);
  const d = x.getImageData(0, 0, c.width, c.height); f(d.data, c.width, c.height, d); x.putImageData(d, 0, 0);
  return c;
}
/** Per-pixel map: f(r,g,b,a) => [r,g,b,(a)]. */
export const mapPx = (src, f) => px(src, (d) => { for (let i = 0; i < d.length; i += 4) { const o = f(d[i], d[i + 1], d[i + 2], d[i + 3], i); d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; if (o.length > 3) d[i + 3] = o[3]; } });
export const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** 3-pass box blur ≈ gaussian. radius in px. */
export function blur(src, radius) {
  const r = Math.round(radius); if (r < 1) return clone(src);
  return px(src, (d, w, h) => {
    const tmp = new Float32Array(d.length);
    const pass = (from, to, horiz) => {
      const len = horiz ? w : h, lines = horiz ? h : w;
      for (let l = 0; l < lines; l++) {
        for (let c = 0; c < 4; c++) {
          let acc = 0; const idx = (k) => (horiz ? (l * w + Math.min(len - 1, Math.max(0, k))) : (Math.min(len - 1, Math.max(0, k)) * w + l)) * 4 + c;
          for (let k = -r; k <= r; k++) acc += from[idx(k)];
          for (let k = 0; k < len; k++) { to[idx(k)] = acc / (2 * r + 1); acc += from[idx(k + r + 1)] - from[idx(k - r)]; }
        }
      }
    };
    const a = Float32Array.from(d);
    for (let i = 0; i < 3; i++) { pass(a, tmp, true); pass(tmp, a, false); }
    for (let i = 0; i < d.length; i++) d[i] = a[i];
  });
}
/** 3×3 (or n×n) convolution. */
export function convolve(src, k, { div, bias = 0, gray = false, alpha = false } = {}) {
  const n = Math.round(Math.sqrt(k.length)), half = (n - 1) / 2, sum = div ?? (k.reduce((a, b) => a + b, 0) || 1);
  const c = clone(src); const x = ctx2d(c); const w = c.width, h = c.height;
  const s = x.getImageData(0, 0, w, h).data; const out = x.createImageData(w, h); const o = out.data;
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) {
    let r = 0, g = 0, b = 0;
    for (let ky = 0; ky < n; ky++) for (let kx = 0; kx < n; kx++) {
      const sy = Math.min(h - 1, Math.max(0, y + ky - half)), sx = Math.min(w - 1, Math.max(0, xx + kx - half)); const i = (sy * w + sx) * 4, kv = k[ky * n + kx];
      if (gray) { const l = lum(s[i], s[i + 1], s[i + 2]) * kv; r += l; } else { r += s[i] * kv; g += s[i + 1] * kv; b += s[i + 2] * kv; }
    }
    const i = (y * w + xx) * 4;
    if (gray) { const v = clamp(r / sum + bias); o[i] = o[i + 1] = o[i + 2] = v; } else { o[i] = clamp(r / sum + bias); o[i + 1] = clamp(g / sum + bias); o[i + 2] = clamp(b / sum + bias); }
    o[i + 3] = alpha ? 255 : s[i + 3];
  }
  x.putImageData(out, 0, 0); return c;
}
export function sobel(src, { invert = false, color = false, strength = 1 } = {}) {
  const gx = convolve(src, [-1, 0, 1, -2, 0, 2, -1, 0, 1], { div: 1, gray: true, bias: 128 });
  const gy = convolve(src, [-1, -2, -1, 0, 0, 0, 1, 2, 1], { div: 1, gray: true, bias: 128 });
  const a = ctx2d(gx).getImageData(0, 0, gx.width, gx.height).data, b = ctx2d(gy).getImageData(0, 0, gy.width, gy.height).data;
  const orig = color ? ctx2d(clone(src)).getImageData(0, 0, src.width, src.height).data : null;
  return mapPx(src, (r, g, bb, al, i) => {
    let m = clamp(Math.hypot(a[i] - 128, b[i] - 128) * strength);
    if (invert) m = 255 - m;
    return color ? [orig[i] * m / 255, orig[i + 1] * m / 255, orig[i + 2] * m / 255] : [m, m, m];
  });
}
/** 4×5 color matrix (row-major, offsets in 0..255). */
export const colorMatrix = (src, m) => mapPx(src, (r, g, b, a) => [
  clamp(m[0] * r + m[1] * g + m[2] * b + m[3] * a + m[4]), clamp(m[5] * r + m[6] * g + m[7] * b + m[8] * a + m[9]), clamp(m[10] * r + m[11] * g + m[12] * b + m[13] * a + m[14]), clamp(m[15] * r + m[16] * g + m[17] * b + m[18] * a + m[19])]);

export function rgb2hsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; }
export function hsl2rgb(h, s, l) { if (!s) return [l * 255, l * 255, l * 255]; const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255]; }

/** Brightness/contrast/saturation/hue/etc. in one pass. Values: brightness/contrast/saturation in %, 100 = unchanged; hue in degrees. */
export function adjust(src, { brightness = 100, contrast = 100, saturation = 100, hue = 0, grayscale = 0, sepia = 0, invert = 0, gamma = 1, exposure = 0, warmth = 0 } = {}) {
  const bf = brightness / 100, cf = contrast / 100, sf = saturation / 100, gs = grayscale / 100, sp = sepia / 100, inv = invert / 100, ex = 2 ** exposure;
  const cos = Math.cos((hue * Math.PI) / 180), sin = Math.sin((hue * Math.PI) / 180);
  const H = [0.213 + cos * 0.787 - sin * 0.213, 0.715 - cos * 0.715 - sin * 0.715, 0.072 - cos * 0.072 + sin * 0.928, 0.213 - cos * 0.213 + sin * 0.143, 0.715 + cos * 0.285 + sin * 0.140, 0.072 - cos * 0.072 - sin * 0.283, 0.213 - cos * 0.213 - sin * 0.787, 0.715 - cos * 0.715 + sin * 0.715, 0.072 + cos * 0.928 + sin * 0.072];
  const lut = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) lut[i] = 255 * Math.pow(i / 255, 1 / gamma);
  return mapPx(src, (r, g, b) => {
    r *= bf * ex; g *= bf * ex; b *= bf * ex;
    r = (r - 128) * cf + 128; g = (g - 128) * cf + 128; b = (b - 128) * cf + 128;
    if (hue) { const R = r, G = g, B = b; r = H[0] * R + H[1] * G + H[2] * B; g = H[3] * R + H[4] * G + H[5] * B; b = H[6] * R + H[7] * G + H[8] * B; }
    if (sf !== 1) { const l = lum(r, g, b); r = l + (r - l) * sf; g = l + (g - l) * sf; b = l + (b - l) * sf; }
    if (warmth) { r += warmth; b -= warmth; }
    if (gs) { const l = lum(r, g, b); r += (l - r) * gs; g += (l - g) * gs; b += (l - b) * gs; }
    if (sp) { const R = r, G = g, B = b; r += (Math.min(255, 0.393 * R + 0.769 * G + 0.189 * B) - R) * sp; g += (Math.min(255, 0.349 * R + 0.686 * G + 0.168 * B) - G) * sp; b += (Math.min(255, 0.272 * R + 0.534 * G + 0.131 * B) - B) * sp; }
    if (inv) { r += (255 - 2 * r) * inv; g += (255 - 2 * g) * inv; b += (255 - 2 * b) * inv; }
    return gamma !== 1 ? [lut[clamp(r) | 0], lut[clamp(g) | 0], lut[clamp(b) | 0]] : [r, g, b];
  });
}
export function vignette(src, amount = 0.5, size = 0.6, color = '#000') {
  const c = clone(src), x = c.getContext('2d'), w = c.width, h = c.height, R = Math.hypot(w, h) / 2;
  const g = x.createRadialGradient(w / 2, h / 2, R * size * 0.6, w / 2, h / 2, R);
  const [r, gg, b] = hex2rgb(color);
  g.addColorStop(0, `rgba(${r},${gg},${b},0)`); g.addColorStop(1, `rgba(${r},${gg},${b},${amount})`);
  x.fillStyle = g; x.fillRect(0, 0, w, h); return c;
}
export const grain = (src, amount = 25, mono = true) => mapPx(src, (r, g, b) => { const n = (Math.random() - 0.5) * 2 * amount; return mono ? [r + n, g + n, b + n] : [r + n, g + (Math.random() - 0.5) * 2 * amount, b + (Math.random() - 0.5) * 2 * amount]; });
export function pixelate(src, size, region) {
  const c = clone(src), x = c.getContext('2d');
  const [rx, ry, rw, rh] = region ? [region.x * c.width, region.y * c.height, region.w * c.width, region.h * c.height].map(Math.round) : [0, 0, c.width, c.height];
  const s = Math.max(1, Math.round(size)), sw = Math.max(1, Math.ceil(rw / s)), sh = Math.max(1, Math.ceil(rh / s));
  const small = canvasOf(sw, sh); small.getContext('2d').drawImage(src, rx, ry, rw, rh, 0, 0, sw, sh);
  x.imageSmoothingEnabled = false; x.clearRect(rx, ry, rw, rh); x.drawImage(small, 0, 0, sw, sh, rx, ry, sw * s, sh * s);
  if (region) { /* keep pixels outside region exact */ const o = clone(src); const ox = o.getContext('2d'); ox.drawImage(c, rx, ry, rw, rh, rx, ry, rw, rh); return o; }
  return c;
}
/** Median-cut palette extraction. Returns [[r,g,b,count], …]. */
export function palette(src, n = 8) {
  const s = Math.min(1, 200 / Math.max(src.width, src.height)); const c = clone(src, Math.max(1, Math.round(src.width * s)), Math.max(1, Math.round(src.height * s)));
  const d = ctx2d(c).getImageData(0, 0, c.width, c.height).data; const pxs = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 125) pxs.push([d[i], d[i + 1], d[i + 2]]);
  if (!pxs.length) return [];
  let boxes = [pxs];
  while (boxes.length < n) {
    let bi = -1, best = -1, ch = 0;
    boxes.forEach((b, i) => { if (b.length < 2) return; for (let k = 0; k < 3; k++) { let mn = 255, mx = 0; for (const p of b) { if (p[k] < mn) mn = p[k]; if (p[k] > mx) mx = p[k]; } if ((mx - mn) * Math.log(b.length + 1) > best) { best = (mx - mn) * Math.log(b.length + 1); bi = i; ch = k; } } });
    if (bi < 0 || best <= 0) break;
    const b = boxes[bi].sort((p, q) => p[ch] - q[ch]); const mid = b.length >> 1;
    boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
  }
  return boxes.map((b) => { const m = [0, 0, 0]; b.forEach((p) => { m[0] += p[0]; m[1] += p[1]; m[2] += p[2]; }); return [...m.map((v) => Math.round(v / b.length)), b.length]; }).sort((a, b) => b[3] - a[3]);
}
export const rgbHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
/** Nearest-color quantize to a palette. Optional Floyd–Steinberg dithering. */
export function quantize(src, pal, dither = false) {
  return px(src, (d, w, h) => {
    const err = dither ? new Float32Array(w * h * 3) : null;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, e = (y * w + x) * 3;
      const r = d[i] + (err ? err[e] : 0), g = d[i + 1] + (err ? err[e + 1] : 0), b = d[i + 2] + (err ? err[e + 2] : 0);
      let best = pal[0], bd = Infinity; for (const p of pal) { const dd = (p[0] - r) ** 2 * 0.3 + (p[1] - g) ** 2 * 0.59 + (p[2] - b) ** 2 * 0.11; if (dd < bd) { bd = dd; best = p; } }
      d[i] = best[0]; d[i + 1] = best[1]; d[i + 2] = best[2];
      if (err) { const er = [r - best[0], g - best[1], b - best[2]]; const push = (xx, yy, f) => { if (xx < 0 || xx >= w || yy >= h) return; const k = (yy * w + xx) * 3; err[k] += er[0] * f; err[k + 1] += er[1] * f; err[k + 2] += er[2] * f; }; push(x + 1, y, 7 / 16); push(x - 1, y + 1, 3 / 16); push(x, y + 1, 5 / 16); push(x + 1, y + 1, 1 / 16); }
    }
  });
}
/** Flood-fills from the borders removing pixels close to the edge colors. */
export function removeBackground(src, { tolerance = 30, feather = 1, color } = {}) {
  return px(src, (d, w, h) => {
    const seen = new Uint8Array(w * h);
    let ref;
    if (color) ref = [hex2rgb(color)];
    else { const corners = [0, w - 1, (h - 1) * w, h * w - 1].map((k) => [d[k * 4], d[k * 4 + 1], d[k * 4 + 2]]); ref = corners; }
    const tol = (tolerance / 100) * 441;
    const close = (k) => ref.some((c) => Math.hypot(d[k * 4] - c[0], d[k * 4 + 1] - c[1], d[k * 4 + 2] - c[2]) <= tol);
    const stack2 = new Int32Array(w * h); let sp = 0;
    const visit = (k) => { if (!seen[k] && close(k)) { seen[k] = 1; stack2[sp++] = k; } };
    for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x); } for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
    while (sp) { const k = stack2[--sp]; d[k * 4 + 3] = 0; const x = k % w; if (x > 0) visit(k - 1); if (x < w - 1) visit(k + 1); if (k >= w) visit(k - w); if (k < w * (h - 1)) visit(k + w); }
    if (feather > 0) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x; if (seen[k]) continue; const n = seen[k - 1] + seen[k + 1] + seen[k - w] + seen[k + w]; if (n) d[k * 4 + 3] = Math.round(d[k * 4 + 3] * (1 - n / (4 + feather * 2))); }
  });
}
/** Crops away fully transparent (or near-`color`) borders. */
export function autoTrim(src, pad = 0) {
  const d = ctx2d(src).getImageData(0, 0, src.width, src.height).data; let x0 = src.width, y0 = src.height, x1 = -1, y1 = -1;
  for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) if (d[(y * src.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return src;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(src.width - 1, x1 + pad); y1 = Math.min(src.height - 1, y1 + pad);
  const c = canvasOf(x1 - x0 + 1, y1 - y0 + 1); c.getContext('2d').drawImage(src, -x0, -y0); return c;
}
export function roundRect(x, X, Y, W, H, r) { W = Math.max(0, W); H = Math.max(0, H); r = Math.max(0, Math.min(r, W / 2, H / 2)); x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath(); }
/** Draws wrapped text centered at (cx, y). Returns the total height. */
export function wrapText(x, text, cx, y, maxW, lineH, { measureOnly = false, align = 'center' } = {}) {
  const lines = []; for (const para of String(text).split('\n')) { let cur = ''; for (const w of para.split(' ')) { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; } lines.push(cur); }
  if (!measureOnly) lines.forEach((l, i) => { x.textAlign = align; x.strokeText && x.lineWidth > 0 && x.strokeText(l, cx, y + i * lineH); x.fillText(l, cx, y + i * lineH); });
  return lines.length * lineH;
}
/* ---------- encoders ---------- */
/** ICO with PNG-compressed entries (Vista+). sizes ≤ 256. */
export async function encodeIco(src, sizes = [16, 32, 48]) {
  const pngs = [];
  for (const s of sizes) { const c = canvasOf(s, s); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; const k = Math.min(s / src.width, s / src.height); x.drawImage(src, (s - src.width * k) / 2, (s - src.height * k) / 2, src.width * k, src.height * k); pngs.push(new Uint8Array(await (await toBlob(c, 'image/png')).arrayBuffer())); }
  const head = 6 + 16 * sizes.length, total = head + pngs.reduce((a, b) => a + b.length, 0);
  const buf = new Uint8Array(total), v = new DataView(buf.buffer);
  v.setUint16(2, 1, true); v.setUint16(4, sizes.length, true);
  let off = head;
  sizes.forEach((s, i) => { const e = 6 + 16 * i; buf[e] = s >= 256 ? 0 : s; buf[e + 1] = s >= 256 ? 0 : s; v.setUint16(e + 4, 1, true); v.setUint16(e + 6, 32, true); v.setUint32(e + 8, pngs[i].length, true); v.setUint32(e + 12, off, true); buf.set(pngs[i], off); off += pngs[i].length; });
  return new Blob([buf], { type: 'image/x-icon' });
}
/** Animated GIF from canvases (all resized to the first frame's size). */
export async function encodeGif(frames, { delay = 500, loop = 0, colors = 256, dither = false } = {}) {
  const { GIFEncoder, quantize: q, applyPalette } = await import('gifenc');
  const w = frames[0].width, h = frames[0].height; const gif = GIFEncoder();
  for (const f of frames) {
    const c = f.width === w && f.height === h ? f : clone(f, w, h);
    let data = ctx2d(c).getImageData(0, 0, w, h).data;
    if (dither) data = ctx2d(quantize(c, q(data, colors).map((p) => p.slice(0, 3)), true)).getImageData(0, 0, w, h).data;
    const pal = q(data, colors, { format: 'rgba4444' }); const idx = applyPalette(data, pal, 'rgba4444');
    gif.writeFrame(idx, w, h, { palette: pal, delay: Array.isArray(delay) ? delay.shift() : delay, repeat: loop, transparent: pal.some((p) => p[3] === 0), transparentIndex: Math.max(0, pal.findIndex((p) => p[3] === 0)) });
  }
  gif.finish(); return new Blob([gif.bytes()], { type: 'image/gif' });
}
/** Decodes all GIF frames into full canvases (handles disposal). */
export async function decodeGif(file) {
  const { parseGIF, decompressFrames } = await import('gifuct-js');
  let gif, frames;
  try { gif = parseGIF(await file.arrayBuffer()); frames = decompressFrames(gif, true); } catch { frames = []; }
  if (!frames.length) throw new Error('This file could not be read as a GIF.');
  const W = gif.lsd.width, H = gif.lsd.height; const full = canvasOf(W, H), fx = ctx2d(full); const out = [];
  let prev = null;
  for (const f of frames) {
    if (prev?.disposalType === 2) fx.clearRect(prev.dims.left, prev.dims.top, prev.dims.width, prev.dims.height);
    const backup = f.disposalType === 3 ? fx.getImageData(0, 0, W, H) : null;
    const patch = canvasOf(f.dims.width, f.dims.height); patch.getContext('2d').putImageData(new ImageData(f.patch, f.dims.width, f.dims.height), 0, 0);
    fx.drawImage(patch, f.dims.left, f.dims.top);
    out.push({ canvas: clone(full), delay: f.delay || 100 }); // milliseconds (gifuct-js already converts)
    if (backup) fx.putImageData(backup, 0, 0);
    prev = f;
  }
  return out;
}
