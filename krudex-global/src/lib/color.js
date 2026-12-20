// Color parsing and conversions (sRGB, HSL, HSV, CMYK, OKLab/OKLCH), contrast and harmonies.
import { rgb2hsl, hsl2rgb } from './imgfx.js';

export { rgb2hsl, hsl2rgb };
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** Parses any CSS color the browser understands (hex, rgb(), hsl(), oklch(), names…) to [r, g, b, a]. */
export function parseColor(s) {
  s = String(s ?? '').trim(); if (!s) return null;
  const hex = s.replace(/^#/, '');
  if (/^[0-9a-f]{3,8}$/i.test(hex) && [3, 4, 6, 8].includes(hex.length)) {
    const h = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
  }
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#010203'; x.fillStyle = s; const set = x.fillStyle;
  if (set === '#010203' && !/^#?010203$/i.test(s)) { x.fillStyle = '#030201'; x.fillStyle = s; if (x.fillStyle === '#030201') return null; }
  x.clearRect(0, 0, 1, 1); x.fillRect(0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2], +(d[3] / 255).toFixed(3)];
}
export const toHex = (r, g, b, a = 1) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('') + (a < 1 ? Math.round(a * 255).toString(16).padStart(2, '0') : '');
export function rgb2hsv(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [((h * 60) + 360) % 360, mx ? d / mx : 0, mx]; }
export function rgb2cmyk(r, g, b) { const k = 1 - Math.max(r, g, b) / 255; if (k >= 1) return [0, 0, 0, 1]; return [(1 - r / 255 - k) / (1 - k), (1 - g / 255 - k) / (1 - k), (1 - b / 255 - k) / (1 - k), k]; }
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const gam = (c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
export function rgb2oklab(r, g, b) {
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function oklab2rgb(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), gam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)].map((v) => Math.min(255, Math.max(0, v)));
}
export function rgb2oklch(r, g, b) { const [L, a, bb] = rgb2oklab(r, g, b); const C = Math.hypot(a, bb); let h = (Math.atan2(bb, a) * 180) / Math.PI; if (h < 0) h += 360; return [L, C, C < 1e-4 ? 0 : h]; }
export function oklch2rgb(L, C, h) { const r = (h * Math.PI) / 180; return oklab2rgb(L, C * Math.cos(r), C * Math.sin(r)); }
export function luminance(r, g, b) { return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); }
export function contrast(a, b) { const l1 = luminance(...a), l2 = luminance(...b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); }
export const readableOn = (rgb) => (luminance(...rgb) > 0.4 ? '#111111' : '#ffffff');
export function formats(r, g, b, a = 1) {
  const [h, s, l] = rgb2hsl(r, g, b); const [hv, sv, vv] = rgb2hsv(r, g, b); const [c, m, y, k] = rgb2cmyk(r, g, b); const [L, C, H] = rgb2oklch(r, g, b);
  const pc = (v) => `${Math.round(v * 100)}%`; const A = a < 1 ? ` / ${+a.toFixed(2)}` : '';
  return {
    HEX: toHex(r, g, b, a), RGB: a < 1 ? `rgb(${r} ${g} ${b}${A})` : `rgb(${r}, ${g}, ${b})`, HSL: `hsl(${Math.round(h * 360)}, ${pc(s)}, ${pc(l)}${A ? `, ${+a.toFixed(2)}` : ''})`.replace(', 1)', ')'),
    HSV: `hsv(${Math.round(hv)}, ${pc(sv)}, ${pc(vv)})`, CMYK: `cmyk(${pc(c)}, ${pc(m)}, ${pc(y)}, ${pc(k)})`, OKLCH: `oklch(${(L * 100).toFixed(1)}% ${C.toFixed(3)} ${H.toFixed(1)}${A})`,
  };
}
/** Hue rotations in OKLCH for perceptually even harmonies. */
export function harmony(rgb, kind) {
  const [L, C, H] = rgb2oklch(...rgb); const at = (dh, dl = 0, dc = 1) => oklch2rgb(clamp01(L + dl), C * dc, (H + dh + 360) % 360).map(Math.round);
  switch (kind) {
    case 'complementary': return [rgb, at(180)];
    case 'analogous': return [at(-60), at(-30), rgb, at(30), at(60)];
    case 'triadic': return [rgb, at(120), at(240)];
    case 'tetradic': return [rgb, at(90), at(180), at(270)];
    case 'split': return [rgb, at(150), at(210)];
    case 'monochrome': return [at(0, -0.3), at(0, -0.15), rgb, at(0, 0.12), at(0, 0.24, 0.6)];
    default: return [rgb];
  }
}
/** Tailwind-like 50…950 scale built in OKLCH. */
export function scale(rgb) {
  const [, C, H] = rgb2oklch(...rgb); const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]; const Ls = [0.97, 0.94, 0.88, 0.8, 0.71, 0.62, 0.53, 0.45, 0.37, 0.29, 0.21];
  return steps.map((s, i) => [s, oklch2rgb(Ls[i], C * (i < 2 ? 0.35 : i < 4 ? 0.75 : i > 9 ? 0.75 : 1), H).map(Math.round)]);
}
export function mix(a, b, t) { return a.map((v, i) => Math.round(v + (b[i] - v) * t)); }
