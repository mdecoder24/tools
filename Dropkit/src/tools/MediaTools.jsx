// Video processing (canvas + MediaRecorder) and recorders (screen, webcam, voice, photo). All local.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Square, Pause, Download, X, Camera, Mic, Monitor, Video, RotateCcw } from 'lucide-react';
import { DropZone, toast } from '../components/ui.jsx';
import { downloadBlob, fmtBytes, baseName, encodeWAV, decodeAudio, fixDuration } from '../lib/util.js';
import { takePending } from '../lib/handoff.js';

/* ---------- shared ---------- */
const FORMATS = [
  ['mp4', 'MP4 (H.264)', ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4']],
  ['webm', 'WebM (VP9)', ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']],
];
const supported = (list) => (typeof MediaRecorder === 'undefined' ? null : list.find((m) => MediaRecorder.isTypeSupported(m)) ?? null);
function pickMime(pref = 'mp4') { const order = pref === 'webm' ? [FORMATS[1], FORMATS[0]] : FORMATS; for (const [k, , l] of order) { const m = supported(l); if (m) return { mime: m, ext: k }; } return null; }
const extFor = (mime) => (mime.startsWith('video/mp4') ? 'mp4' : mime.startsWith('audio/mp4') ? 'm4a' : mime.startsWith('audio/') ? 'webm' : 'webm');
const fmtT = (s) => { if (!Number.isFinite(s)) return '0:00'; const m = Math.floor(s / 60), x = Math.floor(s % 60); return `${m}:${String(x).padStart(2, '0')}`; };
const parseT = (s, d) => { if (s == null || String(s).trim() === '') return d; const p = String(s).split(':').map(Number); return p.some((x) => !Number.isFinite(x)) ? NaN : p.reduce((a, x) => a * 60 + x, 0); };
function useObjectUrl(blob) { const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]); useEffect(() => () => url && URL.revokeObjectURL(url), [url]); return url; }
function Result({ blob, name, kind = 'video', extra }) {
  const url = useObjectUrl(blob); if (!blob) return null;
  return (
    <div className="panel stack">
      {kind === 'video' ? <video src={url} controls playsInline style={{ width: '100%', maxHeight: 480, borderRadius: 10, background: '#000' }} /> : kind === 'audio' ? <audio src={url} controls style={{ width: '100%' }} /> : <img src={url} alt={name} style={{ maxWidth: '100%', borderRadius: 10 }} />}
      <div className="row"><button className="btn btn-lg btn-primary" onClick={() => downloadBlob(blob, name)}><Download size={16} />Download {name.split('.').pop().toUpperCase()} · {fmtBytes(blob.size)}</button>{extra}</div>
    </div>
  );
}
const Sel = ({ label, value, set, options }) => <label style={{ display: 'grid', gap: 4 }}><span className="label" style={{ margin: 0 }}>{label}</span><select className="field" value={value} onChange={(e) => set(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
const Inp = ({ label, value, set, ...p }) => <label style={{ display: 'grid', gap: 4 }}><span className="label" style={{ margin: 0 }}>{label}</span><input className="field" value={value} onChange={(e) => set(e.target.value)} {...p} /></label>;
const noMR = typeof window !== 'undefined' && typeof MediaRecorder === 'undefined';

/* ==================== video processor ==================== */
/** Plays the source through a canvas and re-records it. cfg(o, v) → { w, h, draw(ctx, v), start, end, rate, audio } */
async function processVideo(file, plan, { mime, bitrate, onProgress, signal }) {
  const v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; const url = URL.createObjectURL(file); v.src = url;
  await new Promise((ok, bad) => { v.onloadedmetadata = ok; v.onerror = () => bad(new Error('This browser cannot play that video. Try MP4 (H.264) or WebM.')); });
  await fixDuration(v);
  const p = plan(v); const W = Math.max(2, Math.round(p.w / 2) * 2), H = Math.max(2, Math.round(p.h / 2) * 2);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; const g = canvas.getContext('2d');
  const start = Math.max(0, p.start ?? 0), end = Math.min(v.duration, p.end ?? v.duration); if (end <= start) throw new Error('The selected range is empty.');
  const stream = canvas.captureStream(30);
  let actx = null;
  if (p.audio !== false) { try { actx = new AudioContext(); const src = actx.createMediaElementSource(v); const dest = actx.createMediaStreamDestination(); const gain = actx.createGain(); gain.gain.value = p.volume ?? 1; src.connect(gain).connect(dest); dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t)); } catch { /* no audio */ } } else v.muted = true;
  const br = typeof bitrate === 'function' ? bitrate(W, H) : bitrate;
  const rec = new MediaRecorder(stream, { mimeType: mime, ...(br ? { videoBitsPerSecond: Math.round(br) } : {}), audioBitsPerSecond: 128000 }); const chunks = []; rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise((ok) => { rec.onstop = ok; });
  v.currentTime = start; await new Promise((ok) => { v.onseeked = ok; });
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); p.draw(g, v, W, H);
  v.playbackRate = p.rate ?? 1; v.preservesPitch = true;
  const paint = () => { p.draw(g, v, W, H); onProgress?.((v.currentTime - start) / (end - start)); if (v.currentTime >= end || v.ended) { finish(); return; } if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(paint); else requestAnimationFrame(paint); };
  let done = false; const finish = () => { if (done) return; done = true; v.pause(); if (rec.state !== 'inactive') rec.stop(); };
  signal?.addEventListener('abort', finish);
  rec.start(500); await v.play(); paint();
  v.onended = finish;
  await stopped; actx?.close(); URL.revokeObjectURL(url); stream.getTracks().forEach((t) => t.stop());
  if (signal?.aborted) throw new Error('Cancelled.');
  return { blob: new Blob(chunks, { type: mime.split(';')[0] }), w: W, h: H, dur: (end - start) / (p.rate ?? 1) };
}
const VCFG = {
  'video-trim': { title: 'Trim', opts: { start: '0:00', end: '' }, plan: (o, v) => ({ w: v.videoWidth, h: v.videoHeight, start: parseT(o.start, 0), end: parseT(o.end, v.duration), draw: (g, vv, W, H) => g.drawImage(vv, 0, 0, W, H) }), validate: (o) => (Number.isNaN(parseT(o.start, 0)) || Number.isNaN(parseT(o.end, 0)) ? 'Use times like 1:05 or 65.' : null) },
  'video-crop': { title: 'Crop', opts: { aspect: '1:1', l: 0, r: 0, t: 0, b: 0 }, plan: (o, v) => {
    const vw = v.videoWidth, vh = v.videoHeight; let sx, sy, sw, sh;
    if (o.aspect === 'custom') { sx = (vw * o.l) / 100; sy = (vh * o.t) / 100; sw = vw * (1 - (+o.l + +o.r) / 100); sh = vh * (1 - (+o.t + +o.b) / 100); }
    else { const [a, b] = o.aspect.split(':').map(Number); const ar = a / b; if (vw / vh > ar) { sh = vh; sw = vh * ar; } else { sw = vw; sh = vw / ar; } sx = (vw - sw) / 2 + ((vw - sw) / 2) * (+o.pan / 100); sy = (vh - sh) / 2 + ((vh - sh) / 2) * (+o.pan / 100); }
    return { w: sw, h: sh, draw: (g, vv, W, H) => g.drawImage(vv, sx, sy, sw, sh, 0, 0, W, H) };
  } },
  'video-resize': { title: 'Resize', opts: { size: '720', fitMode: 'fit', bg: '#000000' }, plan: (o, v) => {
    const vw = v.videoWidth, vh = v.videoHeight; const presets = { 2160: [3840, 2160], 1080: [1920, 1080], 720: [1280, 720], 480: [854, 480], 360: [640, 360], sq: [1080, 1080], vert: [1080, 1920], ig: [1080, 1350] };
    let [W, H] = presets[o.size] ?? [vw, vh]; if (['2160', '1080', '720', '480', '360'].includes(o.size) && vh > vw) [W, H] = [H, W];
    if (o.fitMode === 'scale') { const k = Math.min(W, H) / Math.min(vw, vh); W = vw * k; H = vh * k; }
    return { w: W, h: H, draw: (g, vv, w, h) => { if (o.fitMode === 'scale') return g.drawImage(vv, 0, 0, w, h); const k = o.fitMode === 'fill' ? Math.max(w / vw, h / vh) : Math.min(w / vw, h / vh); g.fillStyle = o.bg; g.fillRect(0, 0, w, h); g.drawImage(vv, (w - vw * k) / 2, (h - vh * k) / 2, vw * k, vh * k); return undefined; } };
  } },
  'video-compress': { title: 'Compress', opts: { quality: 'medium', maxh: '720' }, plan: (o, v) => { const vw = v.videoWidth, vh = v.videoHeight; const k = o.maxh === 'keep' ? 1 : Math.min(1, +o.maxh / Math.min(vw, vh)); return { w: vw * k, h: vh * k, draw: (g, vv, W, H) => g.drawImage(vv, 0, 0, W, H) }; }, bitrate: (o, w, h) => ({ high: 0.12, medium: 0.07, low: 0.04, tiny: 0.022 })[o.quality] * w * h * 30 },
  'mute-video': { title: 'Remove audio', opts: {}, plan: (o, v) => ({ w: v.videoWidth, h: v.videoHeight, audio: false, draw: (g, vv, W, H) => g.drawImage(vv, 0, 0, W, H) }) },
  'video-rotate': { title: 'Rotate / flip', opts: { rot: '90', flipH: false, flipV: false }, plan: (o, v) => { const r = +o.rot, vw = v.videoWidth, vh = v.videoHeight, swap = r % 180 !== 0; return { w: swap ? vh : vw, h: swap ? vw : vh, draw: (g, vv, W, H) => { g.save(); g.translate(W / 2, H / 2); g.rotate((r * Math.PI) / 180); g.scale(o.flipH ? -1 : 1, o.flipV ? -1 : 1); g.drawImage(vv, -vw / 2, -vh / 2, vw, vh); g.restore(); } }; } },
  'video-speed': { title: 'Change speed', opts: { rate: '2' }, plan: (o, v) => ({ w: v.videoWidth, h: v.videoHeight, rate: +o.rate, audio: +o.rate <= 4 && +o.rate >= 0.25, draw: (g, vv, W, H) => g.drawImage(vv, 0, 0, W, H) }) },
  'video-converter': { title: 'Convert', opts: { quality: 'high' }, plan: (o, v) => ({ w: v.videoWidth, h: v.videoHeight, draw: (g, vv, W, H) => g.drawImage(vv, 0, 0, W, H) }), bitrate: (o, w, h) => ({ high: 0.12, medium: 0.07, low: 0.04 })[o.quality] * w * h * 30 },
};

