import { useEffect, useMemo, useState } from 'react';
import { Download, RotateCcw, RotateCw, FlipHorizontal, FlipVertical, X } from 'lucide-react';
import { DropZone, download, fmtBytes, CopyBtn } from '../components/ui.jsx';
import { takePending } from '../lib/handoff.js';

const FORMATS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' };

function loadImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => res({ img, url });
    img.onerror = () => rej(new Error('This file could not be read as an image.'));
    img.src = url;
  });
}

function canvasBlob(canvas, type, quality) {
  return new Promise((res) => canvas.toBlob((b) => res(b), type, quality));
}

function baseName(n) {
  return n.replace(/\.[^.]+$/, '');
}

// Shared hook: one image from drop/handoff, with loaded <img>.
function useImageFile() {
  const [file, setFile] = useState(null);
  const [img, setImg] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    const p = takePending('files');
    if (p?.files[0]?.type.startsWith('image/')) setFile(p.files[0]);
  }, []);
  useEffect(() => {
    if (!file) return;
    let url;
    setErr('');
    loadImage(file).then((r) => { url = r.url; setImg(r.img); }).catch((e) => { setErr(e.message); setImg(null); });
    return () => url && URL.revokeObjectURL(url);
  }, [file]);
  return { file, setFile, img, err, reset: () => { setFile(null); setImg(null); } };
}

function FileHeader({ file, img, onReset }) {
  return (
    <div className="file-row">
      <span className="name">{file.name}</span>
      <span className="muted">{img ? `${img.naturalWidth}×${img.naturalHeight} · ` : ''}{fmtBytes(file.size)}</span>
      <button className="icon-btn" aria-label="Remove file" onClick={onReset}><X size={14} /></button>
    </div>
  );
}

function Start({ onFiles, hint }) {
  return <DropZone accept="image/*" onFiles={(f) => f[0] && onFiles(f[0])} hint={hint ?? 'PNG, JPEG, WebP, AVIF, GIF, BMP · processed on this device'} />;
}

function FormatPicker({ value, onChange, withAvif = true }) {
  const opts = Object.keys(FORMATS).filter((f) => withAvif || f !== 'image/avif');
  return (
    <div className="tabs">
      {opts.map((f) => <button key={f} className={value === f ? 'on' : ''} onClick={() => onChange(f)}>{FORMATS[f].toUpperCase()}</button>)}
    </div>
  );
}

export function ImageCompress() {
  const { file, setFile, img, err, reset } = useImageFile();
  const [quality, setQuality] = useState(0.75);
  const [type, setType] = useState('image/webp');
  const [out, setOut] = useState(null);

  useEffect(() => {
    if (!img) return;
    let cancelled = false;
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.drawImage(img, 0, 0);
    const timer = setTimeout(async () => {
      const b = await canvasBlob(c, type, quality);
      if (!cancelled && b) setOut((prev) => { if (prev) URL.revokeObjectURL(prev.url); return { blob: b, url: URL.createObjectURL(b), actual: b.type }; });
    }, 120);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [img, quality, type]);

  if (!file) return <Start onFiles={setFile} />;
  const saved = out ? 1 - out.blob.size / file.size : 0;
  return (
    <div className="stack">
      <FileHeader file={file} img={img} onReset={reset} />
      {err && <div className="err">{err}</div>}
      <div className="panel">
        <div className="grid2">
          <div>
            <span className="label">Format</span>
            <FormatPicker value={type} onChange={setType} />
          </div>
          <div>
            <span className="label">Quality · {Math.round(quality * 100)}%</span>
            <input type="range" min="0.05" max="1" step="0.01" value={quality} onChange={(e) => setQuality(+e.target.value)} disabled={type === 'image/png'} />
          </div>
        </div>
        {type === 'image/png' && <p className="muted" style={{ marginTop: 8, fontSize: 12 }}>PNG is lossless, so quality has no effect.</p>}
      </div>
      {out && (
        <>
          <div className="stat-grid">
            <div className="stat"><b>{fmtBytes(file.size)}</b><span>Original</span></div>
            <div className="stat"><b>{fmtBytes(out.blob.size)}</b><span>Compressed</span></div>
            <div className="stat"><b style={{ color: saved > 0 ? 'var(--success)' : 'var(--danger)' }}>{saved > 0 ? '−' : '+'}{Math.abs(Math.round(saved * 100))}%</b><span>{saved > 0 ? 'Smaller' : 'Larger: try a lower quality'}</span></div>
          </div>
          {out.actual !== type && <div className="err">This browser can’t encode {FORMATS[type].toUpperCase()}; it produced {out.actual} instead.</div>}
          <div className="panel"><img className="preview-img" src={out.url} alt="Compressed preview" /></div>
          <button className="btn btn-lg btn-primary" onClick={() => download(out.blob, `${baseName(file.name)}-compressed.${FORMATS[out.actual] ?? 'img'}`)}><Download size={17} />Download</button>
        </>
      )}
    </div>
  );
}

export function ImageConvert() {
  const { file, setFile, img, err, reset } = useImageFile();
  const [type, setType] = useState('image/png');
  const [busy, setBusy] = useState(false);
  if (!file) return <Start onFiles={setFile} />;
  const convert = async () => {
    setBusy(true);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
    ctx.drawImage(img, 0, 0);
    const b = await canvasBlob(c, type, 0.92);
    setBusy(false);
    download(b, `${baseName(file.name)}.${FORMATS[b.type] ?? 'png'}`);
  };
  return (
    <div className="stack">
      <FileHeader file={file} img={img} onReset={reset} />
      {err && <div className="err">{err}</div>}
      {img && <div className="panel"><img className="preview-img" src={img.src} alt="Preview" /></div>}
      <div className="panel"><span className="label">Convert to</span><FormatPicker value={type} onChange={setType} /></div>
      <button className="btn btn-lg btn-primary" disabled={!img || busy} onClick={convert}><Download size={17} />Convert & download</button>
    </div>
  );
}

export function ImageResize() {
  const { file, setFile, img, err, reset } = useImageFile();
  const [w, setW] = useState(0);
  const [h, setH] = useState(0);
  const [lock, setLock] = useState(true);
  const [pct, setPct] = useState(100);
  useEffect(() => { if (img) { setW(img.naturalWidth); setH(img.naturalHeight); setPct(100); } }, [img]);
  if (!file) return <Start onFiles={setFile} />;
  const ratio = img ? img.naturalHeight / img.naturalWidth : 1;
  const setWidth = (v) => { setW(v); if (lock) setH(Math.round(v * ratio)); };
  const setHeight = (v) => { setH(v); if (lock) setW(Math.round(v / ratio)); };
  const setPercent = (p) => { setPct(p); setW(Math.round(img.naturalWidth * p / 100)); setH(Math.round(img.naturalHeight * p / 100)); };
  const go = async () => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, w); c.height = Math.max(1, h);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const type = FORMATS[file.type] ? file.type : 'image/png';
    const b = await canvasBlob(c, type, 0.92);
    download(b, `${baseName(file.name)}-${c.width}x${c.height}.${FORMATS[b.type]}`);
  };
  return (
    <div className="stack">
      <FileHeader file={file} img={img} onReset={reset} />
      {err && <div className="err">{err}</div>}
      {img && (
        <div className="panel">
          <div className="grid2">
            <div><span className="label">Width (px)</span><input className="field" type="number" min="1" value={w} onChange={(e) => setWidth(+e.target.value)} /></div>
            <div><span className="label">Height (px)</span><input className="field" type="number" min="1" value={h} onChange={(e) => setHeight(+e.target.value)} /></div>
          </div>
          <label className="check" style={{ marginTop: 12 }}><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} />Lock aspect ratio</label>
          <div style={{ marginTop: 14 }}><span className="label">Scale · {pct}%</span><input type="range" min="1" max="200" value={pct} onChange={(e) => setPercent(+e.target.value)} /></div>
        </div>
      )}
      <button className="btn btn-lg btn-primary" disabled={!img || !w || !h} onClick={go}><Download size={17} />Resize & download</button>
    </div>
  );
}

