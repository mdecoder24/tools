// Audio DSP helpers (browser): buffer ops, resampling, time-stretch (WSOLA), FFT, analysis, rendering.
import { makeBuffer } from './util.js';

export const chans = (b) => Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
export function fromChannels(arrs, sr) { const b = makeBuffer(arrs.length, arrs[0].length, sr); arrs.forEach((a, i) => b.copyToChannel(a, i)); return b; }
export function mapBuffer(b, f) { return fromChannels(chans(b).map((a, c) => f(a, c)), b.sampleRate); }
export function sliceBuffer(b, t0, t1) { const s = Math.max(0, Math.floor(t0 * b.sampleRate)), e = Math.min(b.length, Math.ceil(t1 * b.sampleRate)); return fromChannels(chans(b).map((a) => a.slice(s, Math.max(s + 1, e))), b.sampleRate); }
export const dbToGain = (db) => 10 ** (db / 20);
export const gainToDb = (g) => (g > 0 ? 20 * Math.log10(g) : -Infinity);

/** Resample with the browser's own high-quality resampler; rate ≠ 1 changes speed (and pitch). */
export async function renderRate(b, { rate = 1, sampleRate = b.sampleRate, channels = b.numberOfChannels } = {}) {
  const len = Math.max(1, Math.ceil((b.length / rate) * (sampleRate / b.sampleRate)));
  const ctx = new OfflineAudioContext(channels, len, sampleRate);
  const src = ctx.createBufferSource(); src.buffer = b; src.playbackRate.value = rate; src.connect(ctx.destination); src.start();
  return ctx.startRendering();
}

/** WSOLA time-stretch. speed > 1 = faster/shorter. Pitch is preserved. */
export function timeStretch(b, speed) {
  if (Math.abs(speed - 1) < 1e-3) return b;
  const sr = b.sampleRate, N = Math.round(sr * 0.046) & ~1, Hs = N >> 1, Ha = Hs * speed, tol = Math.round(sr * 0.012);
  const C = chans(b), L = b.length, mono = new Float32Array(L);
  C.forEach((a) => { for (let i = 0; i < L; i++) mono[i] += a[i] / C.length; });
  const outLen = Math.ceil(L / speed) + N; const out = C.map(() => new Float32Array(outLen)); const norm = new Float32Array(outLen);
  const win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  let prev = 0;
  for (let k = 0; ; k++) {
    const nominal = Math.round(k * Ha), op = k * Hs; if (nominal + N >= L || op + N >= outLen) break;
    let best = nominal;
    if (k > 0) {
      const target = prev + Hs; let bestScore = -Infinity;
      const lo = Math.max(0, nominal - tol), hi = Math.min(L - N - 1, nominal + tol);
      for (let p = lo; p <= hi; p += 2) { let s = 0; for (let i = 0; i < Hs; i += 4) s += mono[p + i] * mono[target + i]; if (s > bestScore) { bestScore = s; best = p; } }
    }
    for (let c = 0; c < C.length; c++) { const a = C[c], o = out[c]; for (let i = 0; i < N; i++) o[op + i] += a[best + i] * win[i]; }
    for (let i = 0; i < N; i++) norm[op + i] += win[i];
    prev = best;
  }
  const finalLen = Math.max(1, Math.round(L / speed));
  return fromChannels(out.map((o) => { const r = new Float32Array(finalLen); for (let i = 0; i < finalLen; i++) r[i] = norm[i] > 1e-3 ? o[i] / norm[i] : o[i]; return r; }), sr);
}
export async function pitchShift(b, semitones) { const r = 2 ** (semitones / 12); const stretched = timeStretch(b, 1 / r); const out = await renderRate(stretched, { rate: r }); return sliceBuffer(out, 0, b.duration); }