export function VideoTool({ slug }) {
  const cfg = VCFG[slug];
  const [file, setFile] = useState(null); const [o, setO] = useState({ fmt: pickMime('mp4')?.ext ?? 'webm', ...cfg.opts });
  const [prog, setProg] = useState(null); const [res, setRes] = useState(null); const [err, setErr] = useState(''); const [meta, setMeta] = useState(null);
  const abort = useRef(null); const src = useObjectUrl(file);
  const set = (k) => (v) => setO((x) => ({ ...x, [k]: v }));
  useEffect(() => { const f = takePending('files')?.files[0]; if (f) setFile(f); }, []);
  useEffect(() => () => abort.current?.abort(), []);
  const run = async () => {
    setErr(''); setRes(null); const bad = cfg.validate?.(o); if (bad) return setErr(bad);
    const pm = pickMime(o.fmt); if (!pm) return setErr('This browser cannot record video (MediaRecorder is missing).');
    if (o.fmt === 'mp4' && pm.ext !== 'mp4') toast('MP4 recording is not supported here, using WebM.');
    abort.current = new AbortController(); setProg(0);
    try {
      const out = await processVideo(file, (v) => cfg.plan(o, v), { mime: pm.mime, bitrate: cfg.bitrate ? (w, h) => cfg.bitrate(o, w, h) : undefined, onProgress: setProg, signal: abort.current.signal });
      const tag = { 'mute-video': 'muted', 'video-compress': 'compressed', 'video-converter': 'converted' }[slug] ?? slug.replace('video-', '');
      setRes({ ...out, name: `${baseName(file.name)}-${tag}.${extFor(pm.mime)}` });
    } catch (e) { setErr(e.message); }
    setProg(null); return undefined;
  };
  const opts = {
    'video-trim': <><Inp label="Start (m:ss)" value={o.start} set={set('start')} /><Inp label="End (blank = end)" value={o.end} set={set('end')} placeholder={meta ? fmtT(meta.d) : ''} /></>,
    'video-crop': <><Sel label="Aspect ratio" value={o.aspect} set={set('aspect')} options={[['1:1', 'Square 1:1'], ['9:16', 'Vertical 9:16'], ['4:5', 'Portrait 4:5'], ['16:9', 'Wide 16:9'], ['4:3', '4:3'], ['21:9', 'Cinema 21:9'], ['custom', 'Custom margins']]} />
      {o.aspect === 'custom' ? ['l', 'r', 't', 'b'].map((k) => <Inp key={k} label={`${{ l: 'Left', r: 'Right', t: 'Top', b: 'Bottom' }[k]} (%)`} type="number" min={0} max={45} value={o[k]} set={set(k)} />) : <label style={{ display: 'grid', gap: 4 }}><span className="label" style={{ margin: 0 }}>Position</span><input type="range" min={-100} max={100} value={o.pan ?? 0} onChange={(e) => set('pan')(e.target.value)} /></label>}</>,
    'video-resize': <><Sel label="Size" value={o.size} set={set('size')} options={[['2160', '4K (2160p)'], ['1080', '1080p'], ['720', '720p'], ['480', '480p'], ['360', '360p'], ['sq', 'Square 1080×1080'], ['vert', 'Vertical 1080×1920'], ['ig', 'Portrait 1080×1350']]} /><Sel label="Fit" value={o.fitMode} set={set('fitMode')} options={[['fit', 'Fit (add bars)'], ['fill', 'Fill (crop)'], ['scale', 'Scale, keep aspect']]} />{o.fitMode === 'fit' && <label style={{ display: 'grid', gap: 4 }}><span className="label" style={{ margin: 0 }}>Bar color</span><input type="color" value={o.bg} onChange={(e) => set('bg')(e.target.value)} /></label>}</>,
    'video-compress': <><Sel label="Quality" value={o.quality} set={set('quality')} options={[['high', 'High'], ['medium', 'Medium (recommended)'], ['low', 'Low'], ['tiny', 'Smallest']]} /><Sel label="Max resolution" value={o.maxh} set={set('maxh')} options={[['keep', 'Keep'], ['1080', '1080p'], ['720', '720p'], ['480', '480p'], ['360', '360p']]} /></>,
    'video-rotate': <><Sel label="Rotate" value={o.rot} set={set('rot')} options={[['0', 'No rotation'], ['90', '90° clockwise'], ['180', '180°'], ['270', '90° counter-clockwise']]} /><label className="check"><input type="checkbox" checked={o.flipH} onChange={(e) => set('flipH')(e.target.checked)} />Flip horizontally</label><label className="check"><input type="checkbox" checked={o.flipV} onChange={(e) => set('flipV')(e.target.checked)} />Flip vertically</label></>,
    'video-speed': <Sel label="Speed" value={o.rate} set={set('rate')} options={[['0.25', '0.25× (slow motion)'], ['0.5', '0.5×'], ['0.75', '0.75×'], ['1.25', '1.25×'], ['1.5', '1.5×'], ['2', '2×'], ['3', '3×'], ['4', '4×'], ['8', '8× (no audio)'], ['16', '16× (no audio)']]} />,
    'video-converter': <Sel label="Quality" value={o.quality} set={set('quality')} options={[['high', 'High'], ['medium', 'Medium'], ['low', 'Low']]} />,
    'mute-video': null,
  }[slug];
  const fmts = FORMATS.filter(([, , l]) => supported(l));
  if (noMR) return <div className="err">This browser cannot record video (MediaRecorder is missing). Try a recent Chrome, Edge, Firefox or Safari.</div>;
  return (
    <div className="stack">
      {!file ? <DropZone accept="video/*,.mp4,.webm,.mov,.mkv,.m4v" onFiles={(f) => { setFile(f[0]); setRes(null); setErr(''); }} hint="MP4, WebM or MOV: processed on this device, never uploaded" />
        : <div className="file-row"><span className="name">{file.name}</span><span className="muted">{fmtBytes(file.size)}{meta ? ` · ${meta.w}×${meta.h} · ${fmtT(meta.d)}` : ''}</span><button className="icon-btn" aria-label="Remove" onClick={() => { abort.current?.abort(); setFile(null); setRes(null); setMeta(null); }}><X size={14} /></button></div>}
      {file && <video src={src} controls playsInline onLoadedMetadata={async (e) => { const el = e.target; await fixDuration(el); setMeta({ w: el.videoWidth, h: el.videoHeight, d: el.duration }); }} style={{ width: '100%', maxHeight: 360, borderRadius: 10, background: '#000' }} />}
      <div className="panel" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 12, alignItems: 'end' }}>
        {opts}
        {fmts.length > 1 && <Sel label="Output format" value={o.fmt} set={set('fmt')} options={fmts.map(([k, l]) => [k, l])} />}
      </div>
      <div className="row">
        {prog == null ? <button className="btn btn-lg btn-primary" disabled={!file} onClick={run}><Play size={16} />{cfg.title}</button>
          : <><button className="btn btn-lg btn-secondary" onClick={() => abort.current?.abort()}><X size={16} />Cancel</button><div style={{ flex: 1, height: 10, background: 'rgba(127,127,127,.2)', borderRadius: 5, overflow: 'hidden' }}><div style={{ width: `${Math.round(prog * 100)}%`, height: '100%', background: 'var(--accent, #ffd400)', transition: 'width .2s' }} /></div><span className="muted">{Math.round(prog * 100)}%</span></>}
      </div>
      <p className="muted" style={{ fontSize: 12 }}>The video is re-encoded by your browser while it plays, so processing takes about as long as the clip{slug === 'video-speed' ? ' at the new speed' : ''}. Keep this tab visible until it finishes.</p>
      {err && <div className="err">{err}</div>}
      {res && <Result blob={res.blob} name={res.name} extra={<span className="muted">{res.w}×{res.h} · {fmtT(res.dur)}{file ? ` · ${res.blob.size < file.size ? `${Math.round((1 - res.blob.size / file.size) * 100)}% smaller` : `${Math.round((res.blob.size / file.size - 1) * 100)}% larger`}` : ''}</span>} />}
    </div>
  );
}

