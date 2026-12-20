// Shared, framework-free helpers used by tool definitions and engines.

export const fmtBytes = (n) => {
  if (!Number.isFinite(n)) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (Math.abs(n) >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${i ? n.toFixed(n < 10 ? 2 : 1) : n} ${u[i]}`;
};
export const fmtNum = (n, d = 2) => (Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: d }) : '—');
export const money = (n, cur = 'USD') => {
  if (!Number.isFinite(n)) return '—';
  try { return n.toLocaleString(undefined, { style: 'currency', currency: cur }); } catch { return n.toFixed(2); }
};
export const pct = (n, d = 2) => (Number.isFinite(n) ? `${(n * 100).toFixed(d)}%` : '—');
export const baseName = (n) => n.replace(/\.[^.]+$/, '');
export const ext = (n) => (n.match(/\.([^.]+)$/)?.[1] ?? '').toLowerCase();

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function zipBlobs(items) {
  const { default: JSZip } = await import('jszip');
  const z = new JSZip();
  const seen = {};
  for (const { name, blob } of items) {
    const c = seen[name] || 0; seen[name] = c + 1;
    const dot = name.lastIndexOf('.');
    z.file(c ? (dot > 0 ? `${name.slice(0, dot)} (${c})${name.slice(dot)}` : `${name} (${c})`) : name, blob);
  }
  return z.generateAsync({ type: 'blob' });
}

/* ---------- CSV ---------- */
export function detectDelimiter(text) {
  const line = text.split(/\r?\n/).find((l) => l.trim()) ?? '';
  const cands = [',', ';', '\t', '|'];
  let best = ',', n = -1;
  for (const d of cands) { const c = line.split(d).length; if (c > n) { n = c; best = d; } }
  return best;
}
export function parseCSV(text, delim) {
  delim = delim || detectDelimiter(text);
  const rows = []; let row = [], f = '', q = false, i = 0;
  const errors = [];
  while (i < text.length) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"' && f === '') q = true;
    else if (c === delim) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(f); rows.push(row); row = []; f = '';
    } else f += c;
    i++;
  }
  if (q) errors.push('Unclosed quote at end of file');
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  while (rows.length && rows.at(-1).length === 1 && rows.at(-1)[0] === '') rows.pop();
  return Object.assign(rows, { delim, errors });
}
export function toCSV(rows, delim = ',', eol = '\n') {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return s.includes(delim) || s.includes('"') || /[\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(esc).join(delim)).join(eol);
}
export function csvObjects(text) {
  const rows = parseCSV(text);
  const head = rows[0] ?? [];
  return { head, rows: rows.slice(1), objects: rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])) ) };
}
export const isNum = (s) => s !== '' && s != null && !isNaN(+s) && isFinite(+s);

/* ---------- stats ---------- */
export function parseNumbers(s) {
  return (String(s).match(/-?\d+(?:[.,]\d+)?(?:e[+-]?\d+)?/gi) ?? []).map((x) => +x.replace(',', '.'));
}
export function stats(a) {
  const n = a.length;
  if (!n) return null;
  const s = [...a].sort((x, y) => x - y);
  const sum = a.reduce((x, y) => x + y, 0);
  const mean = sum / n;
  const q = (p) => { const i = (n - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
  const ss = a.reduce((x, y) => x + (y - mean) ** 2, 0);
  const freq = {}; a.forEach((x) => (freq[x] = (freq[x] || 0) + 1));
  const maxF = Math.max(...Object.values(freq));
  const mode = maxF > 1 ? Object.keys(freq).filter((k) => freq[k] === maxF).map(Number) : [];
  const iqr = q(0.75) - q(0.25);
  return {
    n, sum, mean, min: s[0], max: s[n - 1], range: s[n - 1] - s[0], median: q(0.5), q1: q(0.25), q3: q(0.75), iqr, q,
    varP: ss / n, varS: n > 1 ? ss / (n - 1) : NaN, sdP: Math.sqrt(ss / n), sdS: n > 1 ? Math.sqrt(ss / (n - 1)) : NaN, mode,
    outliers: a.filter((x) => x < q(0.25) - 1.5 * iqr || x > q(0.75) + 1.5 * iqr), sorted: s,
  };
}

/* ---------- WAV ---------- */
export function encodeWAV(buffer, bitDepth = 16) {
  const ch = buffer.numberOfChannels, sr = buffer.sampleRate, len = buffer.length;
  const bps = bitDepth / 8, block = ch * bps;
  const ab = new ArrayBuffer(44 + len * block);
  const v = new DataView(ab);
  const ws = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  ws(0, 'RIFF'); v.setUint32(4, 36 + len * block, true); ws(8, 'WAVE'); ws(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, bitDepth === 32 ? 3 : 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * block, true); v.setUint16(32, block, true); v.setUint16(34, bitDepth, true);
  ws(36, 'data'); v.setUint32(40, len * block, true);
  const chans = Array.from({ length: ch }, (_, i) => buffer.getChannelData(i));
  let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) {
    const s = Math.max(-1, Math.min(1, chans[c][i]));
    if (bitDepth === 16) v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    else if (bitDepth === 24) { const x = Math.round(s < 0 ? s * 0x800000 : s * 0x7fffff); v.setUint8(o, x & 255); v.setUint8(o + 1, (x >> 8) & 255); v.setUint8(o + 2, (x >> 16) & 255); }
    else v.setFloat32(o, s, true);
    o += bps;
  }
  return new Blob([ab], { type: 'audio/wav' });
}
export async function decodeAudio(file) {
  const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100);
  try { return await ctx.decodeAudioData(await file.arrayBuffer()); }
  catch { throw new Error('This browser could not decode that audio. Try WAV, MP3, M4A or Ogg.'); }
}
export function makeBuffer(channels, length, sampleRate) {
  return new AudioBuffer({ numberOfChannels: channels, length: Math.max(1, length), sampleRate });
}

/* ---------- misc ---------- */
export function randInt(n) {
  const lim = Math.floor(0x100000000 / n) * n;
  const a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= lim);
  return a[0] % n;
}
export const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const bytesToHex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const bytesToB64 = (b) => { let s = ''; new Uint8Array(b).forEach((x) => (s += String.fromCharCode(x))); return btoa(s); };
export const b64ToBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '') + '==='.slice((s.replace(/\s/g, '').length + 3) % 4)), (c) => c.charCodeAt(0));
export const b64url = (b) => bytesToB64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function readAsText(f) { return f.text(); }
export function readAsDataURL(f) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
}
export function loadImg(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('Could not read that image.'));
    img.src = typeof src === 'string' ? src : URL.createObjectURL(src);
  });
}
export function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
export const toBlob = (c, type = 'image/png', q = 0.92) => new Promise((r) => c.toBlob(r, type, q));
export const MIME_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif' };

export function parseDuration(s) {
  // "1h 30m", "2:20:00", "90s", "1.5h"
  let total = 0;
  for (const part of String(s).split(/[+,]/)) {
    const p = part.trim(); if (!p) continue;
    if (/^\d+(:\d+){1,2}$/.test(p)) { const n = p.split(':').map(Number); total += n.length === 3 ? n[0] * 3600 + n[1] * 60 + n[2] : n[0] * 60 + n[1]; continue; }
    let m, any = false; const re = /(-?\d+(?:\.\d+)?)\s*(d|h|m|s)/gi;
    while ((m = re.exec(p))) { any = true; total += +m[1] * { d: 86400, h: 3600, m: 60, s: 1 }[m[2].toLowerCase()]; }
    if (!any && !isNaN(+p)) total += +p;
  }
  return total;
}
export function fmtDuration(sec) {
  const neg = sec < 0; sec = Math.abs(Math.round(sec));
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (neg ? '−' : '') + [d && `${d}d`, h && `${h}h`, m && `${m}m`, (s || !(d || h || m)) && `${s}s`].filter(Boolean).join(' ');
}
export const hms = (sec) => { sec = Math.max(0, sec); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60); return `${h ? h + ':' : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s).padStart(2, '0')}`; };

/** MediaRecorder WebM files (screen/webcam recordings) report duration = Infinity until the end is seeked once. */
export function fixDuration(v) {
  if (Number.isFinite(v.duration) && v.duration > 0) return Promise.resolve();
  return new Promise((ok) => {
    let finished = false;
    const done = () => {
      if (finished) return; finished = true;
      v.removeEventListener('durationchange', check); v.removeEventListener('timeupdate', check); clearTimeout(t);
      const back = setTimeout(ok, 2000); v.addEventListener('seeked', () => { clearTimeout(back); ok(); }, { once: true }); v.currentTime = 0;
    };
    const check = () => { if (Number.isFinite(v.duration) && v.duration > 0) done(); };
    const t = setTimeout(done, 5000);
    v.addEventListener('durationchange', check); v.addEventListener('timeupdate', check);
    v.currentTime = 1e101;
  });
}