export function analyze(b) {
  let peak = 0, sum = 0, clip = 0, dc = 0; const n = b.length * b.numberOfChannels; let silent = 0; const W = Math.max(1, Math.round(b.sampleRate * 0.05));
  const C = chans(b);
  for (const a of C) for (let i = 0; i < a.length; i++) { const v = a[i], x = Math.abs(v); if (x > peak) peak = x; sum += v * v; dc += v; if (x >= 0.999) clip++; }
  const frames = Math.floor(b.length / W);
  for (let f = 0; f < frames; f++) { let s = 0; for (const a of C) for (let i = f * W; i < (f + 1) * W; i++) s += a[i] * a[i]; if (Math.sqrt(s / (W * C.length)) < 10 ** (-50 / 20)) silent++; }
  const rms = Math.sqrt(sum / n);
  return { peak, rms, peakDb: gainToDb(peak), rmsDb: gainToDb(rms), crest: gainToDb(peak) - gainToDb(rms), clip, dc: dc / n, silentPct: frames ? (silent / frames) * 100 : 0 };
}

/** Peak envelope for drawing: returns [min,max] pairs per column. */
export function envelope(b, cols) { const a = chans(b); const per = b.length / cols; const out = []; for (let x = 0; x < cols; x++) { let mn = 1, mx = -1; const s = Math.floor(x * per), e = Math.min(b.length, Math.floor((x + 1) * per) + 1); for (const ch of a) for (let i = s; i < e; i++) { const v = ch[i]; if (v < mn) mn = v; if (v > mx) mx = v; } out.push(mn > mx ? [0, 0] : [mn, mx]); } return out; }
export function drawWave(b, { w = 1200, h = 240, color = '#ffd400', bg = '#111111', style = 'mirror', marks = [], grid = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  if (bg && bg !== 'transparent') { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  if (grid) { g.fillStyle = 'rgba(127,127,127,.25)'; g.fillRect(0, h / 2, w, 1); }
  const env = envelope(b, style === 'bars' ? Math.floor(w / 4) : w); g.fillStyle = color;
  if (style === 'bars') env.forEach(([mn, mx], i) => { const v = Math.max(Math.abs(mn), Math.abs(mx)); const bh = Math.max(2, v * h * 0.95); g.beginPath(); g.roundRect?.(i * 4, (h - bh) / 2, 3, bh, 1.5); g.fill(); });
  else if (style === 'line') { g.strokeStyle = color; g.lineWidth = 1.5; g.beginPath(); env.forEach(([mn, mx], x) => { const v = Math.abs(mx) > Math.abs(mn) ? mx : mn; const y = h / 2 - v * h * 0.47; if (x) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke(); }
  else env.forEach(([mn, mx], x) => { const y1 = h / 2 - mx * h * 0.47, y2 = h / 2 - mn * h * 0.47; g.fillRect(x, y1, 1, Math.max(1, y2 - y1)); });
  marks.forEach(([t, col]) => { g.fillStyle = col; g.fillRect(Math.round((t / b.duration) * w), 0, 2, h); });
  return c;
}

/* ---------- FFT & spectrogram ---------- */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let j = 0; j < len / 2; j++) { const a = i + j, bb = a + len / 2; const tr = re[bb] * cr - im[bb] * ci, ti = re[bb] * ci + im[bb] * cr; re[bb] = re[a] - tr; im[bb] = im[a] - ti; re[a] += tr; im[a] += ti; const ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr; } }
  }
}
const CMAPS = {
  magma: [[0, 0, 4], [40, 11, 84], [101, 21, 110], [159, 42, 99], [212, 72, 66], [245, 125, 21], [250, 193, 39], [252, 253, 191]],
  viridis: [[68, 1, 84], [72, 40, 120], [62, 74, 137], [49, 104, 142], [38, 130, 142], [31, 158, 137], [53, 183, 121], [109, 205, 89], [180, 222, 44], [253, 231, 37]],
  gray: [[0, 0, 0], [255, 255, 255]],
};
const cmap = (name, t) => { const m = CMAPS[name] ?? CMAPS.magma; const x = Math.max(0, Math.min(1, t)) * (m.length - 1); const i = Math.min(m.length - 2, Math.floor(x)), f = x - i; return m[i].map((v, k) => v + (m[i + 1][k] - v) * f); };
export function spectrogram(b, { w = 1200, h = 400, size = 2048, log = true, floor = -100, map = 'magma', maxFreq } = {}) {
  const a = chans(b); const L = b.length; const mono = new Float32Array(L); a.forEach((ch) => { for (let i = 0; i < L; i++) mono[i] += ch[i] / a.length; });
  const cols = Math.min(w, Math.max(1, Math.floor(L / 64))); const c = document.createElement('canvas'); c.width = cols; c.height = h; const g = c.getContext('2d'); const img = g.createImageData(cols, h);
  const win = new Float32Array(size); for (let i = 0; i < size; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
  const nyq = b.sampleRate / 2, top = Math.min(maxFreq || nyq, nyq), bins = size / 2, fmin = 20;
  const re = new Float32Array(size), im = new Float32Array(size); const mag = new Float32Array(bins);
  for (let x = 0; x < cols; x++) {
    const start = Math.floor((x / cols) * Math.max(0, L - size));
    for (let i = 0; i < size; i++) { re[i] = (mono[start + i] ?? 0) * win[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < bins; k++) mag[k] = 20 * Math.log10((Math.hypot(re[k], im[k]) / (size / 4)) + 1e-12);
    for (let y = 0; y < h; y++) {
      const t = 1 - y / (h - 1); const f = log ? fmin * (top / fmin) ** t : t * top; const k = Math.min(bins - 1, Math.max(0, Math.round((f / nyq) * bins)));
      const [r, gg, bb] = cmap(map, (mag[k] - floor) / -floor); const o = (y * cols + x) * 4; img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = bb; img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const out = document.createElement('canvas'); out.width = w + 56; out.height = h + 28; const o = out.getContext('2d'); o.fillStyle = '#0b0b0f'; o.fillRect(0, 0, out.width, out.height);
  o.imageSmoothingEnabled = cols < w; o.drawImage(c, 50, 4, w, h);
  o.fillStyle = '#bbb'; o.font = '11px system-ui, sans-serif'; o.textAlign = 'right';
  const ticks = log ? [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].filter((f) => f <= top) : Array.from({ length: 6 }, (_, i) => Math.round((top / 5) * i));
  ticks.forEach((f) => { const t = log ? Math.log(f / fmin) / Math.log(top / fmin) : f / top; const y = 4 + (1 - t) * h; o.fillText(f >= 1000 ? `${f / 1000}k` : String(f), 44, y + 4); o.fillRect(46, y, 4, 1); });
  o.textAlign = 'center'; const secs = b.duration; const step = secs > 120 ? 30 : secs > 30 ? 10 : secs > 8 ? 2 : secs > 2 ? 0.5 : 0.1;
  for (let t = 0; t <= secs + 1e-9; t += step) { const x = 50 + (t / secs) * w; o.fillText(`${+t.toFixed(1)}s`, x, h + 20); }
  return out;
}

/* ---------- generators ---------- */
export function oscillator(type, phase) { const p = phase - Math.floor(phase); return type === 'square' ? (p < 0.5 ? 1 : -1) : type === 'sawtooth' ? 2 * p - 1 : type === 'triangle' ? 1 - 4 * Math.abs(p - 0.5) : Math.sin(2 * Math.PI * p); }
export function fadeEdges(arr, sr, sec = 0.01) { const n = Math.min(arr.length >> 1, Math.round(sr * sec)); for (let i = 0; i < n; i++) { const g = i / n; arr[i] *= g; arr[arr.length - 1 - i] *= g; } return arr; }
export function noise(kind, n) {
  const out = new Float32Array(n);
  if (kind === 'white') for (let i = 0; i < n; i++) out[i] = Math.random() * 2 - 1;
  else if (kind === 'pink') { let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926; } }
  else { let last = 0; for (let i = 0; i < n; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; out[i] = last * 3.5; } }
  return out;
}