/* ==================== recorders ==================== */
function useRecorder() {
  const [state, setState] = useState('idle'); const [blob, setBlob] = useState(null); const [elapsed, setElapsed] = useState(0);
  const rec = useRef(null); const chunks = useRef([]); const t0 = useRef(0); const acc = useRef(0); const cleanupRef = useRef(null);
  useEffect(() => { if (state !== 'recording') return undefined; const id = setInterval(() => setElapsed(acc.current + (performance.now() - t0.current) / 1000), 200); return () => clearInterval(id); }, [state]);
  // Leaving the page mid-recording must release the camera, microphone and screen capture.
  useEffect(() => () => {
    const r = rec.current; if (!r) return;
    r.ondataavailable = null; r.onstop = null;
    if (r.state !== 'inactive') r.stop();
    r.stream.getTracks().forEach((t) => t.stop());
    cleanupRef.current?.(); cleanupRef.current = null;
  }, []);
  return {
    state, blob, elapsed, setBlob,
    start(stream, mime, opts = {}, cleanup) {
      cleanupRef.current = cleanup; chunks.current = []; setBlob(null); acc.current = 0; setElapsed(0);
      const r = new MediaRecorder(stream, { mimeType: mime, ...opts }); rec.current = r;
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => { setBlob(new Blob(chunks.current, { type: mime.split(';')[0] })); setState('idle'); stream.getTracks().forEach((t) => t.stop()); cleanupRef.current?.(); cleanupRef.current = null; };
      r.start(1000); t0.current = performance.now(); setState('recording');
      stream.getVideoTracks()[0]?.addEventListener('ended', () => r.state !== 'inactive' && r.stop());
    },
    pause() { if (rec.current?.state === 'recording') { rec.current.pause(); acc.current += (performance.now() - t0.current) / 1000; setState('paused'); } },
    resume() { if (rec.current?.state === 'paused') { rec.current.resume(); t0.current = performance.now(); setState('recording'); } },
    stop() { if (rec.current && rec.current.state !== 'inactive') rec.current.stop(); },
  };
}
const RecDot = ({ on }) => <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: on ? '#e5484d' : '#888', animation: on ? 'pulse 1s infinite' : 'none', marginRight: 6 }} />;
const permErr = (e, what) => (e.name === 'NotAllowedError' ? `${what} permission was denied or cancelled. You can allow it from the browser’s site settings.` : e.name === 'NotFoundError' ? `No ${what.toLowerCase()} device was found.` : e.message);
function Controls({ r, onStart, startLabel, startIcon, disabled }) {
  return (
    <div className="row" style={{ justifyContent: 'center' }}>
      {r.state === 'idle' ? <button className="btn btn-lg btn-primary" onClick={onStart} disabled={disabled}>{startIcon}{startLabel}</button>
        : <>
          <span style={{ fontVariantNumeric: 'tabular-nums', fontSize: 22, fontWeight: 700, minWidth: 90 }}><RecDot on={r.state === 'recording'} />{fmtT(r.elapsed)}</span>
          {r.state === 'recording' ? <button className="btn btn-lg btn-secondary" onClick={r.pause}><Pause size={16} />Pause</button> : <button className="btn btn-lg btn-secondary" onClick={r.resume}><Play size={16} />Resume</button>}
          <button className="btn btn-lg btn-primary" onClick={r.stop}><Square size={16} />Stop</button>
        </>}
    </div>
  );
}

