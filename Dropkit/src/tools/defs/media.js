// Transform-engine definitions for audio processing, audio generators, GIF and video-frame tools.
// Everything runs locally with Web Audio, canvas and <video>; output audio is lossless WAV.
import { createElement as h, useEffect, useMemo } from 'react';
import { encodeWAV, decodeAudio, makeBuffer, fmtBytes, baseName, toBlob, canvasOf, fixDuration } from '../../lib/util.js';

const A = () => import('../../lib/audio.js');
const parseT = (s, dflt = 0) => { if (s == null || String(s).trim() === '') return dflt; const p = String(s).trim().split(':').map(Number); if (p.some((x) => !Number.isFinite(x))) return NaN; return p.reduce((a, x) => a * 60 + x, 0); };
const fmtT = (sec) => { if (!Number.isFinite(sec)) return '—'; const m = Math.floor(sec / 60), s = sec - m * 60; return `${m}:${s.toFixed(2).padStart(5, '0')}`; };
const AUDIO = 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.webm,.weba,.mp4';
const VIDEO = 'video/*,.mp4,.webm,.mov,.mkv,.m4v,.ogv';

function AudioOut({ blob, name }) {
  const url = useMemo(() => URL.createObjectURL(blob), [blob]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return h('div', { className: 'panel', style: { display: 'grid', gap: 6 } }, h('audio', { src: url, controls: true, style: { width: '100%' } }), name && h('span', { className: 'muted', style: { fontSize: 12 } }, `${name} · ${fmtBytes(blob.size)}`));
}
async function audioResult(buf, name, { stats = [], note, bits = 16, wave = true } = {}) {
  const blob = encodeWAV(buf, bits); const L = await A();
  const waveImg = wave ? await toBlob(L.drawWave(buf, { w: 1200, h: 160 })) : null;
  return {
    custom: h(AudioOut, { blob, name }), downloads: [[blob, name, `Download ${name}`]],
    images: waveImg ? [{ name: 'waveform.png', blob: waveImg }] : undefined,
    stats: [['Duration', fmtT(buf.duration)], ['Channels', buf.numberOfChannels === 1 ? 'Mono' : buf.numberOfChannels === 2 ? 'Stereo' : buf.numberOfChannels], ['Sample rate', `${buf.sampleRate / 1000} kHz`], ['Size', fmtBytes(blob.size)], ...stats], note,
  };
}
const outName = (f, suffix) => `${baseName(f.name)}${suffix}.wav`;
const audioFx = (fn, opts = [], extra = {}) => ({ in: 'file', accept: AUDIO, hint: 'MP3, WAV, M4A, OGG, FLAC, WebM: processed on this device', live: false, button: 'Process', opts, ...extra, fn: async (f, o) => { const buf = await decodeAudio(f); const L = await A(); return fn(buf, o, L, f); } });
const gen = (fn, opts, extra = {}) => ({ in: 'none', live: false, button: 'Generate', opts, ...extra, fn: async (_, o) => fn(o, await A()) });
const genBuf = (sr, channels, secs) => makeBuffer(channels, Math.round(sr * secs), sr);

/* ---------- video helpers (seek-based frame grabbing) ---------- */
function loadVideo(file) {
  return new Promise((ok, bad) => {
    const v = document.createElement('video'); v.preload = 'auto'; v.muted = true; v.playsInline = true; v.crossOrigin = 'anonymous';
    const url = URL.createObjectURL(file); v.src = url; v._url = url;
    v.onloadeddata = async () => { await fixDuration(v); ok(v); }; v.onerror = () => { URL.revokeObjectURL(url); bad(new Error('This browser cannot play that video format. MP4 (H.264) and WebM work everywhere; MOV/MKV depend on the codec.')); };
  });
}
const seek = (v, t) => new Promise((ok) => { const done = () => { v.removeEventListener('seeked', done); ok(); }; v.addEventListener('seeked', done); v.currentTime = Math.min(Math.max(0, t), Math.max(0, v.duration - 0.001)); });
function grab(v, maxW) { const k = maxW ? Math.min(1, maxW / v.videoWidth) : 1; const c = canvasOf(v.videoWidth * k, v.videoHeight * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); return c; }
const stamp = (t) => { const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, '0')}`; };
function measureFps(v) {
  return new Promise((ok) => {
    if (!v.requestVideoFrameCallback) return ok(null);
    const ts = []; let n = 0; v.currentTime = 0; v.playbackRate = 1;
    const cb = (_, meta) => { ts.push(meta.mediaTime); if (++n < 25) v.requestVideoFrameCallback(cb); else { v.pause(); const d = ts.slice(1).map((t, i) => t - ts[i]).filter((x) => x > 0); d.sort((a, b) => a - b); ok(d.length ? Math.round(1 / d[d.length >> 1]) : null); } };
    v.requestVideoFrameCallback(cb); v.play().catch(() => ok(null)); setTimeout(() => { v.pause(); ok(null); }, 4000);
  });
}

export const defs = {
  /* ===== audio analysis ===== */
  'audio-inspector': {
    in: 'file', accept: AUDIO, hint: 'Any audio file: nothing is uploaded',
    fn: async (f) => {
      const buf = await decodeAudio(f); const L = await A(); const a = L.analyze(buf);
      let native = null; try { const el = document.createElement('audio'); el.src = URL.createObjectURL(f); await new Promise((r) => { el.onloadedmetadata = r; el.onerror = r; setTimeout(r, 3000); }); native = el.duration; URL.revokeObjectURL(el.src); } catch { /* ignore */ }
      const dur = Number.isFinite(native) && native > 0 ? native : buf.duration;
      return {
        stats: [['Duration', fmtT(dur)], ['Channels', buf.numberOfChannels], ['Bitrate (avg)', `${Math.round((f.size * 8) / dur / 1000)} kbps`], ['Peak', `${a.peakDb.toFixed(1)} dBFS`]],
        rows: [['File', f.name], ['Type', f.type || '(unknown)'], ['Size', fmtBytes(f.size)], ['Decoded at', `${buf.sampleRate} Hz`], ['RMS loudness', `${a.rmsDb.toFixed(1)} dBFS`], ['Crest factor (dynamics)', `${a.crest.toFixed(1)} dB`], ['Clipped samples', a.clip ? `${a.clip.toLocaleString()} (distortion likely)` : 'None'], ['DC offset', a.dc.toFixed(5)], ['Silence (below −50 dB)', `${a.silentPct.toFixed(1)}%`], ['Headroom', `${(-a.peakDb).toFixed(1)} dB`]],
        images: [{ name: 'waveform.png', blob: await toBlob(L.drawWave(buf, { w: 1200, h: 200 })) }],
        note: 'Browsers decode audio at the system sample rate, so the original file rate may differ. Bitrate is an average from file size and duration.',
      };
    },
  },
  'audio-waveform': {
    in: 'file', accept: AUDIO, live: true,
    opts: [
      { k: 'style', type: 'select', label: 'Style', def: 'mirror', options: [['mirror', 'Classic'], ['bars', 'Rounded bars'], ['line', 'Line']] },
      { k: 'w', type: 'number', label: 'Width (px)', def: 1600, min: 200, max: 8000 }, { k: 'h', type: 'number', label: 'Height (px)', def: 300, min: 40, max: 2000 },
      { k: 'color', type: 'color', label: 'Wave', def: '#ffd400' }, { k: 'bg', type: 'color', label: 'Background', def: '#111111' }, { k: 'transparent', type: 'check', label: 'Transparent background', def: false },
    ],
    fn: async (f, o) => { const buf = await decodeAudio(f); const L = await A(); const c = L.drawWave(buf, { w: Math.min(8000, +o.w || 1600), h: Math.min(2000, +o.h || 300), color: o.color, bg: o.transparent ? 'transparent' : o.bg, style: o.style, grid: !o.transparent }); return { images: [{ name: `${baseName(f.name)}-waveform.png`, blob: await toBlob(c) }], stats: [['Duration', fmtT(buf.duration)]] }; },
  },
  'audio-spectrogram': {
    in: 'file', accept: AUDIO, live: false, button: 'Render spectrogram',
    opts: [
      { k: 'scale', type: 'select', label: 'Frequency scale', def: 'log', options: [['log', 'Logarithmic'], ['lin', 'Linear']] },
      { k: 'size', type: 'select', label: 'FFT size', def: '2048', options: [['512', '512 (sharp in time)'], ['1024', '1024'], ['2048', '2048'], ['4096', '4096 (sharp in pitch)']] },
      { k: 'map', type: 'select', label: 'Colors', def: 'magma', options: [['magma', 'Magma'], ['viridis', 'Viridis'], ['gray', 'Grayscale']] },
      { k: 'floor', type: 'range', label: 'Noise floor', def: -100, min: -140, max: -40, step: 5, suffix: ' dB' },
      { k: 'max', type: 'number', label: 'Max frequency (Hz, blank = all)', def: '', min: 100, max: 96000 },
    ],
    fn: async (f, o) => { const buf = await decodeAudio(f); const L = await A(); const c = L.spectrogram(buf, { w: 1400, h: 480, size: +o.size, log: o.scale === 'log', floor: +o.floor, map: o.map, maxFreq: +o.max || undefined }); return { images: [{ name: `${baseName(f.name)}-spectrogram.png`, blob: await toBlob(c) }] }; },
  },

  /* ===== audio editing ===== */
  'audio-trimmer': audioFx(async (buf, o, L, f) => {
    const s = parseT(o.start, 0), e = parseT(o.end, buf.duration);
    if (!Number.isFinite(s) || !Number.isFinite(e)) throw new Error('Use times like 1:23.5 or 83.5.');
    if (e <= s) throw new Error('End must be after start.'); if (s >= buf.duration) throw new Error(`Start is past the end (${fmtT(buf.duration)}).`);
    let out = o.mode === 'remove' ? L.fromChannels(L.chans(buf).map((a) => { const i = Math.floor(s * buf.sampleRate), j = Math.min(a.length, Math.ceil(e * buf.sampleRate)); const r = new Float32Array(a.length - (j - i)); r.set(a.subarray(0, i)); r.set(a.subarray(j), i); return r; }), buf.sampleRate) : L.sliceBuffer(buf, s, Math.min(e, buf.duration));
    const fd = +o.fade || 0; if (fd) out = L.mapBuffer(out, (a) => L.fadeEdges(a.slice(), buf.sampleRate, fd));
    return audioResult(out, outName(f, '-trimmed'), { stats: [['Original', fmtT(buf.duration)]] });
  }, [
    { k: 'mode', type: 'select', label: 'Mode', def: 'keep', options: [['keep', 'Keep the selection'], ['remove', 'Cut the selection out']] },
    { k: 'start', type: 'text', label: 'Start (m:ss or seconds)', def: '0:00' }, { k: 'end', type: 'text', label: 'End (blank = end of file)', def: '0:10' },
    { k: 'fade', type: 'range', label: 'Fade edges', def: 0.02, min: 0, max: 3, step: 0.01, suffix: ' s' },
  ], { button: 'Trim' }),
  'audio-volume': audioFx(async (buf, o, L, f) => {
    const g = L.dbToGain(+o.db); let clip = 0; const out = L.mapBuffer(buf, (a) => { const r = new Float32Array(a.length); for (let i = 0; i < a.length; i++) { let v = a[i] * g; if (Math.abs(v) > 1) { clip++; if (o.limit) v = Math.tanh(v); } r[i] = v; } return r; });
    return audioResult(out, outName(f, `-${+o.db >= 0 ? 'plus' : 'minus'}${Math.abs(+o.db)}dB`), { note: clip && !o.limit ? `${clip.toLocaleString()} samples clipped. Enable the limiter or lower the gain.` : clip ? 'Peaks above 0 dB were softly limited.' : undefined });
  }, [{ k: 'db', type: 'range', label: 'Gain', def: 6, min: -30, max: 30, step: 0.5, suffix: ' dB' }, { k: 'limit', type: 'check', label: 'Soft-limit peaks (avoid harsh clipping)', def: true }], { button: 'Apply' }),
  'audio-fade': audioFx(async (buf, o, L, f) => {
    const sr = buf.sampleRate, fi = Math.round(+o.in * sr), fo = Math.round(+o.out * sr); const curve = (x) => (o.curve === 'exp' ? x * x : o.curve === 'log' ? Math.sqrt(x) : o.curve === 'scurve' ? 0.5 - 0.5 * Math.cos(Math.PI * x) : x);
    const out = L.mapBuffer(buf, (a) => { const r = a.slice(); for (let i = 0; i < Math.min(fi, r.length); i++) r[i] *= curve(i / fi); for (let i = 0; i < Math.min(fo, r.length); i++) r[r.length - 1 - i] *= curve(i / fo); return r; });
    return audioResult(out, outName(f, '-faded'));
  }, [{ k: 'in', type: 'range', label: 'Fade in', def: 2, min: 0, max: 30, step: 0.1, suffix: ' s' }, { k: 'out', type: 'range', label: 'Fade out', def: 3, min: 0, max: 30, step: 0.1, suffix: ' s' }, { k: 'curve', type: 'select', label: 'Curve', def: 'scurve', options: [['linear', 'Linear'], ['scurve', 'S-curve (smooth)'], ['exp', 'Exponential (slow start)'], ['log', 'Logarithmic (fast start)']] }], { button: 'Apply fades' }),
  'reverse-audio': audioFx(async (buf, o, L, f) => audioResult(L.mapBuffer(buf, (a) => a.slice().reverse()), outName(f, '-reversed')), [], { button: 'Reverse' }),
  'normalize-audio': audioFx(async (buf, o, L, f) => {
    const a = L.analyze(buf); if (!a.peak) throw new Error('The file is silent.');
    let g = o.mode === 'peak' ? L.dbToGain(+o.target) / a.peak : L.dbToGain(+o.rms) / a.rms; let limited = false;
    if (o.mode === 'rms' && a.peak * g > L.dbToGain(-0.3)) limited = true;
    const out = L.mapBuffer(buf, (x) => { const r = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { const v = x[i] * g; r[i] = limited && Math.abs(v) > 0.9 ? Math.sign(v) * (0.9 + 0.1 * Math.tanh((Math.abs(v) - 0.9) / 0.1)) * 0.966 : v; } return r; });
    return audioResult(out, outName(f, '-normalized'), { stats: [['Gain applied', `${L.gainToDb(g) >= 0 ? '+' : ''}${L.gainToDb(g).toFixed(1)} dB`], ['Before (peak)', `${a.peakDb.toFixed(1)} dBFS`]], note: limited ? 'Loud peaks were softly limited to avoid clipping.' : undefined });
  }, [{ k: 'mode', type: 'select', label: 'Normalize by', def: 'peak', options: [['peak', 'Peak level'], ['rms', 'Average loudness (RMS)']] }, { k: 'target', type: 'range', label: 'Target peak', def: -1, min: -20, max: 0, step: 0.1, suffix: ' dBFS', show: (v) => v.mode === 'peak' }, { k: 'rms', type: 'range', label: 'Target RMS', def: -18, min: -30, max: -6, step: 0.5, suffix: ' dBFS', show: (v) => v.mode === 'rms' }], { button: 'Normalize' }),
  'remove-silence': audioFx(async (buf, o, L, f) => {
    const sr = buf.sampleRate, W = Math.round(sr * 0.01), C = L.chans(buf), thr = L.dbToGain(+o.thr), minS = Math.round((+o.min / 1000) * sr / W), keep = Math.round((+o.pad / 1000) * sr / W);
    const frames = Math.ceil(buf.length / W); const loud = new Uint8Array(frames);
    for (let fI = 0; fI < frames; fI++) { let s = 0, n = 0; for (const a of C) for (let i = fI * W; i < Math.min(a.length, (fI + 1) * W); i++) { s += a[i] * a[i]; n++; } loud[fI] = Math.sqrt(s / Math.max(1, n)) >= thr ? 1 : 0; }
    const keepF = new Uint8Array(frames).fill(1); let removed = 0;
    for (let i = 0; i < frames;) { if (loud[i]) { i++; continue; } let j = i; while (j < frames && !loud[j]) j++; const lead = i === 0, tail = j === frames; if (j - i >= minS || (o.edges && (lead || tail))) { const a = lead ? 0 : keep, b = tail ? 0 : keep; for (let k = i + a; k < j - b; k++) { keepF[k] = 0; removed++; } } i = j; }
    if (removed === frames) throw new Error('Everything is below the threshold. Lower the threshold.');
    const out = L.fromChannels(C.map((a) => { const r = new Float32Array(a.length); let n = 0; for (let fI = 0; fI < frames; fI++) if (keepF[fI]) { const s = fI * W, e = Math.min(a.length, s + W); r.set(a.subarray(s, e), n); n += e - s; } return L.fadeEdges(r.slice(0, Math.max(1, n)), sr, 0.002); }), sr);
    return audioResult(out, outName(f, '-trimmed-silence'), { stats: [['Removed', fmtT((removed * W) / sr)], ['Before', fmtT(buf.duration)]] });
  }, [{ k: 'thr', type: 'range', label: 'Silence threshold', def: -45, min: -80, max: -10, step: 1, suffix: ' dB' }, { k: 'min', type: 'range', label: 'Shortest pause to shorten', def: 400, min: 50, max: 3000, step: 50, suffix: ' ms' }, { k: 'pad', type: 'range', label: 'Keep around speech', def: 120, min: 0, max: 1000, step: 10, suffix: ' ms' }, { k: 'edges', type: 'check', label: 'Always trim the start and end', def: true }], { button: 'Remove silence' }),
  'stereo-to-mono': audioFx(async (buf, o, L, f) => {
    const C = L.chans(buf); const n = buf.length; let out;
    if (o.mode === 'mono') { const m = new Float32Array(n); C.forEach((a) => { for (let i = 0; i < n; i++) m[i] += a[i] / C.length; }); out = L.fromChannels([m], buf.sampleRate); }
    else if (o.mode === 'left' || o.mode === 'right') out = L.fromChannels([C[o.mode === 'left' ? 0 : Math.min(1, C.length - 1)].slice()], buf.sampleRate);
    else if (o.mode === 'stereo') out = L.fromChannels([C[0].slice(), (C[1] ?? C[0]).slice()], buf.sampleRate);
    else if (o.mode === 'swap') { if (C.length < 2) throw new Error('The file is mono: there is nothing to swap.'); out = L.fromChannels([C[1].slice(), C[0].slice()], buf.sampleRate); }
    else { if (C.length < 2) throw new Error('Vocal removal needs a stereo file.'); const d = new Float32Array(n); for (let i = 0; i < n; i++) d[i] = (C[0][i] - C[1][i]) / 2; out = L.fromChannels([d, d.slice()], buf.sampleRate); }
    return audioResult(out, outName(f, `-${o.mode}`), { note: o.mode === 'karaoke' ? 'Removes what is centered in the mix (often vocals). Results depend heavily on how the song was mixed.' : C.length === 1 && o.mode === 'mono' ? 'The file was already mono.' : undefined });
  }, [{ k: 'mode', type: 'select', label: 'Convert', def: 'mono', options: [['mono', 'Stereo → mono (mix both)'], ['left', 'Keep left channel only'], ['right', 'Keep right channel only'], ['stereo', 'Mono → stereo (duplicate)'], ['swap', 'Swap left and right'], ['karaoke', 'Remove center (karaoke)']] }], { button: 'Convert' }),
  'audio-speed': audioFx(async (buf, o, L, f) => { const r = +o.rate; const out = await L.renderRate(buf, { rate: r }); return audioResult(out, outName(f, `-${r}x`), { stats: [['Before', fmtT(buf.duration)]], note: 'Speed and pitch change together, like a tape. Use “Change Tempo” to keep the pitch.' }); },
    [{ k: 'rate', type: 'range', label: 'Speed', def: 1.25, min: 0.25, max: 4, step: 0.05, suffix: '×' }], { button: 'Change speed' }),
  'audio-tempo': audioFx(async (buf, o, L, f) => { const r = +o.rate; const out = L.timeStretch(buf, r); return audioResult(out, outName(f, `-tempo-${r}x`), { stats: [['Before', fmtT(buf.duration)]], note: 'Pitch is preserved with WSOLA time-stretching. Extreme settings can sound phasey.' }); },
    [{ k: 'rate', type: 'range', label: 'Tempo', def: 1.2, min: 0.5, max: 2, step: 0.05, suffix: '×' }], { button: 'Change tempo' }),
  'audio-pitch': audioFx(async (buf, o, L, f) => { const st = +o.semi + (+o.cents || 0) / 100; if (!st) throw new Error('Choose a pitch change.'); const out = await L.pitchShift(buf, st); return audioResult(out, outName(f, `-pitch${st > 0 ? '+' : ''}${st}`), { note: 'Duration is unchanged. Large shifts (beyond ±7 semitones) add artifacts.' }); },
    [{ k: 'semi', type: 'range', label: 'Semitones', def: 2, min: -12, max: 12, step: 1 }, { k: 'cents', type: 'range', label: 'Fine tune', def: 0, min: -50, max: 50, step: 1, suffix: ' cents' }], { button: 'Shift pitch' }),
  'audio-converter': audioFx(async (buf, o, L, f) => {
    let out = buf; if (+o.sr && +o.sr !== buf.sampleRate) out = await L.renderRate(buf, { sampleRate: +o.sr });
    if (o.ch === '1' && out.numberOfChannels > 1) { const C = L.chans(out); const m = new Float32Array(out.length); C.forEach((a) => { for (let i = 0; i < m.length; i++) m[i] += a[i] / C.length; }); out = L.fromChannels([m], out.sampleRate); }
    return audioResult(out, `${baseName(f.name)}.wav`, { bits: +o.bits, stats: [['Format', `${o.bits === '32' ? '32-bit float' : `${o.bits}-bit PCM`}`]] });
  }, [{ k: 'bits', type: 'select', label: 'Bit depth', def: '16', options: [['16', '16-bit (CD quality)'], ['24', '24-bit (studio)'], ['32', '32-bit float']] }, { k: 'sr', type: 'select', label: 'Sample rate', def: '44100', options: [['8000', '8 kHz (phone)'], ['16000', '16 kHz (speech)'], ['22050', '22.05 kHz'], ['44100', '44.1 kHz (CD)'], ['48000', '48 kHz (video)'], ['96000', '96 kHz']] }, { k: 'ch', type: 'select', label: 'Channels', def: 'keep', options: [['keep', 'Keep'], ['1', 'Mono']] }], { button: 'Convert to WAV', hint: 'MP3, M4A, OGG, FLAC, WebM, even video files: converted locally to WAV' }),
  'extract-audio': {
    in: 'file', accept: VIDEO, hint: 'MP4, WebM or MOV: the audio track is decoded on this device', live: false, button: 'Extract audio',
    opts: [{ k: 'bits', type: 'select', label: 'WAV bit depth', def: '16', options: [['16', '16-bit'], ['24', '24-bit']] }],
    fn: async (f, o) => { let buf; try { buf = await decodeAudio(f); } catch { throw new Error('No audio track could be decoded. The video may have no sound, or uses a codec this browser cannot decode.'); } return audioResult(buf, `${baseName(f.name)}-audio.wav`, { bits: +o.bits }); },
  },
  'audio-joiner': {
    in: 'files', accept: AUDIO, hint: 'Add files in the order they should play', live: false, button: 'Join',
    opts: [{ k: 'gap', type: 'range', label: 'Gap between clips', def: 0, min: 0, max: 5, step: 0.1, suffix: ' s' }, { k: 'xf', type: 'range', label: 'Crossfade', def: 0, min: 0, max: 5, step: 0.1, suffix: ' s' }],
    fn: async (fs, o) => {
      if (fs.length < 2) throw new Error('Add at least two audio files.');
      const L = await A(); const bufs = []; for (const f of fs) bufs.push(await decodeAudio(f));
      const sr = bufs[0].sampleRate, ch = Math.max(...bufs.map((b) => b.numberOfChannels)), gap = Math.round(+o.gap * sr), xf = +o.gap ? 0 : Math.round(+o.xf * sr);
      const total = bufs.reduce((a, b) => a + b.length, 0) + gap * (bufs.length - 1) - xf * (bufs.length - 1);
      const out = Array.from({ length: ch }, () => new Float32Array(Math.max(1, total))); let pos = 0;
      bufs.forEach((b, bi) => {
        const C = L.chans(b); const x = bi ? Math.min(xf, b.length, bufs[bi - 1].length) : 0; pos -= x;
        for (let c = 0; c < ch; c++) { const src = C[Math.min(c, C.length - 1)]; const dst = out[c]; for (let i = 0; i < src.length; i++) { const fadeIn = x && i < x ? i / x : 1; const fadeOut = bi < bufs.length - 1 && xf && i > src.length - xf ? (src.length - i) / xf : 1; dst[pos + i] += src[i] * fadeIn * fadeOut; } }
        pos += b.length + gap;
      });
      return audioResult(L.fromChannels(out, sr), 'joined.wav', { stats: [['Clips', fs.length]] });
    },
  },

  /* ===== generators ===== */
  'tone-generator': gen(async (o, L) => {
    const sr = 44100, secs = Math.min(600, +o.dur || 1), b = genBuf(sr, 1, secs), d = b.getChannelData(0), f = +o.freq, v = L.dbToGain(+o.vol);
    for (let i = 0; i < d.length; i++) d[i] = L.oscillator(o.wave, (f * i) / sr) * v; L.fadeEdges(d, sr, 0.01);
    return audioResult(b, `tone-${f}Hz-${o.wave}.wav`, { wave: false, note: 'Start quietly: pure tones can be uncomfortable at high volume.' });
  }, [{ k: 'freq', type: 'number', label: 'Frequency (Hz)', def: 440, min: 1, max: 22000 }, { k: 'wave', type: 'select', label: 'Waveform', def: 'sine', options: [['sine', 'Sine'], ['square', 'Square'], ['sawtooth', 'Sawtooth'], ['triangle', 'Triangle']] }, { k: 'dur', type: 'number', label: 'Duration (s)', def: 3, min: 0.1, max: 600 }, { k: 'vol', type: 'range', label: 'Level', def: -12, min: -40, max: 0, step: 1, suffix: ' dBFS' }]),
  'noise-generator': gen(async (o, L) => {
    const sr = 44100, secs = Math.min(1800, +o.dur || 10), b = genBuf(sr, o.stereo ? 2 : 1, secs), v = L.dbToGain(+o.vol);
    for (let c = 0; c < b.numberOfChannels; c++) { const n = L.noise(o.kind, b.length); for (let i = 0; i < n.length; i++) n[i] *= v; L.fadeEdges(n, sr, 0.5); b.copyToChannel(n, c); }
    return audioResult(b, `${o.kind}-noise-${secs}s.wav`);
  }, [{ k: 'kind', type: 'select', label: 'Color', def: 'pink', options: [['white', 'White (hiss)'], ['pink', 'Pink (balanced, rain-like)'], ['brown', 'Brown (deep rumble)']] }, { k: 'dur', type: 'number', label: 'Duration (s)', def: 60, min: 1, max: 1800 }, { k: 'stereo', type: 'check', label: 'Stereo (independent channels)', def: true }, { k: 'vol', type: 'range', label: 'Level', def: -14, min: -40, max: 0, step: 1, suffix: ' dBFS' }], { hint: 'Long files are large: 10 minutes of stereo WAV is about 100 MB.' }),
  'frequency-sweep': gen(async (o, L) => {
    const sr = 48000, secs = Math.min(120, +o.dur || 10), b = genBuf(sr, 1, secs), d = b.getChannelData(0), f0 = Math.max(1, +o.f0), f1 = Math.max(1, +o.f1), v = L.dbToGain(+o.vol); let ph = 0;
    for (let i = 0; i < d.length; i++) { const t = i / d.length; const f = o.mode === 'log' ? f0 * (f1 / f0) ** t : f0 + (f1 - f0) * t; ph += f / sr; d[i] = Math.sin(2 * Math.PI * ph) * v; }
    L.fadeEdges(d, sr, 0.02); return audioResult(b, `sweep-${f0}-${f1}Hz.wav`);
  }, [{ k: 'f0', type: 'number', label: 'Start (Hz)', def: 20 }, { k: 'f1', type: 'number', label: 'End (Hz)', def: 20000 }, { k: 'mode', type: 'select', label: 'Sweep', def: 'log', options: [['log', 'Logarithmic (equal time per octave)'], ['lin', 'Linear']] }, { k: 'dur', type: 'number', label: 'Duration (s)', def: 10, min: 0.5, max: 120 }, { k: 'vol', type: 'range', label: 'Level', def: -12, min: -40, max: 0, step: 1, suffix: ' dBFS' }]),
  'binaural-beats': gen(async (o, L) => {
    const sr = 44100, secs = Math.min(3600, (+o.min || 10) * 60), b = genBuf(sr, 2, secs), l = b.getChannelData(0), r = b.getChannelData(1), base = +o.base, beat = +o.beat, v = L.dbToGain(+o.vol);
    const bg = o.noise !== 'none' ? L.noise(o.noise, b.length) : null; const nv = L.dbToGain(+o.vol - 12);
    for (let i = 0; i < l.length; i++) { const t = i / sr; const n = bg ? bg[i] * nv : 0; l[i] = Math.sin(2 * Math.PI * (base - beat / 2) * t) * v + n; r[i] = Math.sin(2 * Math.PI * (base + beat / 2) * t) * v + n; }
    L.fadeEdges(l, sr, 3); L.fadeEdges(r, sr, 3);
    return audioResult(b, `binaural-${beat}Hz.wav`, { wave: false, note: 'Use headphones: each ear gets a different tone. This is a relaxation aid, not a medical treatment.' });
  }, [{ k: 'beat', type: 'select', label: 'Beat (difference)', def: '10', options: [['2', '2 Hz (delta, sleep)'], ['6', '6 Hz (theta, meditation)'], ['10', '10 Hz (alpha, relaxed focus)'], ['16', '16 Hz (beta, alert)'], ['40', '40 Hz (gamma)']] }, { k: 'base', type: 'number', label: 'Carrier (Hz)', def: 200, min: 40, max: 1000 }, { k: 'min', type: 'number', label: 'Length (minutes)', def: 5, min: 0.5, max: 60 }, { k: 'noise', type: 'select', label: 'Background', def: 'none', options: [['none', 'None'], ['pink', 'Pink noise'], ['brown', 'Brown noise']] }, { k: 'vol', type: 'range', label: 'Level', def: -18, min: -40, max: -3, step: 1, suffix: ' dBFS' }], { hint: '5 minutes of stereo WAV is about 50 MB.' }),
  'dtmf-generator': gen(async (o, L) => {
    const keys = { 1: [697, 1209], 2: [697, 1336], 3: [697, 1477], A: [697, 1633], 4: [770, 1209], 5: [770, 1336], 6: [770, 1477], B: [770, 1633], 7: [852, 1209], 8: [852, 1336], 9: [852, 1477], C: [852, 1633], '*': [941, 1209], 0: [941, 1336], '#': [941, 1477], D: [941, 1633] };
    const seq = String(o.digits).toUpperCase().replace(/[^0-9A-D*#,]/g, ''); if (!seq) throw new Error('Enter digits 0–9, *, #, A–D (comma = pause).');
    const sr = 8000 * 2, tone = +o.tone / 1000, gap = +o.gap / 1000; const total = [...seq].reduce((a, c) => a + (c === ',' ? 0.5 : tone + gap), 0.1);
    const b = genBuf(sr, 1, total), d = b.getChannelData(0); let pos = Math.round(0.05 * sr);
    for (const c of seq) { if (c === ',') { pos += Math.round(0.5 * sr); continue; } const [lo, hi] = keys[c]; const n = Math.round(tone * sr); const seg = new Float32Array(n); for (let i = 0; i < n; i++) seg[i] = 0.35 * (Math.sin((2 * Math.PI * lo * i) / sr) + Math.sin((2 * Math.PI * hi * i) / sr)); L.fadeEdges(seg, sr, 0.004); d.set(seg, pos); pos += n + Math.round(gap * sr); }
    return audioResult(b, `dtmf-${seq.replace(/[*#,]/g, (m) => ({ '*': 'star', '#': 'hash', ',': '_' })[m])}.wav`, { stats: [['Tones', seq.replace(/,/g, '').length]] });
  }, [{ k: 'digits', type: 'text', label: 'Digits (0–9 * # A–D, comma = pause)', def: '555-0123'.replace('-', ',') }, { k: 'tone', type: 'range', label: 'Tone length', def: 120, min: 40, max: 500, step: 10, suffix: ' ms' }, { k: 'gap', type: 'range', label: 'Gap', def: 80, min: 40, max: 500, step: 10, suffix: ' ms' }]),

  /* ===== GIF ===== */
  'gif-frames': {
    in: 'file', accept: 'image/gif,.gif', hint: 'Animated GIF', live: true,
    opts: [{ k: 'fmt', type: 'select', label: 'Save frames as', def: 'image/png', options: [['image/png', 'PNG'], ['image/jpeg', 'JPG'], ['image/webp', 'WebP']] }, { k: 'every', type: 'number', label: 'Keep every Nth frame', def: 1, min: 1 }],
    fn: async (f, o) => {
      const { decodeGif } = await import('../../lib/imgfx.js'); const frames = await decodeGif(f); const n = Math.max(1, +o.every || 1);
      const pick = frames.filter((_, i) => i % n === 0).slice(0, 500); const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[o.fmt];
      const images = []; for (const [i, fr] of pick.entries()) { let c = fr.canvas; if (o.fmt === 'image/jpeg') { const w = canvasOf(c.width, c.height), x = w.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w.width, w.height); x.drawImage(c, 0, 0); c = w; } images.push({ name: `${baseName(f.name)}-${String(i * n + 1).padStart(4, '0')}.${ext}`, blob: await toBlob(c, o.fmt, 0.92), caption: `#${i * n + 1} · ${fr.delay} ms` }); }
      return { stats: [['Frames', frames.length], ['Size', `${frames[0].canvas.width}×${frames[0].canvas.height}`], ['Length', `${(frames.reduce((a, x) => a + x.delay, 0) / 1000).toFixed(2)} s`]], images, zipName: `${baseName(f.name)}-frames.zip`, note: frames.length / n > 500 ? 'Showing the first 500 frames.' : undefined };
    },
  },
  'gif-maker-media': {
    in: 'files', accept: 'image/*', hint: 'Add images in order: each becomes a frame', live: false, button: 'Make GIF',
    opts: [{ k: 'w', type: 'number', label: 'Width (px)', def: 480, min: 16, max: 1200 }, { k: 'delay', type: 'range', label: 'Frame time', def: 500, min: 20, max: 3000, step: 10, suffix: ' ms' }, { k: 'fit', type: 'select', label: 'Different sizes', def: 'contain', options: [['contain', 'Fit (letterbox)'], ['cover', 'Fill (crop)']] }, { k: 'bg', type: 'color', label: 'Background', def: '#ffffff' }, { k: 'boomerang', type: 'check', label: 'Boomerang (play forward then back)', def: false }, { k: 'colors', type: 'select', label: 'Colors', def: '256', options: [['256', '256 (best)'], ['128', '128'], ['64', '64 (smaller)'], ['32', '32']] }],
    fn: async (fs, o) => {
      const { loadImg } = await import('../../lib/util.js'); const { encodeGif } = await import('../../lib/imgfx.js');
      const imgs = []; for (const f of fs.slice(0, 300)) imgs.push(await loadImg(f));
      const W = Math.min(1200, Math.max(16, +o.w || 480)); const ar = (imgs[0].naturalHeight || imgs[0].height) / (imgs[0].naturalWidth || imgs[0].width); const H = Math.max(16, Math.round(W * ar));
      let frames = imgs.map((im) => { const c = canvasOf(W, H), x = c.getContext('2d'); x.fillStyle = o.bg; x.fillRect(0, 0, W, H); const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height; const s = o.fit === 'cover' ? Math.max(W / iw, H / ih) : Math.min(W / iw, H / ih); x.drawImage(im, (W - iw * s) / 2, (H - ih * s) / 2, iw * s, ih * s); return c; });
      if (o.boomerang && frames.length > 2) frames = [...frames, ...frames.slice(1, -1).reverse()];
      const blob = await encodeGif(frames, { delay: +o.delay, colors: +o.colors });
      return { images: [{ name: 'animation.gif', blob }], stats: [['Frames', frames.length], ['Size', `${W}×${H}`], ['File', fmtBytes(blob.size)]] };
    },
  },

  /* ===== video (frame-based) ===== */
  'video-inspector': {
    in: 'file', accept: VIDEO, hint: 'Any video: read on this device',
    fn: async (f) => {
      const v = await loadVideo(f);
      try {
        const head = new Uint8Array(await f.slice(0, 64).arrayBuffer()); const asc = (o, n) => String.fromCharCode(...head.slice(o, o + n));
        const container = asc(4, 4) === 'ftyp' ? `MP4 / QuickTime (${asc(8, 4).trim()})` : head[0] === 0x1a && head[1] === 0x45 ? 'Matroska / WebM' : asc(0, 4) === 'RIFF' ? 'AVI' : asc(0, 4) === 'OggS' ? 'Ogg' : 'Unknown';
        const fps = await measureFps(v); await seek(v, Math.min(v.duration / 2, 1));
        let hasAudio = null; try { const s = v.captureStream?.() ?? v.mozCaptureStream?.(); if (s) hasAudio = s.getAudioTracks().length > 0; } catch { /* ignore */ }
        if (hasAudio === null && 'webkitAudioDecodedByteCount' in v) hasAudio = v.webkitAudioDecodedByteCount > 0;
        const g = (a, b) => (b ? g(b, a % b) : a); const d = g(v.videoWidth, v.videoHeight);
        const frame = grab(v, 960);
        return {
          stats: [['Resolution', `${v.videoWidth}×${v.videoHeight}`], ['Duration', fmtT(v.duration)], ['Bitrate', `${((f.size * 8) / v.duration / 1e6).toFixed(2)} Mbps`], ['Frame rate', fps ? `~${fps} fps` : 'unknown']],
          rows: [['File', f.name], ['Size', fmtBytes(f.size)], ['MIME type', f.type || '(unknown)'], ['Container', container], ['Aspect ratio', `${v.videoWidth / d}:${v.videoHeight / d} (${(v.videoWidth / v.videoHeight).toFixed(3)})`], ['Orientation', v.videoWidth > v.videoHeight ? 'Landscape' : v.videoWidth < v.videoHeight ? 'Portrait' : 'Square'], ['Audio track', hasAudio == null ? 'Unknown' : hasAudio ? 'Yes' : 'No'], ['Last modified', new Date(f.lastModified).toLocaleString()]],
          images: [{ name: 'frame.png', blob: await toBlob(frame), caption: `Frame at ${stamp(v.currentTime)}` }],
          note: 'Codec names are not exposed by browsers; frame rate is measured during playback.',
        };
      } finally { URL.revokeObjectURL(v._url); }
    },
  },
  'video-frames': {
    in: 'file', accept: VIDEO, live: false, button: 'Extract frames',
    opts: [{ k: 'mode', type: 'select', label: 'Extract', def: 'every', options: [['every', 'One frame every N seconds'], ['count', 'N evenly spaced frames'], ['at', 'At specific times']] }, { k: 'sec', type: 'number', label: 'Every (seconds)', def: 2, min: 0.04, show: (v) => v.mode === 'every' }, { k: 'n', type: 'number', label: 'Number of frames', def: 12, min: 1, max: 300, show: (v) => v.mode === 'count' }, { k: 'times', type: 'text', label: 'Times (comma separated, e.g. 0:05, 1:30)', def: '0:01, 0:03', show: (v) => v.mode === 'at' }, { k: 'fmt', type: 'select', label: 'Format', def: 'image/jpeg', options: [['image/jpeg', 'JPG'], ['image/png', 'PNG'], ['image/webp', 'WebP']] }, { k: 'w', type: 'number', label: 'Max width (blank = original)', def: '' }],
    fn: async (f, o) => {
      const v = await loadVideo(f); try {
        const D = v.duration; let ts = o.mode === 'every' ? Array.from({ length: Math.min(300, Math.floor(D / Math.max(0.04, +o.sec)) + 1) }, (_, i) => i * +o.sec) : o.mode === 'count' ? ((N) => Array.from({ length: N }, (_, i) => (N === 1 ? D / 2 : (i * (D - 0.05)) / (N - 1))))(Math.max(1, Math.min(300, Math.floor(+o.n) || 1))) : o.times.split(',').map((x) => parseT(x)).filter((x) => Number.isFinite(x) && x <= D);
        if (!ts.length) throw new Error('No valid times inside the video.');
        ts = ts.filter((t) => t < D); const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[o.fmt]; const images = [];
        for (const t of ts) { await seek(v, t); images.push({ name: `${baseName(f.name)}-${stamp(t).replace(':', 'm')}s-${String(images.length + 1).padStart(3, '0')}.${ext}`, blob: await toBlob(grab(v, +o.w || 0), o.fmt, 0.92), caption: fmtT(t) }); }
        return { images, zipName: `${baseName(f.name)}-frames.zip`, stats: [['Frames', images.length], ['Size', `${v.videoWidth}×${v.videoHeight}`]] };
      } finally { URL.revokeObjectURL(v._url); }
    },
  },
  'video-thumbnails': {
    in: 'file', accept: VIDEO, live: false, button: 'Make contact sheet',
    opts: [{ k: 'cols', type: 'range', label: 'Columns', def: 4, min: 1, max: 8, step: 1 }, { k: 'rows', type: 'range', label: 'Rows', def: 4, min: 1, max: 10, step: 1 }, { k: 'w', type: 'number', label: 'Sheet width (px)', def: 1600, min: 400, max: 6000 }, { k: 'stamps', type: 'check', label: 'Timestamps', def: true }, { k: 'header', type: 'check', label: 'Header with file info', def: true }, { k: 'bg', type: 'color', label: 'Background', def: '#111111' }],
    fn: async (f, o) => {
      const v = await loadVideo(f); try {
        const n = o.cols * o.rows, gap = 8, W = Math.min(6000, +o.w || 1600), cw = (W - gap * (o.cols + 1)) / o.cols, ch = cw * (v.videoHeight / v.videoWidth), head = o.header ? 64 : 0;
        const c = canvasOf(W, head + gap + o.rows * (ch + gap)), x = c.getContext('2d'); x.fillStyle = o.bg; x.fillRect(0, 0, c.width, c.height);
        const light = parseInt(o.bg.slice(1), 16) > 0x888888; x.fillStyle = light ? '#111' : '#eee';
        if (o.header) { x.font = 'bold 20px system-ui, sans-serif'; x.fillText(f.name, gap * 2, 30); x.font = '14px system-ui, sans-serif'; x.fillText(`${fmtT(v.duration)} · ${v.videoWidth}×${v.videoHeight} · ${fmtBytes(f.size)}`, gap * 2, 52); }
        for (let i = 0; i < n; i++) {
          const t = ((i + 0.5) / n) * v.duration; await seek(v, t); const cx = gap + (i % o.cols) * (cw + gap), cy = head + gap + Math.floor(i / o.cols) * (ch + gap);
          x.drawImage(v, cx, cy, cw, ch);
          if (o.stamps) { const s = stamp(t); x.font = `bold ${Math.max(11, Math.round(cw / 16))}px system-ui, sans-serif`; const tw = x.measureText(s).width; x.fillStyle = 'rgba(0,0,0,.65)'; x.fillRect(cx + cw - tw - 12, cy + ch - 24, tw + 8, 20); x.fillStyle = '#fff'; x.fillText(s, cx + cw - tw - 8, cy + ch - 9); }
        }
        return { images: [{ name: `${baseName(f.name)}-thumbnails.jpg`, blob: await toBlob(c, 'image/jpeg', 0.9) }] };
      } finally { URL.revokeObjectURL(v._url); }
    },
  },
  'video-to-gif': {
    in: 'file', accept: VIDEO, live: false, button: 'Convert to GIF',
    opts: [{ k: 'start', type: 'text', label: 'Start (m:ss)', def: '0:00' }, { k: 'len', type: 'range', label: 'Length', def: 4, min: 0.5, max: 20, step: 0.5, suffix: ' s' }, { k: 'fps', type: 'range', label: 'Frames per second', def: 12, min: 4, max: 25, step: 1 }, { k: 'w', type: 'range', label: 'Width', def: 480, min: 120, max: 960, step: 20, suffix: ' px' }, { k: 'colors', type: 'select', label: 'Colors', def: '256', options: [['256', '256'], ['128', '128'], ['64', '64 (smaller)']] }, { k: 'boomerang', type: 'check', label: 'Boomerang loop', def: false }],
    fn: async (f, o) => {
      const v = await loadVideo(f); try {
        const s = parseT(o.start, 0); if (!Number.isFinite(s) || s >= v.duration) throw new Error(`Start must be before ${fmtT(v.duration)}.`);
        const end = Math.min(v.duration, s + +o.len), step = 1 / +o.fps; let frames = [];
        for (let t = s; t < end && frames.length < 500; t += step) { await seek(v, t); frames.push(grab(v, +o.w)); }
        if (o.boomerang && frames.length > 2) frames = [...frames, ...frames.slice(1, -1).reverse()];
        const { encodeGif } = await import('../../lib/imgfx.js'); const blob = await encodeGif(frames, { delay: Math.round(1000 / +o.fps), colors: +o.colors });
        return { images: [{ name: `${baseName(f.name)}.gif`, blob }], stats: [['Frames', frames.length], ['Size', `${frames[0].width}×${frames[0].height}`], ['File', fmtBytes(blob.size)]] };
      } finally { URL.revokeObjectURL(v._url); }
    },
  },
};
