// Transform-engine definitions for image inspection tools (file in → report out).
import { loadImg, canvasOf, fmtBytes, escHtml } from '../../lib/util.js';
import { palette, rgbHex, ctx2d, lum } from '../../lib/imgfx.js';

const isImg = (f) => f.type.startsWith('image/') || /\.(svg|avif|heic|heif|bmp|ico|tiff?)$/i.test(f.name);
const img1 = { in: 'file', accept: 'image/*', acceptFn: isImg, hint: 'Any image · read on this device' };
const imgN = { in: 'files', accept: 'image/*', acceptFn: isImg, hint: 'One or more images · read on this device' };
async function canvasFrom(f, max) { const im = await loadImg(f); const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height; const k = max ? Math.min(1, max / Math.max(w, h)) : 1; const c = canvasOf(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return { c, w, h, im }; }
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const ratio = (w, h) => { const g = gcd(w, h); return `${w / g}:${h / g}`; };
const fmtVal = (v) => (v instanceof Date ? v.toLocaleString() : Array.isArray(v) || ArrayBuffer.isView(v) ? (v.length > 16 ? `[${v.length} values]` : Array.from(v).join(', ')) : typeof v === 'number' ? +v.toFixed(6) : v && typeof v === 'object' ? JSON.stringify(v).slice(0, 200) : String(v));
async function readExif(f) {
  const exifr = (await import('exifr')).default;
  try { return (await exifr.parse(f, { tiff: true, exif: true, gps: true, xmp: true, iptc: true, icc: true, interop: true, ifd1: false, mergeOutput: true, translateValues: true, reviveValues: true })) ?? {}; } catch { return {}; }
}
const KEY = ['Make', 'Model', 'LensModel', 'DateTimeOriginal', 'ExposureTime', 'FNumber', 'ISO', 'FocalLength', 'FocalLengthIn35mmFormat', 'Flash', 'WhiteBalance', 'ExposureProgram', 'MeteringMode', 'Orientation', 'Software', 'Artist', 'Copyright', 'ColorSpace', 'latitude', 'longitude', 'GPSAltitude'];
const fmtExp = (k, v) => (k === 'ExposureTime' && v < 1 ? `1/${Math.round(1 / v)} s` : k === 'FNumber' ? `ƒ/${v}` : k === 'FocalLength' ? `${v} mm` : fmtVal(v));
async function sniff(f) { const b = new Uint8Array(await f.slice(0, 16).arrayBuffer()); const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return h.startsWith('ffd8ff') ? 'JPEG' : h.startsWith('89504e47') ? 'PNG' : h.startsWith('47494638') ? 'GIF' : h.slice(16, 24) === '57454250' ? 'WebP' : h.slice(8, 24).includes('66747970617669') ? 'AVIF' : h.slice(8, 24).includes('6674797068656') ? 'HEIC' : h.startsWith('424d') ? 'BMP' : h.startsWith('00000100') ? 'ICO' : /^(49492a00|4d4d002a)/.test(h) ? 'TIFF' : /<svg|<\?xml/i.test(new TextDecoder().decode(b)) ? 'SVG' : f.type || 'Unknown'; }

export const defs = {
  'image-metadata': {
    ...img1,
    fn: async (f) => {
      const [ex, kind] = await Promise.all([readExif(f), sniff(f)]); let dims = null; try { const { w, h } = await canvasFrom(f, 64); dims = [w, h]; } catch { /* undecodable */ }
      const all = Object.entries(ex).filter(([, v]) => v != null && v !== '');
      const gps = ex.latitude != null ? `${ex.latitude.toFixed(6)}, ${ex.longitude.toFixed(6)}` : null;
      return { stats: [['Format', kind], ['Size', fmtBytes(f.size)], ['Dimensions', dims ? `${dims[0]} × ${dims[1]}` : '—'], ['Metadata fields', all.length]],
        note: gps ? `⚠ This photo contains GPS location (${gps}). Remove it with Remove Metadata before sharing.` : all.length ? null : 'No EXIF/XMP/IPTC metadata found.',
        rows: KEY.filter((k) => ex[k] != null).map((k) => [k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()), fmtExp(k, ex[k])]), rowsTitle: 'Highlights',
        table: all.length ? { title: 'All metadata', head: ['Tag', 'Value'], rows: all.map(([k, v]) => [k, fmtVal(v)]) } : null,
        text: all.length ? JSON.stringify(Object.fromEntries(all.map(([k, v]) => [k, v instanceof Date ? v.toISOString() : ArrayBuffer.isView(v) ? `[${v.length} bytes]` : v])), null, 2) : null, label: 'JSON', downloadName: 'metadata.json' };
    },
  },
  'image-dimensions': {
    ...imgN,
    fn: async (files) => { const rows = []; for (const f of files) { try { const { w, h } = await canvasFrom(f, 8); rows.push([f.name, `${w} × ${h}`, ratio(w, h), `${((w * h) / 1e6).toFixed(2)} MP`, w > h ? 'Landscape' : w < h ? 'Portrait' : 'Square', fmtBytes(f.size), `${f.type.replace('image/', '') || '?'}`]); } catch { rows.push([f.name, 'Unreadable', '', '', '', fmtBytes(f.size), f.type]); } }
      return { table: { head: ['File', 'Pixels', 'Ratio', 'Megapixels', 'Orientation', 'Size', 'Type'], rows }, text: rows.map((r) => `${r[0]}\t${r[1]}`).join('\n'), label: 'Copyable list' }; },
  },
  'color-extractor': {
    ...img1, opts: [{ k: 'n', type: 'range', label: 'Colors', min: 2, max: 16, def: 8 }],
    fn: async (f, o) => { const { c } = await canvasFrom(f, 400); const pal = palette(c, o.n); const tot = pal.reduce((a, p) => a + p[3], 0);
      const sw = pal.map(([r, g, b, n]) => { const hx = rgbHex(r, g, b); return `<div style="display:flex;align-items:center;gap:12px;margin:6px 0"><div style="width:64px;height:40px;border-radius:8px;background:${hx};border:1px solid #0002"></div><code>${hx}</code><code>rgb(${r}, ${g}, ${b})</code><span style="opacity:.7">${((n / tot) * 100).toFixed(1)}%</span></div>`; }).join('');
      return { html: sw, text: pal.map(([r, g, b]) => rgbHex(r, g, b)).join('\n'), label: 'HEX codes', rows: [['CSS variables', pal.map(([r, g, b], i) => `--color-${i + 1}: ${rgbHex(r, g, b)};`).join(' ')]] }; },
  },
  'image-palette': {
    ...img1, opts: [{ k: 'n', type: 'range', label: 'Colors', min: 3, max: 12, def: 6 }, { k: 'sort', type: 'select', label: 'Order', options: [['freq', 'Most common'], ['light', 'Dark → light'], ['hue', 'Hue']] }],
    fn: async (f, o) => { const { c } = await canvasFrom(f, 400); let pal = palette(c, o.n).map(([r, g, b, n]) => ({ r, g, b, n, hex: rgbHex(r, g, b) }));
      if (o.sort === 'light') pal.sort((a, b) => lum(a.r, a.g, a.b) - lum(b.r, b.g, b.b)); if (o.sort === 'hue') pal.sort((a, b) => Math.atan2(Math.sqrt(3) * (a.g - a.b), 2 * a.r - a.g - a.b) - Math.atan2(Math.sqrt(3) * (b.g - b.b), 2 * b.r - b.g - b.b));
      const strip = `<div style="display:flex;height:120px;border-radius:12px;overflow:hidden;border:1px solid #0002">${pal.map((p) => `<div style="flex:1;background:${p.hex};display:flex;align-items:flex-end;justify-content:center;padding-bottom:8px"><code style="background:#fffd;color:#111;padding:2px 6px;border-radius:6px;font-size:12px">${p.hex}</code></div>`).join('')}</div>`;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${pal.length * 120}" height="160">${pal.map((p, i) => `<rect x="${i * 120}" y="0" width="120" height="120" fill="${p.hex}"/><text x="${i * 120 + 60}" y="145" font-family="monospace" font-size="14" text-anchor="middle">${p.hex}</text>`).join('')}</svg>`;
      return { html: strip, text: `:root {\n${pal.map((p, i) => `  --palette-${i + 1}: ${p.hex};`).join('\n')}\n}\n\n/* Tailwind */\ncolors: {\n${pal.map((p, i) => `  'palette-${i + 1}': '${p.hex}',`).join('\n')}\n}\n\n/* JSON */\n${JSON.stringify(pal.map((p) => p.hex))}`, label: 'CSS, Tailwind and JSON',
        downloads: [[new Blob([svg], { type: 'image/svg+xml' }), 'palette.svg', 'Download palette (SVG)']] }; },
  },
  'image-compare': {
    ...imgN, hint: 'Add the two images to compare', opts: [{ k: 'tol', type: 'range', label: 'Ignore differences below', min: 0, max: 100, def: 12 }, { k: 'mode', type: 'select', label: 'Show', options: [['diff', 'Differences highlighted'], ['side', 'Side by side'], ['overlay', '50% overlay']] }],
    fn: async (files, o) => {
      if (files.length < 2) return { note: 'Add a second image to compare.' };
      const A = await canvasFrom(files[0], 1600), B = await canvasFrom(files[1], 1600); const w = A.c.width, h = A.c.height;
      const bc = canvasOf(w, h); bc.getContext('2d').drawImage(B.c, 0, 0, w, h);
      const a = ctx2d(A.c).getImageData(0, 0, w, h), b = ctx2d(bc).getImageData(0, 0, w, h); const out = new ImageData(w, h); let diff = 0, total = 0;
      for (let i = 0; i < a.data.length; i += 4) { const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2])); total += d; const g = lum(a.data[i], a.data[i + 1], a.data[i + 2]) * 0.35 + 160;
        if (d > o.tol) { diff++; out.data[i] = 255; out.data[i + 1] = 40; out.data[i + 2] = 90; } else { out.data[i] = out.data[i + 1] = out.data[i + 2] = g; } out.data[i + 3] = 255; }
      let res = canvasOf(w, h); if (o.mode === 'diff') res.getContext('2d').putImageData(out, 0, 0);
      else if (o.mode === 'overlay') { const x = res.getContext('2d'); x.drawImage(A.c, 0, 0); x.globalAlpha = 0.5; x.drawImage(bc, 0, 0); }
      else { res = canvasOf(w * 2 + 12, h); const x = res.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, res.width, h); x.drawImage(A.c, 0, 0); x.drawImage(bc, w + 12, 0); }
      const blob = await new Promise((r) => res.toBlob(r, 'image/png')); const pctDiff = (diff / (w * h)) * 100;
      return { stats: [['Pixels different', `${pctDiff.toFixed(2)}%`], ['Similarity', `${(100 - (total / (w * h * 255)) * 100).toFixed(2)}%`], ['Image A', `${A.w} × ${A.h}`], ['Image B', `${B.w} × ${B.h}`]],
        note: A.w !== B.w || A.h !== B.h ? 'The images have different sizes; B was scaled to A for comparison.' : pctDiff === 0 ? '✓ Pixel-identical (within tolerance).' : null, noteKind: pctDiff === 0 ? 'ok' : null, images: [{ name: `compare-${o.mode}.png`, blob }] };
    },
  },
  'image-viewer': {
    ...imgN, hint: 'Open images to view them full size (nothing is uploaded)',
    fn: async (files) => { const urls = files.map((f) => URL.createObjectURL(f)); const meta = []; for (const f of files) { try { const { w, h } = await canvasFrom(f, 4); meta.push(`${w} × ${h}`); } catch { meta.push('?'); } }
      return { html: files.map((f, i) => `<figure style="margin:0 0 18px"><a href="${urls[i]}" target="_blank" rel="noopener"><img src="${urls[i]}" alt="" style="max-width:100%;max-height:80vh;display:block;margin:auto;background:repeating-conic-gradient(#0000000d 0 25%,transparent 0 50%) 0 0/16px 16px;border-radius:8px"></a><figcaption style="text-align:center;font-size:13px;opacity:.75;margin-top:6px">${escHtml(f.name)} · ${meta[i]} · ${fmtBytes(f.size)} · click to open at 100%</figcaption></figure>`).join('') }; },
  },
  'image-to-ascii': {
    ...img1, opts: [{ k: 'w', type: 'range', label: 'Characters wide', min: 20, max: 240, def: 100 }, { k: 'set', type: 'select', label: 'Characters', options: [['@%#*+=-:. ', 'Classic'], ['█▓▒░ ', 'Blocks'], ['$@B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\\|()1{}[]?-_+~<>i!lI;:,"^`\'. ', 'Detailed'], ['10 ', 'Binary']], dropdown: true }, { k: 'inv', type: 'check', label: 'Invert (for dark backgrounds)' }],
    fn: async (f, o) => { const { c: src } = await canvasFrom(f, 1000); const W = o.w, H = Math.max(1, Math.round((W * src.height) / src.width / 2)); const c = canvasOf(W, H), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(src, 0, 0, W, H);
      const d = x.getImageData(0, 0, W, H).data; const chars = o.set; let out = '';
      for (let y = 0; y < H; y++) { for (let i = 0; i < W; i++) { const k = (y * W + i) * 4; let v = lum(d[k], d[k + 1], d[k + 2]) / 255; if (o.inv) v = 1 - v; out += chars[Math.min(chars.length - 1, Math.floor(v * chars.length))]; } out += '\n'; }
      return { text: out, label: `${W} × ${H} characters`, downloadName: 'ascii-art.txt', html: `<pre style="font:9px/1 ui-monospace,Menlo,monospace;letter-spacing:0;overflow:auto;${o.inv ? 'background:#111;color:#eee;' : ''}padding:10px;border-radius:8px">${escHtml(out)}</pre>` }; },
  },
};
defs['exif-viewer'] = defs['image-metadata'];