export function ScreenRecorder() {
  const r = useRecorder(); const [mic, setMic] = useState(false); const [sys, setSys] = useState(true); const [fmt, setFmt] = useState(pickMime('webm')?.ext ?? 'webm'); const [err, setErr] = useState(''); const [count, setCount] = useState(0);
  const live = useRef(null);
  const start = async () => {
    setErr('');
    if (!navigator.mediaDevices?.getDisplayMedia) return setErr('Screen recording is not supported in this browser (it is not available on most phones).');
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: sys });
      const tracks = [...screen.getVideoTracks()]; const audios = screen.getAudioTracks();
      let micStream = null; if (mic) { try { micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (e) { toast(permErr(e, 'Microphone')); } }
      const srcs = [...(audios.length ? [new MediaStream(audios)] : []), ...(micStream ? [micStream] : [])];
      if (srcs.length === 1) tracks.push(...srcs[0].getAudioTracks());
      else if (srcs.length > 1) { const ac = new AudioContext(); const dest = ac.createMediaStreamDestination(); srcs.forEach((s) => ac.createMediaStreamSource(s).connect(dest)); tracks.push(...dest.stream.getAudioTracks()); }
      const stream = new MediaStream(tracks); const cleanup = new MediaStream([...screen.getTracks(), ...(micStream?.getTracks() ?? []), ...tracks]);
      for (let i = 3; i > 0; i--) { setCount(i); await new Promise((ok) => setTimeout(ok, 800)); } setCount(0);
      if (live.current) { live.current.srcObject = new MediaStream(screen.getVideoTracks()); live.current.play().catch(() => {}); }
      const pm = pickMime(fmt); r.start(stream, pm.mime, { videoBitsPerSecond: 6e6 }, () => cleanup.getTracks().forEach((t) => t.stop()));
    } catch (e) { if (e.name !== 'NotAllowedError' || !/denied by system/i.test(e.message)) setErr(e.name === 'NotAllowedError' ? 'Screen sharing was cancelled.' : e.message); }
    return undefined;
  };
  const fmts = FORMATS.filter(([, , l]) => supported(l));
  if (noMR) return <div className="err">This browser cannot record (MediaRecorder is missing).</div>;
  return (
    <div className="stack">
      <div className="panel stack" style={{ textAlign: 'center' }}>
        <Monitor size={40} style={{ margin: '0 auto', opacity: 0.6 }} />
        {count > 0 ? <div style={{ fontSize: 64, fontWeight: 800 }}>{count}</div> : <Controls r={r} onStart={start} startLabel="Start recording" startIcon={<Video size={16} />} />}
        {r.state === 'idle' && count === 0 && <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
          <label className="check"><input type="checkbox" checked={sys} onChange={(e) => setSys(e.target.checked)} />Tab / system audio</label>
          <label className="check"><input type="checkbox" checked={mic} onChange={(e) => setMic(e.target.checked)} />Microphone</label>
          {fmts.length > 1 && <select className="field" aria-label="Format" style={{ width: 160 }} value={fmt} onChange={(e) => setFmt(e.target.value)}>{fmts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
        </div>}
        <video ref={live} muted playsInline style={{ width: '100%', maxHeight: 300, borderRadius: 10, background: '#000', display: r.state === 'idle' ? 'none' : 'block' }} />
        <p className="muted" style={{ fontSize: 12 }}>Choose a tab, window or the whole screen in the browser’s picker. System audio is available when sharing a tab (and the full screen on Windows / ChromeOS). The recording stays on this device.</p>
      </div>
      {err && <div className="err">{err}</div>}
      {r.blob && <Result blob={r.blob} name={`screen-recording-${new Date().toLocaleString('sv').replace(/[: ]/g, '-')}.${extFor(r.blob.type)}`} />}
    </div>
  );
}

function useDevices(kind) {
  const [list, setList] = useState([]);
  const refresh = async () => { try { const d = await navigator.mediaDevices.enumerateDevices(); setList(d.filter((x) => x.kind === kind && x.deviceId)); } catch { /* ignore */ } };
  useEffect(() => { refresh(); navigator.mediaDevices?.addEventListener?.('devicechange', refresh); return () => navigator.mediaDevices?.removeEventListener?.('devicechange', refresh); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return [list, refresh];
}
function useCamera({ audio = false, res = '720', device = '' } = {}) {
  const [stream, setStream] = useState(null); const [err, setErr] = useState('');
  const open = async () => {
    setErr(''); stream?.getTracks().forEach((t) => t.stop());
    if (!navigator.mediaDevices?.getUserMedia) { setErr('Camera access is not available in this browser.'); return null; }
    const [w, h] = { 480: [640, 480], 720: [1280, 720], 1080: [1920, 1080], 2160: [3840, 2160] }[res] ?? [1280, 720];
    try { const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: w }, height: { ideal: h }, ...(device ? { deviceId: { exact: device } } : { facingMode: 'user' }) }, audio: audio ? { echoCancellation: true, noiseSuppression: true } : false }); setStream(s); return s; }
    catch (e) { setErr(permErr(e, 'Camera')); return null; }
  };
  const close = () => { stream?.getTracks().forEach((t) => t.stop()); setStream(null); };
  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream]);
  return { stream, err, open, close };
}
function LiveVideo({ stream, mirror, filter }) { const v = useRef(null); useEffect(() => { if (v.current && stream) { v.current.srcObject = stream; v.current.play().catch(() => {}); } }, [stream]); return <video ref={v} muted playsInline style={{ width: '100%', maxHeight: 440, borderRadius: 12, background: '#000', transform: mirror ? 'scaleX(-1)' : undefined, filter }} />; }

