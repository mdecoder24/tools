import { useEffect, useState } from 'react';
import { PDFDocument, degrees } from 'pdf-lib';
import JSZip from 'jszip';
import { ArrowUp, ArrowDown, X, Download } from 'lucide-react';
import { DropZone, download, fmtBytes } from '../components/ui.jsx';
import { takePending } from '../lib/handoff.js';

const isPdf = (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
const base = (n) => n.replace(/\.[^.]+$/, '');

async function loadPdf(file) {
  try {
    return await PDFDocument.load(await file.arrayBuffer());
  } catch (e) {
    if (/encrypt/i.test(e.message)) throw new Error(`${file.name} is password-protected. Unlock it first.`);
    throw new Error(`${file.name} could not be read as a PDF.`);
  }
}

function usePendingFiles(filter) {
  const [files, setFiles] = useState([]);
  useEffect(() => {
    const p = takePending('files');
    if (p) setFiles(p.files.filter(filter));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return [files, setFiles];
}

function FileList({ files, setFiles, pages }) {
  const move = (i, d) => setFiles((f) => { const a = [...f]; [a[i], a[i + d]] = [a[i + d], a[i]]; return a; });
  return files.map((f, i) => (
    <div className="file-row" key={f.name + i}>
      <span className="mono muted" style={{ width: 22 }}>{i + 1}</span>
      <span className="name">{f.name}</span>
      <span className="muted">{pages?.[i] != null ? `${pages[i]} pages · ` : ''}{fmtBytes(f.size)}</span>
      <button className="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} /></button>
      <button className="icon-btn" aria-label="Move down" disabled={i === files.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} /></button>
      <button className="icon-btn" aria-label="Remove" onClick={() => setFiles((a) => a.filter((_, j) => j !== i))}><X size={14} /></button>
    </div>
  ));
}

export function PdfMerge() {
  const [files, setFiles] = usePendingFiles(isPdf);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const merge = async () => {
    setBusy(true); setErr('');
    try {
      const out = await PDFDocument.create();
      for (const f of files) {
        const src = await loadPdf(f);
        (await out.copyPages(src, src.getPageIndices())).forEach((p) => out.addPage(p));
      }
      download(new Blob([await out.save()], { type: 'application/pdf' }), 'merged.pdf');
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <div className="stack">
      <DropZone accept="application/pdf,.pdf" multiple onFiles={(f) => setFiles((a) => [...a, ...f.filter(isPdf)])} hint="Add two or more PDFs, then set the order" />
      <FileList files={files} setFiles={setFiles} />
      {err && <div className="err">{err}</div>}
      <button className="btn btn-lg btn-primary" disabled={files.length < 2 || busy} onClick={merge}><Download size={17} />{busy ? 'Merging…' : `Merge ${files.length || ''} PDFs`}</button>
    </div>
  );
}

function parseRanges(str, max) {
  const groups = [];
  for (const part of str.split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)\s*(?:-\s*(\d+))?$/);
    if (!m) throw new Error(`“${part}” is not a page or range like 3 or 2-5.`);
    const a = +m[1], b = m[2] ? +m[2] : a;
    if (a < 1 || b > max || a > b) throw new Error(`Range ${part} is outside 1-${max}.`);
    groups.push(Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i));
  }
  return groups;
}

export function PdfSplit() {
  const [files, setFiles] = usePendingFiles(isPdf);
  const file = files[0];
  const [count, setCount] = useState(null);
  const [mode, setMode] = useState('every');
  const [ranges, setRanges] = useState('1-2, 3');
  const [n, setN] = useState(2);
  const [err, setErr] = useState('');
  useEffect(() => {
    setCount(null); setErr('');
    if (file) loadPdf(file).then((d) => setCount(d.getPageCount())).catch((e) => setErr(e.message));
  }, [file]);
  if (!file) return <DropZone accept="application/pdf,.pdf" onFiles={(f) => setFiles(f.filter(isPdf).slice(0, 1))} hint="One PDF to split" />;
  const split = async () => {
    setErr('');
    try {
      const src = await loadPdf(file);
      let groups;
      if (mode === 'every') groups = src.getPageIndices().map((i) => [i]);
      else if (mode === 'n') { groups = []; for (let i = 0; i < count; i += n) groups.push(Array.from({ length: Math.min(n, count - i) }, (_, k) => i + k)); }
      else groups = parseRanges(ranges, count);
      const zip = new JSZip();
      for (const g of groups) {
        const out = await PDFDocument.create();
        (await out.copyPages(src, g)).forEach((p) => out.addPage(p));
        const label = g.length === 1 ? `${g[0] + 1}` : `${g[0] + 1}-${g[g.length - 1] + 1}`;
        zip.file(`${base(file.name)}-p${label}.pdf`, await out.save());
      }
      download(await zip.generateAsync({ type: 'blob' }), `${base(file.name)}-split.zip`);
    } catch (e) { setErr(e.message); }
  };
  return (
    <div className="stack">
      <FileList files={files} setFiles={setFiles} pages={[count]} />
      <div className="panel">
        <div className="tabs">
          {[['every', 'Every page'], ['n', 'Every N pages'], ['ranges', 'Custom ranges']].map(([k, l]) => <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{l}</button>)}
        </div>
        {mode === 'n' && <div style={{ marginTop: 12 }}><span className="label">Pages per file</span><input className="field" type="number" min="1" value={n} onChange={(e) => setN(Math.max(1, +e.target.value))} style={{ maxWidth: 140 }} /></div>}
        {mode === 'ranges' && <div style={{ marginTop: 12 }}><span className="label">Ranges (one file each)</span><input className="field mono" value={ranges} onChange={(e) => setRanges(e.target.value)} /></div>}
      </div>
      {err && <div className="err">{err}</div>}
      <button className="btn btn-lg btn-primary" disabled={!count} onClick={split}><Download size={17} />Split & download ZIP</button>
    </div>
  );
}

export function PdfRotate() {
  const [files, setFiles] = usePendingFiles(isPdf);
  const file = files[0];
  const [angle, setAngle] = useState(90);
  const [pages, setPages] = useState('');
  const [err, setErr] = useState('');
  if (!file) return <DropZone accept="application/pdf,.pdf" onFiles={(f) => setFiles(f.filter(isPdf).slice(0, 1))} hint="One PDF to rotate" />;
  const go = async () => {
    setErr('');
    try {
      const doc = await loadPdf(file);
      const idx = pages.trim() ? parseRanges(pages, doc.getPageCount()).flat() : doc.getPageIndices();
      idx.forEach((i) => { const p = doc.getPage(i); p.setRotation(degrees((p.getRotation().angle + angle) % 360)); });
      download(new Blob([await doc.save()], { type: 'application/pdf' }), `${base(file.name)}-rotated.pdf`);
    } catch (e) { setErr(e.message); }
  };
  return (
    <div className="stack">
      <FileList files={files} setFiles={setFiles} />
      <div className="panel">
        <span className="label">Rotate by</span>
        <div className="tabs">{[90, 180, 270].map((a) => <button key={a} className={angle === a ? 'on' : ''} onClick={() => setAngle(a)}>{a}°</button>)}</div>
        <div style={{ marginTop: 12 }}><span className="label">Pages (blank = all)</span><input className="field mono" placeholder="e.g. 1, 3-5" value={pages} onChange={(e) => setPages(e.target.value)} /></div>
      </div>
      {err && <div className="err">{err}</div>}
      <button className="btn btn-lg btn-primary" onClick={go}><Download size={17} />Rotate & download</button>
    </div>
  );
}

export function ImagesToPdf() {
  const [files, setFiles] = usePendingFiles((f) => f.type.startsWith('image/'));
  const [size, setSize] = useState('fit');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try {
      const doc = await PDFDocument.create();
      for (const f of files) {
        // Re-encode through canvas so any browser-readable format (WebP, GIF…) works.
        const bmp = await createImageBitmap(f);
        const c = document.createElement('canvas');
        c.width = bmp.width; c.height = bmp.height;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(bmp, 0, 0);
        const jpg = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
        const img = await doc.embedJpg(await jpg.arrayBuffer());
        if (size === 'fit') {
          doc.addPage([img.width, img.height]).drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
        } else {
          const [pw, ph] = [595.28, 841.89];
          const s = Math.min((pw - 48) / img.width, (ph - 48) / img.height, 1);
          const w = img.width * s, h = img.height * s;
          doc.addPage([pw, ph]).drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
        }
      }
      download(new Blob([await doc.save()], { type: 'application/pdf' }), 'images.pdf');
    } catch (e) { setErr(e.message || 'Could not read one of the images.'); }
    setBusy(false);
  };
  return (
    <div className="stack">
      <DropZone accept="image/*" multiple onFiles={(f) => setFiles((a) => [...a, ...f.filter((x) => x.type.startsWith('image/'))])} hint="One page per image, in this order" />
      <FileList files={files} setFiles={setFiles} />
      <div className="panel"><span className="label">Page size</span>
        <div className="tabs">{[['fit', 'Fit to image'], ['a4', 'A4 with margins']].map(([k, l]) => <button key={k} className={size === k ? 'on' : ''} onClick={() => setSize(k)}>{l}</button>)}</div>
      </div>
      {err && <div className="err">{err}</div>}
      <button className="btn btn-lg btn-primary" disabled={!files.length || busy} onClick={go}><Download size={17} />{busy ? 'Building…' : 'Create PDF'}</button>
    </div>
  );
}