export function ImageRotate() {
  const { file, setFile, img, err, reset } = useImageFile();
  const [rot, setRot] = useState(0);
  const [fx, setFx] = useState(false);
  const [fy, setFy] = useState(false);
  const preview = useMemo(() => {
    if (!img) return null;
    const c = document.createElement('canvas');
    const swap = rot % 180 !== 0;
    c.width = swap ? img.naturalHeight : img.naturalWidth;
    c.height = swap ? img.naturalWidth : img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.translate(c.width / 2, c.height / 2);
    ctx.rotate((rot * Math.PI) / 180);
    ctx.scale(fx ? -1 : 1, fy ? -1 : 1);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    return c;
  }, [img, rot, fx, fy]);
  if (!file) return <Start onFiles={setFile} />;
  return (
    <div className="stack">
      <FileHeader file={file} img={img} onReset={reset} />
      {err && <div className="err">{err}</div>}
      <div className="row">
        <button className="btn btn-secondary" onClick={() => setRot((r) => (r + 270) % 360)}><RotateCcw size={15} />Left</button>
        <button className="btn btn-secondary" onClick={() => setRot((r) => (r + 90) % 360)}><RotateCw size={15} />Right</button>
        <button className="btn btn-secondary" onClick={() => setFx((v) => !v)}><FlipHorizontal size={15} />Flip H</button>
        <button className="btn btn-secondary" onClick={() => setFy((v) => !v)}><FlipVertical size={15} />Flip V</button>
      </div>
      {preview && <div className="panel"><img className="preview-img" src={preview.toDataURL()} alt="Rotated preview" /></div>}
      <button className="btn btn-lg btn-primary" disabled={!preview} onClick={async () => {
        const type = FORMATS[file.type] ? file.type : 'image/png';
        const b = await canvasBlob(preview, type, 0.92);
        download(b, `${baseName(file.name)}-rotated.${FORMATS[b.type]}`);
      }}><Download size={17} />Download</button>
    </div>
  );
}

export function ImageToBase64() {
  const { file, setFile, reset } = useImageFile();
  const [data, setData] = useState('');
  useEffect(() => {
    if (!file) return setData('');
    const r = new FileReader();
    r.onload = () => setData(r.result);
    r.readAsDataURL(file);
  }, [file]);
  if (!file) return <Start onFiles={setFile} />;
  return (
    <div className="stack">
      <FileHeader file={file} onReset={reset} />
      {data && <div className="panel"><img className="preview-img" src={data} alt="Preview" style={{ maxHeight: 200 }} /></div>}
      {[['Data URI', data], ['CSS', `background-image: url("${data}");`], ['HTML', `<img src="${data}" alt="" />`]].map(([l, v]) => (
        <div className="panel" key={l}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}><span className="label" style={{ margin: 0 }}>{l} · {fmtBytes(v.length)}</span><CopyBtn text={v} small /></div>
          <textarea className="field" readOnly value={v} style={{ minHeight: 90 }} />
        </div>
      ))}
    </div>
  );
}