export function WebcamRecorder() {
  const [res, setRes] = useState('720'); const [device, setDevice] = useState(''); const [mirror, setMirror] = useState(true); const [mic, setMic] = useState(true); const [fmt, setFmt] = useState(pickMime('mp4')?.ext ?? 'webm');
  const cam = useCamera({ audio: mic, res, device }); const r = useRecorder(); const [cams, refresh] = useDevices('videoinput');
  const fmts = FORMATS.filter(([, , l]) => supported(l));
  if (noMR) return <div className="err">This browser cannot record (MediaRecorder is missing).</div>;
  return (
    <div className="stack">
      <div className="panel stack" style={{ textAlign: 'center' }}>
        {cam.stream ? <LiveVideo stream={cam.stream} mirror={mirror} /> : <div style={{ padding: 30 }}><Camera size={40} style={{ opacity: 0.6 }} /><p className="muted">The camera turns on only when you click below. Video never leaves this device.</p></div>}
        {!cam.stream ? <div className="row" style={{ justifyContent: 'center' }}><button className="btn btn-lg btn-primary" onClick={async () => { await cam.open(); refresh(); }}><Camera size={16} />Turn on camera</button></div>
          : <Controls r={r} onStart={() => { const pm = pickMime(fmt); const s = cam.stream.clone(); r.start(s, pm.mime, { videoBitsPerSecond: 5e6 }); }} startLabel="Record" startIcon={<Video size={16} />} />}
        {r.state === 'idle' && <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
          {cams.length > 1 && <select className="field" aria-label="Camera" style={{ width: 200 }} value={device} onChange={(e) => { setDevice(e.target.value); setTimeout(cam.open, 0); }}><option value="">Default camera</option>{cams.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}</select>}
          <select className="field" aria-label="Resolution" style={{ width: 120 }} value={res} onChange={(e) => { setRes(e.target.value); if (cam.stream) setTimeout(cam.open, 0); }}>{[['480', '480p'], ['720', '720p'], ['1080', '1080p'], ['2160', '4K']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <label className="check"><input type="checkbox" checked={mic} onChange={(e) => { setMic(e.target.checked); if (cam.stream) setTimeout(cam.open, 0); }} />Microphone</label>
          <label className="check"><input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} />Mirror preview</label>
          {fmts.length > 1 && <select className="field" aria-label="Format" style={{ width: 160 }} value={fmt} onChange={(e) => setFmt(e.target.value)}>{fmts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
          {cam.stream && <button className="btn btn-secondary" onClick={cam.close}>Turn off camera</button>}
        </div>}
      </div>
      {cam.err && <div className="err">{cam.err}</div>}
      {r.blob && <Result blob={r.blob} name={`webcam-${new Date().toLocaleString('sv').replace(/[: ]/g, '-')}.${extFor(r.blob.type)}`} />}
    </div>
  );
}

export function VoiceRecorder() {
  const r = useRecorder(); const [level, setLevel] = useState(0); const [err, setErr] = useState(''); const [ns, setNs] = useState(true); const [wav, setWav] = useState(null); const [conv, setConv] = useState(false);
  const [mics, refresh] = useDevices('audioinput'); const [device, setDevice] = useState('');
  const meter = useRef(null);
  useEffect(() => () => meter.current?.(), []);
  const start = async () => {
    setErr(''); setWav(null);
    if (!navigator.mediaDevices?.getUserMedia) return setErr('Microphone access is not available in this browser.');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: ns, noiseSuppression: ns, autoGainControl: ns, ...(device ? { deviceId: { exact: device } } : {}) } }); refresh();
      const ac = new AudioContext(); const an = ac.createAnalyser(); an.fftSize = 1024; ac.createMediaStreamSource(s).connect(an); const buf = new Float32Array(an.fftSize); let raf;
      const loop = () => { an.getFloatTimeDomainData(buf); let p = 0; for (const x of buf) p = Math.max(p, Math.abs(x)); setLevel((l) => Math.max(p, l * 0.85)); raf = requestAnimationFrame(loop); }; loop();
      meter.current = () => { cancelAnimationFrame(raf); if (ac.state !== 'closed') ac.close(); setLevel(0); };
      s.getAudioTracks()[0].addEventListener('ended', () => meter.current?.());
      const mime = supported(['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']);
      r.start(s, mime, { audioBitsPerSecond: 128000 }, () => meter.current?.());
    } catch (e) { setErr(permErr(e, 'Microphone')); }
    return undefined;
  };
  const toWav = async () => { setConv(true); try { const buf = await decodeAudio(new File([r.blob], 'rec')); setWav(encodeWAV(buf)); } catch (e) { setErr(e.message); } setConv(false); };
  if (noMR) return <div className="err">This browser cannot record (MediaRecorder is missing).</div>;
  const db = level > 0 ? 20 * Math.log10(level) : -60;
  return (
    <div className="stack">
      <div className="panel stack" style={{ textAlign: 'center', padding: '26px 12px' }}>
        <Mic size={40} style={{ margin: '0 auto', opacity: r.state === 'recording' ? 1 : 0.6, color: r.state === 'recording' ? '#e5484d' : undefined }} />
        <div style={{ height: 12, background: 'rgba(127,127,127,.2)', borderRadius: 6, overflow: 'hidden', maxWidth: 420, width: '100%', margin: '0 auto' }}><div style={{ height: '100%', width: `${Math.max(0, Math.min(100, ((db + 60) / 60) * 100))}%`, background: db > -3 ? '#e5484d' : db > -12 ? '#f0a020' : '#2fbf71', transition: 'width .05s' }} /></div>
        <Controls r={r} onStart={start} startLabel="Start recording" startIcon={<Mic size={16} />} />
        {r.state === 'idle' && <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
          {mics.length > 1 && <select className="field" aria-label="Microphone" style={{ width: 220 }} value={device} onChange={(e) => setDevice(e.target.value)}><option value="">Default microphone</option>{mics.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}</select>}
          <label className="check"><input type="checkbox" checked={ns} onChange={(e) => setNs(e.target.checked)} />Noise suppression & echo cancellation</label>
        </div>}
        <p className="muted" style={{ fontSize: 12 }}>Recording happens in this browser; nothing is uploaded.</p>
      </div>
      {err && <div className="err">{err}</div>}
      {r.blob && <Result kind="audio" blob={r.blob} name={`voice-${new Date().toLocaleString('sv').replace(/[: ]/g, '-')}.${extFor(r.blob.type)}`} extra={wav ? <button className="btn btn-lg btn-secondary" onClick={() => downloadBlob(wav, 'voice-recording.wav')}><Download size={16} />WAV · {fmtBytes(wav.size)}</button> : <button className="btn btn-lg btn-secondary" disabled={conv} onClick={toWav}>{conv ? 'Converting…' : 'Convert to WAV'}</button>} />}
    </div>
  );
}

const FILTERS = [['none', 'None'], ['grayscale(1)', 'B&W'], ['sepia(.8)', 'Sepia'], ['contrast(1.3) saturate(1.4)', 'Vivid'], ['brightness(1.1) contrast(.9) saturate(.8)', 'Soft'], ['saturate(1.6) hue-rotate(-10deg)', 'Warm'], ['saturate(1.2) hue-rotate(15deg) brightness(1.05)', 'Cool'], ['contrast(1.6) grayscale(1)', 'Noir'], ['invert(1)', 'Invert']];
export function WebcamPhoto() {
  const [res, setRes] = useState('1080'); const [mirror, setMirror] = useState(true); const [filter, setFilter] = useState('none'); const [timer, setTimer] = useState(0); const [fmt, setFmt] = useState('image/jpeg');
  const cam = useCamera({ res }); const [shots, setShots] = useState([]); const [count, setCount] = useState(0); const [flash, setFlash] = useState(false);
  const urls = useMemo(() => shots.map((s) => URL.createObjectURL(s.blob)), [shots]); useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  const snap = async () => {
    for (let i = timer; i > 0; i--) { setCount(i); await new Promise((ok) => setTimeout(ok, 1000)); } setCount(0);
    const track = cam.stream.getVideoTracks()[0]; const v = document.createElement('video'); v.srcObject = new MediaStream([track]); v.muted = true; await v.play();
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; const g = c.getContext('2d');
    if (mirror) { g.translate(c.width, 0); g.scale(-1, 1); } if (filter !== 'none') g.filter = filter; g.drawImage(v, 0, 0); v.pause();
    const blob = await new Promise((ok) => c.toBlob(ok, fmt, 0.92)); setShots((s) => [{ blob, w: c.width, h: c.height, at: new Date() }, ...s].slice(0, 30));
    setFlash(true); setTimeout(() => setFlash(false), 150);
  };
  return (
    <div className="stack">
      <div className="panel stack" style={{ textAlign: 'center', position: 'relative' }}>
        {cam.stream ? <div style={{ position: 'relative' }}><LiveVideo stream={cam.stream} mirror={mirror} filter={filter === 'none' ? undefined : filter} />{count > 0 && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 96, fontWeight: 800, color: '#fff', textShadow: '0 2px 12px #000' }}>{count}</div>}{flash && <div style={{ position: 'absolute', inset: 0, background: '#fff', opacity: 0.8, borderRadius: 12 }} />}</div>
          : <div style={{ padding: 30 }}><Camera size={40} style={{ opacity: 0.6 }} /><p className="muted">The camera turns on only when you click below. Photos stay on this device.</p></div>}
        <div className="row" style={{ justifyContent: 'center' }}>
          {!cam.stream ? <button className="btn btn-lg btn-primary" onClick={cam.open}><Camera size={16} />Turn on camera</button>
            : <><button className="btn btn-lg btn-primary" onClick={snap} disabled={count > 0}><Camera size={16} />Take photo</button><button className="btn btn-lg btn-secondary" onClick={cam.close}>Turn off</button></>}
        </div>
        <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
          <select className="field" style={{ width: 130 }} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter">{FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <select className="field" style={{ width: 120 }} value={timer} onChange={(e) => setTimer(+e.target.value)} aria-label="Self-timer">{[0, 3, 5, 10].map((t) => <option key={t} value={t}>{t ? `${t}s timer` : 'No timer'}</option>)}</select>
          <select className="field" style={{ width: 110 }} value={res} onChange={(e) => { setRes(e.target.value); if (cam.stream) setTimeout(cam.open, 0); }} aria-label="Resolution">{[['720', '720p'], ['1080', '1080p'], ['2160', '4K']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <select className="field" style={{ width: 100 }} value={fmt} onChange={(e) => setFmt(e.target.value)} aria-label="Format"><option value="image/jpeg">JPG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select>
          <label className="check"><input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} />Mirror</label>
        </div>
      </div>
      {cam.err && <div className="err">{cam.err}</div>}
      {shots.length > 0 && (
        <div className="panel">
          <div className="row" style={{ justifyContent: 'space-between' }}><b>{shots.length} photo{shots.length > 1 ? 's' : ''}</b><button className="btn btn-sm btn-secondary" onClick={() => setShots([])}><RotateCcw size={13} />Clear</button></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10, marginTop: 10 }}>
            {shots.map((s, i) => <div key={urls[i]} className="stack" style={{ gap: 6 }}><img src={urls[i]} alt={`Photo ${i + 1}`} style={{ width: '100%', borderRadius: 8 }} /><button className="btn btn-sm btn-primary" onClick={() => downloadBlob(s.blob, `photo-${s.at.toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${fmt.split('/')[1].replace('jpeg', 'jpg')}`)}><Download size={13} />{s.w}×{s.h} · {fmtBytes(s.blob.size)}</button></div>)}
          </div>
        </div>
      )}
    </div>
  );
}

const mk = (slug) => { const C = () => <VideoTool slug={slug} />; C.displayName = `VideoTool(${slug})`; return C; };
export const VideoTrim = mk('video-trim'); export const VideoCrop = mk('video-crop'); export const VideoResize = mk('video-resize'); export const VideoCompress = mk('video-compress');
export const MuteVideo = mk('mute-video'); export const VideoRotate = mk('video-rotate'); export const VideoSpeed = mk('video-speed'); export const VideoConverter = mk('video-converter');
