// Interactive PDF tools: viewer, presentation, organizer, screenshot, compare.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Search, Maximize, RotateCw, RotateCcw, Trash2, Copy, Download, Plus, X, Pause } from 'lucide-react';
import { DropZone } from '../components/ui.jsx';
import { downloadBlob, baseName, fmtBytes, toBlob, canvasOf } from '../lib/util.js';
import { takePending } from '../lib/handoff.js';
import { openPdf, renderPage, pageText } from '../lib/pdfx.js';

const isPdf = (f) => f && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name));

/** Loads one PDF with pdf.js (asks for a password when needed). */
export function usePdfDoc() {
  const [file, setFile] = useState(null);
  const [doc, setDoc] = useState(null);
  const [err, setErr] = useState('');
  const [needPw, setNeedPw] = useState(false);
  const open = useCallback(async (f, pw) => {
    setErr(''); setFile(f);
    try { const d = await openPdf(f, pw); setDoc((old) => { old?.destroy(); return d; }); setNeedPw(false); }
    catch (e) { if (/password/i.test(e.message)) { setNeedPw(true); setErr(pw ? 'Incorrect password.' : ''); } else setErr(e.message); }
  }, []);
  useEffect(() => { const p = takePending('files'); const f = p?.files.find(isPdf); if (f) open(f); }, [open]);
  useEffect(() => () => doc?.destroy(), [doc]);
  const reset = () => { doc?.destroy(); setDoc(null); setFile(null); setErr(''); setNeedPw(false); };
  const picker = !doc && (
    <div className="stack">
      <DropZone accept="application/pdf,.pdf" onFiles={(fs) => { const f = fs.find(isPdf); if (f) open(f); }} hint="Opened on this device · nothing is uploaded" />
      {needPw && <PasswordPrompt onSubmit={(pw) => open(file, pw)} />}
      {err && <div className="err">{err}</div>}
    </div>
  );
  return { file, doc, picker, reset, open };
}
function PasswordPrompt({ onSubmit }) {
  const [pw, setPw] = useState('');
  return (
    <form className="panel row" onSubmit={(e) => { e.preventDefault(); onSubmit(pw); }}>
      <span style={{ fontWeight: 650 }}>This PDF is password-protected.</span>
      <input className="field" type="password" style={{ maxWidth: 240 }} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" autoFocus />
      <button className="btn btn-primary">Open</button>
    </form>
  );
}

/** Canvas that renders a page when it scrolls into view. */
export function PageCanvas({ doc, n, width, onSize, style, className, lazy = true, children, rotate = 0 }) {
  const ref = useRef(null); const holder = useRef(null);
  const [vis, setVis] = useState(!lazy);
  const [size, setSize] = useState(null);
  useEffect(() => {
    let off = false;
    doc.getPage(n).then((p) => { if (off) return; const vp = p.getViewport({ scale: 1, rotation: (p.rotate + rotate) % 360 }); setSize([vp.width, vp.height]); onSize?.([vp.width, vp.height]); });
    return () => { off = true; };
  }, [doc, n, rotate]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!lazy || !holder.current) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setVis(true); }, { rootMargin: '600px' });
    io.observe(holder.current); return () => io.disconnect();
  }, [lazy]);
  useEffect(() => {
    if (!vis || !size || !ref.current) return;
    let task, off = false;
    (async () => {
      const p = await doc.getPage(n); if (off) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2); const scale = (width / size[0]) * dpr;
      const vp = p.getViewport({ scale, rotation: (p.rotate + rotate) % 360 }); const c = ref.current; if (!c) return;
      c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      task = p.render({ canvasContext: x, canvas: c, viewport: vp });
      try { await task.promise; } catch { /* cancelled */ }
    })();
    return () => { off = true; task?.cancel(); };
  }, [vis, size, width, doc, n, rotate]);
  const h = size ? (width * size[1]) / size[0] : width * 1.414;
  return (
    <div ref={holder} className={className} style={{ position: 'relative', width, height: h, background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,.18)', flex: 'none', ...style }}>
      <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} />
      {children}
    </div>
  );
}

function FileBar({ file, doc, reset, children }) {
  return (
    <div className="file-row" style={{ marginTop: 0 }}>
      <span className="name">{file?.name}</span><span className="muted">{doc?.numPages} pages · {fmtBytes(file?.size ?? 0)}</span>
      {children}
      <button className="icon-btn" aria-label="Close file" onClick={reset}><X size={14} /></button>
    </div>
  );
}

/* ================= Viewer ================= */
export function PdfViewer() {
  const { file, doc, picker, reset } = usePdfDoc();
  const box = useRef(null);
  const [zoom, setZoom] = useState(1);
  const [boxW, setBoxW] = useState(800);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState(null);
  const [texts, setTexts] = useState(null);
  useEffect(() => { if (!box.current) return; const ro = new ResizeObserver(([e]) => setBoxW(e.contentRect.width)); ro.observe(box.current); return () => ro.disconnect(); }, [doc]);
  useEffect(() => { setTexts(null); setHits(null); setPage(1); }, [doc]);
  const width = Math.max(200, (boxW - 40) * zoom);
  const go = (n) => { const el = box.current?.querySelector(`[data-page="${n}"]`); if (el) { box.current.scrollTo({ top: el.offsetTop - 12, behavior: 'smooth' }); setPage(n); } };
  const onScroll = () => { const b = box.current; if (!b) return; const els = b.querySelectorAll('[data-page]'); for (const el of els) if (el.offsetTop + el.offsetHeight / 2 > b.scrollTop) { setPage(+el.dataset.page); break; } };
  const search = async (e) => {
    e?.preventDefault(); if (!q.trim()) { setHits(null); return; }
    let t = texts; if (!t) { t = []; for (let i = 1; i <= doc.numPages; i++) t.push(await pageText(doc, i)); setTexts(t); }
    const needle = q.toLowerCase(); const res = [];
    t.forEach((s, i) => { const low = s.toLowerCase(); let k = low.indexOf(needle); while (k >= 0 && res.length < 500) { res.push({ page: i + 1, snip: s.slice(Math.max(0, k - 40), k + needle.length + 40).replace(/\s+/g, ' ') }); k = low.indexOf(needle, k + needle.length); } });
    setHits(res); if (res[0]) go(res[0].page);
  };
  useEffect(() => {
    const key = (e) => { if (!doc || /input|textarea/i.test(e.target.tagName)) return; if (e.key === 'ArrowRight' || e.key === 'PageDown') go(Math.min(doc.numPages, page + 1)); if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(Math.max(1, page - 1)); if ((e.ctrlKey || e.metaKey) && e.key === '=') { e.preventDefault(); setZoom((z) => Math.min(4, z + 0.25)); } if ((e.ctrlKey || e.metaKey) && e.key === '-') { e.preventDefault(); setZoom((z) => Math.max(0.25, z - 0.25)); } };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  });
  if (!doc) return picker;
  return (
    <div className="stack">
      <FileBar file={file} doc={doc} reset={reset} />
      <div className="panel row" style={{ padding: 10, justifyContent: 'space-between' }}>
        <div className="row">
          <button className="icon-btn" aria-label="Previous page" onClick={() => go(Math.max(1, page - 1))}><ChevronLeft size={16} /></button>
          <input className="field" style={{ width: 64, textAlign: 'center' }} value={page} onChange={(e) => { const n = +e.target.value; if (n >= 1 && n <= doc.numPages) go(n); }} aria-label="Page" />
          <span className="muted">of {doc.numPages}</span>
          <button className="icon-btn" aria-label="Next page" onClick={() => go(Math.min(doc.numPages, page + 1))}><ChevronRight size={16} /></button>
        </div>
        <div className="row">
          <button className="icon-btn" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))}><ZoomOut size={16} /></button>
          <button className="btn btn-sm btn-secondary" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
          <button className="icon-btn" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(4, z + 0.25))}><ZoomIn size={16} /></button>
          <button className="icon-btn" aria-label="Full screen" onClick={() => box.current?.requestFullscreen?.()?.catch(() => {})}><Maximize size={16} /></button>
        </div>
        <form className="row" onSubmit={search}>
          <input className="field" style={{ width: 200 }} placeholder="Search text" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn btn-sm btn-secondary"><Search size={13} />Find</button>
        </form>
      </div>
      {hits && <div className="panel" style={{ maxHeight: 180, overflow: 'auto', padding: 10 }}>
        <div className="label">{hits.length ? `${hits.length} match${hits.length > 1 ? 'es' : ''}` : 'No matches'}</div>
        {hits.map((h, i) => <button key={i} className="btn btn-sm" style={{ display: 'block', width: '100%', textAlign: 'left', height: 'auto', padding: '6px 8px', fontWeight: 400 }} onClick={() => go(h.page)}><b>p.{h.page}</b> …{h.snip}…</button>)}
      </div>}
      <div ref={box} onScroll={onScroll} style={{ height: '78vh', overflow: 'auto', background: 'var(--surface-2)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', alignItems: zoom > 1 ? 'flex-start' : 'center', gap: 16 }}>
        {Array.from({ length: doc.numPages }, (_, i) => <div key={i} data-page={i + 1}><PageCanvas doc={doc} n={i + 1} width={width} /></div>)}
      </div>
    </div>
  );
}

/* ================= Presentation ================= */
export function PdfPresentation() {
  const { file, doc, picker, reset } = usePdfDoc();
  const stage = useRef(null);
  const [n, setN] = useState(1);
  const [full, setFull] = useState(false);
  const [dims, setDims] = useState([window.innerWidth, window.innerHeight]);
  const [auto, setAuto] = useState(0);
  const [ratio, setRatio] = useState(1.414);
  const last = doc?.numPages ?? 1;
  const step = useCallback((d) => setN((x) => Math.min(last, Math.max(1, x + d))), [last]);
  useEffect(() => {
    const key = (e) => { if (!doc) return; if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); step(1); } else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); step(-1); } else if (e.key === 'Home') setN(1); else if (e.key === 'End') setN(last); else if (e.key.toLowerCase() === 'f') stage.current?.requestFullscreen?.()?.catch(() => {}); };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [doc, step, last]);
  useEffect(() => { const fs = () => { setFull(!!document.fullscreenElement); setDims([window.innerWidth, window.innerHeight]); }; document.addEventListener('fullscreenchange', fs); window.addEventListener('resize', fs); return () => { document.removeEventListener('fullscreenchange', fs); window.removeEventListener('resize', fs); }; }, []);
  useEffect(() => { if (!auto) return; const t = setInterval(() => setN((x) => (x >= last ? x : x + 1)), auto * 1000); return () => clearInterval(t); }, [auto, last]);
  useEffect(() => { setN(1); }, [doc]);
  if (!doc) return picker;
  const sw = full ? dims[0] : Math.min(stage.current?.clientWidth || 900, 1100), sh = full ? dims[1] : Math.min(620, sw * 0.62);
  const width = Math.min(sw, sh / ratio);
  return (
    <div className="stack">
      <FileBar file={file} doc={doc} reset={reset} />
      <div className="panel row" style={{ padding: 10, justifyContent: 'space-between' }}>
        <div className="row"><button className="btn btn-primary" onClick={() => stage.current?.requestFullscreen?.()?.catch(() => {})}><Maximize size={15} />Present full screen</button>
          <span className="muted" style={{ fontSize: 12.5 }}>Keys: → / Space next · ← back · Home / End · F full screen</span></div>
        <div className="row"><span className="label" style={{ margin: 0 }}>Auto-advance</span>
          <select className="field" style={{ width: 120 }} value={auto} onChange={(e) => setAuto(+e.target.value)}><option value={0}>Off</option>{[3, 5, 10, 15, 30].map((s) => <option key={s} value={s}>Every {s}s</option>)}</select></div>
      </div>
      <div ref={stage} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); step(e.clientX - r.left < r.width / 3 ? -1 : 1); }}
        style={{ background: '#111', borderRadius: full ? 0 : 12, height: full ? '100vh' : sh, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', cursor: 'pointer', userSelect: 'none' }}>
        <PageCanvas key={n} doc={doc} n={n} width={width} lazy={false} onSize={([w, h]) => setRatio(h / w)} style={{ boxShadow: 'none' }} />
        <div style={{ position: 'absolute', bottom: 10, right: 14, color: '#fff9', fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>{n} / {last}</div>
        <div style={{ position: 'absolute', bottom: 0, left: 0, height: 3, width: `${(n / last) * 100}%`, background: 'var(--yellow, #ffd400)', transition: 'width .2s' }} />
      </div>
      <div className="row" style={{ justifyContent: 'center' }}>
        <button className="btn btn-secondary" disabled={n <= 1} onClick={() => step(-1)}><ChevronLeft size={15} />Previous</button>
        <button className="btn btn-secondary" disabled={n >= last} onClick={() => step(1)}>Next<ChevronRight size={15} /></button>
      </div>
    </div>
  );
}

/* ================= Organizer / Reorder ================= */
export function PdfOrganizer() {
  const [sources, setSources] = useState([]); // { file, doc, bytes }
  const [pages, setPages] = useState([]); // { id, s, n, rot }
  const [sel, setSel] = useState(new Set());
  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [thumb, setThumb] = useState(150);
  const srcCount = useRef(0);
  const add = useCallback(async (files) => {
    setErr('');
    for (const f of files.filter(isPdf)) {
      try {
        const bytes = new Uint8Array(await f.arrayBuffer()); const doc = await openPdf(bytes);
        const si = srcCount.current++;
        setSources((s) => { const a = [...s]; a[si] = { file: f, doc, bytes }; return a; });
        setPages((p) => [...p, ...Array.from({ length: doc.numPages }, (_, i) => ({ id: `${si}-${i}-${Math.random().toString(36).slice(2, 7)}`, s: si, n: i + 1, rot: 0 }))]);
      } catch (e) { setErr(`${f.name}: ${e.message}`); }
    }
  }, []);
  useEffect(() => { const p = takePending('files'); if (p) add(p.files); }, [add]);
  useEffect(() => () => sources.forEach((s) => s.doc.destroy()), []); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (id, e) => setSel((s) => { const n = new Set(e.shiftKey || e.metaKey || e.ctrlKey ? s : []); if (s.has(id) && (e.shiftKey || e.metaKey || e.ctrlKey)) n.delete(id); else n.add(id); return n; });
  const targets = (id) => (sel.has(id) ? sel : new Set([id]));
  const rotate = (id, d) => { const t = targets(id); setPages((p) => p.map((x) => (t.has(x.id) ? { ...x, rot: (x.rot + d + 360) % 360 } : x))); };
  const remove = (id) => { const t = targets(id); setPages((p) => p.filter((x) => !t.has(x.id))); setSel(new Set()); };
  const dup = (id) => setPages((p) => { const i = p.findIndex((x) => x.id === id); const a = [...p]; a.splice(i + 1, 0, { ...p[i], id: `${p[i].id}-c${Math.random().toString(36).slice(2, 6)}` }); return a; });
  const drop = (toId) => {
    if (!drag || drag === toId) return; setPages((p) => { const moving = sel.has(drag) ? p.filter((x) => sel.has(x.id)) : [p.find((x) => x.id === drag)]; const ids = new Set(moving.map((x) => x.id)); const rest = p.filter((x) => !ids.has(x.id)); const at = toId === '__end' ? rest.length : rest.findIndex((x) => x.id === toId); rest.splice(at < 0 ? rest.length : at, 0, ...moving); return rest; });
    setDrag(null); setOver(null);
  };
  const sortBy = (k) => setPages((p) => (k === 'rev' ? [...p].reverse() : [...p].sort((a, b) => a.s - b.s || a.n - b.n)));
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const { PDFDocument, degrees } = await import('pdf-lib'); const outDoc = await PDFDocument.create(); const libs = [];
      for (const s of sources) libs.push(await PDFDocument.load(s.bytes, { ignoreEncryption: true }));
      for (const pg of pages) { const [cp] = await outDoc.copyPages(libs[pg.s], [pg.n - 1]); if (pg.rot) cp.setRotation(degrees((cp.getRotation().angle + pg.rot) % 360)); outDoc.addPage(cp); }
      outDoc.setProducer('Dropkit by Krudex');
      const bytes = await outDoc.save({ useObjectStreams: true });
      downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `${baseName(sources[0].file.name)}-organized.pdf`);
    } catch (e) { setErr(/encrypt/i.test(e.message) ? 'One of the PDFs is encrypted. Unlock it first.' : e.message); }
    setBusy(false);
  };
  if (!sources.length) return <div className="stack"><DropZone accept="application/pdf,.pdf" multiple onFiles={add} hint="One or more PDFs · drag pages to reorder, rotate, delete or duplicate" />{err && <div className="err">{err}</div>}</div>;
  return (
    <div className="stack">
      <div className="panel row" style={{ padding: 10, justifyContent: 'space-between' }}>
        <div className="row">
          <label className="btn btn-sm btn-secondary" style={{ cursor: 'pointer' }}><Plus size={13} />Add PDF<input type="file" hidden multiple accept="application/pdf,.pdf" onChange={(e) => { add([...e.target.files]); e.target.value = ''; }} /></label>
          <button className="btn btn-sm btn-secondary" onClick={() => sortBy('rev')}>Reverse</button>
          <button className="btn btn-sm btn-secondary" onClick={() => sortBy('orig')}>Original order</button>
          {sel.size > 0 && <><span className="muted">{sel.size} selected</span>
            <button className="btn btn-sm btn-secondary" onClick={() => rotate([...sel][0], 90)}><RotateCw size={13} />Rotate</button>
            <button className="btn btn-sm btn-secondary" onClick={() => remove([...sel][0])}><Trash2 size={13} />Delete</button>
            <button className="btn btn-sm" onClick={() => setSel(new Set())}>Clear selection</button></>}
        </div>
        <div className="row"><span className="muted" style={{ fontSize: 12 }}>Size</span><input type="range" min={90} max={260} value={thumb} onChange={(e) => setThumb(+e.target.value)} /></div>
      </div>
      <div className="muted" style={{ fontSize: 12.5 }}>Drag to reorder. Click to select; Shift/⌘-click to select several and move them together. {pages.length} pages from {sources.length} file{sources.length > 1 ? 's' : ''}.</div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${thumb + 16}px, 1fr))`, gap: 14 }} onDragOver={(e) => e.preventDefault()} onDrop={() => drop('__end')}>
        {pages.map((pg, i) => (
          <div key={pg.id} draggable onDragStart={() => setDrag(pg.id)} onDragEnd={() => { setDrag(null); setOver(null); }} onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setOver(pg.id); }} onDrop={(e) => { e.stopPropagation(); drop(pg.id); }}
            onClick={(e) => toggle(pg.id, e)}
            style={{ padding: 8, borderRadius: 10, border: `2px solid ${sel.has(pg.id) ? 'var(--focus, #3554f5)' : over === pg.id ? 'var(--ink-3)' : 'transparent'}`, background: 'var(--surface)', opacity: drag === pg.id ? 0.4 : 1, cursor: 'grab', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
            <div style={{ height: thumb * 1.42, display: 'flex', alignItems: 'center' }}>
              <PageCanvas doc={sources[pg.s].doc} n={pg.n} width={thumb} rotate={pg.rot} style={{ maxHeight: thumb * 1.42, width: 'auto' }} />
            </div>
            <div className="row" style={{ justifyContent: 'space-between', width: '100%', gap: 2 }}>
              <span className="mono" style={{ fontSize: 12, fontWeight: 700 }}>{i + 1}{sources.length > 1 && <span className="muted"> · {String.fromCharCode(65 + pg.s)}{pg.n}</span>}</span>
              <span className="row" style={{ gap: 0 }}>
                <button className="icon-btn" title="Rotate left" onClick={(e) => { e.stopPropagation(); rotate(pg.id, -90); }}><RotateCcw size={13} /></button>
                <button className="icon-btn" title="Rotate right" onClick={(e) => { e.stopPropagation(); rotate(pg.id, 90); }}><RotateCw size={13} /></button>
                <button className="icon-btn" title="Duplicate" onClick={(e) => { e.stopPropagation(); dup(pg.id); }}><Copy size={13} /></button>
                <button className="icon-btn" title="Delete" onClick={(e) => { e.stopPropagation(); remove(pg.id); }}><Trash2 size={13} /></button>
              </span>
            </div>
          </div>
        ))}
      </div>
      {err && <div className="err">{err}</div>}
      <button className="btn btn-lg btn-primary" disabled={!pages.length || busy} onClick={save}><Download size={17} />{busy ? 'Saving…' : `Save PDF (${pages.length} pages)`}</button>
    </div>
  );
}

/* ================= Screenshot ================= */
export function PdfScreenshot() {
  const { file, doc, picker, reset } = usePdfDoc();
  const [n, setN] = useState(1);
  const [rect, setRect] = useState(null); // normalized
  const [draft, setDraft] = useState(null);
  const [dpi, setDpi] = useState(300);
  const [fmt, setFmt] = useState('image/png');
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  useEffect(() => { setN(1); setRect(null); }, [doc]);
  if (!doc) return picker;
  const pt = (e) => { const r = box.current.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  const cur = draft ? { x: Math.min(draft[0][0], draft[1][0]), y: Math.min(draft[0][1], draft[1][1]), w: Math.abs(draft[1][0] - draft[0][0]), h: Math.abs(draft[1][1] - draft[0][1]) } : rect;
  const capture = async () => {
    setBusy(true);
    const c = await renderPage(doc, n, dpi / 72); const r = rect ?? { x: 0, y: 0, w: 1, h: 1 };
    const o = canvasOf(r.w * c.width, r.h * c.height); const x = o.getContext('2d'); if (fmt === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height); }
    x.drawImage(c, -r.x * c.width, -r.y * c.height);
    downloadBlob(await toBlob(o, fmt, 0.95), `${baseName(file.name)}-p${n}${rect ? '-crop' : ''}.${fmt === 'image/png' ? 'png' : 'jpg'}`); setBusy(false);
  };
  return (
    <div className="stack">
      <FileBar file={file} doc={doc} reset={reset} />
      <div className="panel row" style={{ padding: 10, justifyContent: 'space-between' }}>
        <div className="row"><button className="icon-btn" aria-label="Previous page" disabled={n <= 1} onClick={() => { setN(n - 1); setRect(null); }}><ChevronLeft size={16} /></button>
          <span>Page <b>{n}</b> of {doc.numPages}</span>
          <button className="icon-btn" aria-label="Next page" disabled={n >= doc.numPages} onClick={() => { setN(n + 1); setRect(null); }}><ChevronRight size={16} /></button></div>
        <div className="row">
          <select className="field" style={{ width: 130 }} value={dpi} onChange={(e) => setDpi(+e.target.value)}>{[96, 150, 300, 600].map((d) => <option key={d} value={d}>{d} DPI</option>)}</select>
          <div className="tabs">{[['image/png', 'PNG'], ['image/jpeg', 'JPG']].map(([v, l]) => <button key={v} className={fmt === v ? 'on' : ''} onClick={() => setFmt(v)}>{l}</button>)}</div>
        </div>
      </div>
      <div className="panel" style={{ display: 'flex', justifyContent: 'center' }}>
        <div ref={box} style={{ position: 'relative', cursor: 'crosshair', touchAction: 'none', userSelect: 'none' }}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const a = pt(e); setDraft([a, a]); }} onPointerMove={(e) => draft && setDraft([draft[0], pt(e)])}
          onPointerUp={() => { if (cur && cur.w > 0.01 && cur.h > 0.01) setRect(cur); setDraft(null); }}>
          <PageCanvas key={n} doc={doc} n={n} width={Math.min(760, (box.current?.parentElement?.clientWidth ?? 800) - 40)} lazy={false} />
          {cur && <><div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.4)', clipPath: `polygon(0 0,100% 0,100% 100%,0 100%,0 0,${cur.x * 100}% ${cur.y * 100}%,${cur.x * 100}% ${(cur.y + cur.h) * 100}%,${(cur.x + cur.w) * 100}% ${(cur.y + cur.h) * 100}%,${(cur.x + cur.w) * 100}% ${cur.y * 100}%,${cur.x * 100}% ${cur.y * 100}%)`, pointerEvents: 'none' }} />
            <div style={{ position: 'absolute', left: `${cur.x * 100}%`, top: `${cur.y * 100}%`, width: `${cur.w * 100}%`, height: `${cur.h * 100}%`, border: '2px dashed #fff', outline: '1px solid #3554f5', pointerEvents: 'none' }} /></>}
        </div>
      </div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="muted" style={{ fontSize: 12.5 }}>{rect ? 'Drag again to change the area.' : 'Drag on the page to select an area, or capture the whole page.'}</span>
        {rect && <button className="btn btn-sm btn-secondary" onClick={() => setRect(null)}>Whole page</button>}
      </div>
      <button className="btn btn-lg btn-primary" disabled={busy} onClick={capture}><Download size={17} />{busy ? 'Rendering…' : `Save ${rect ? 'selection' : 'page'} as ${fmt === 'image/png' ? 'PNG' : 'JPG'}`}</button>
    </div>
  );
}

/* ================= Compare ================= */
async function pageCanvas(doc, n, width) { if (n > doc.numPages) return null; const p = await doc.getPage(n); const vp = p.getViewport({ scale: 1 }); return renderPage(doc, n, width / vp.width); }
function diffCanvas(a, b) {
  const w = Math.max(a?.width ?? 0, b?.width ?? 0), h = Math.max(a?.height ?? 0, b?.height ?? 0); const ca = canvasOf(w, h), cb = canvasOf(w, h);
  const xa = ca.getContext('2d', { willReadFrequently: true }), xb = cb.getContext('2d', { willReadFrequently: true });
  for (const [x, c] of [[xa, a], [xb, b]]) { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); if (c) x.drawImage(c, 0, 0); }
  const da = xa.getImageData(0, 0, w, h), db = xb.getImageData(0, 0, w, h); const o = xa.createImageData(w, h); let changed = 0;
  for (let i = 0; i < da.data.length; i += 4) {
    const d = Math.abs(da.data[i] - db.data[i]) + Math.abs(da.data[i + 1] - db.data[i + 1]) + Math.abs(da.data[i + 2] - db.data[i + 2]);
    const g = 255 - (255 - (da.data[i] * 0.3 + da.data[i + 1] * 0.59 + da.data[i + 2] * 0.11)) * 0.25;
    if (d > 60) { changed++; const added = db.data[i] + db.data[i + 1] + db.data[i + 2] < da.data[i] + da.data[i + 1] + da.data[i + 2]; o.data[i] = added ? 20 : 230; o.data[i + 1] = added ? 150 : 30; o.data[i + 2] = added ? 60 : 40; }
    else { o.data[i] = o.data[i + 1] = o.data[i + 2] = g; }
    o.data[i + 3] = 255;
  }
  const out = canvasOf(w, h); out.getContext('2d').putImageData(o, 0, 0);
  return { canvas: out, score: changed / (w * h) };
}
export function PdfCompare() {
  const [A, setA] = useState(null); const [B, setB] = useState(null);
  const [err, setErr] = useState('');
  const [mode, setMode] = useState('side');
  const [n, setN] = useState(1);
  const [opacity, setOpacity] = useState(50);
  const [blink, setBlink] = useState(false);
  const [imgs, setImgs] = useState(null);
  const [scores, setScores] = useState(null);
  const [textDiff, setTextDiff] = useState(null);
  const load = async (f, set) => { try { setErr(''); set({ file: f, doc: await openPdf(f) }); } catch (e) { setErr(`${f.name}: ${e.message}`); } };
  useEffect(() => { const p = takePending('files'); const fs = p?.files.filter(isPdf) ?? []; if (fs[0]) load(fs[0], setA); if (fs[1]) load(fs[1], setB); }, []);
  const max = Math.max(A?.doc.numPages ?? 0, B?.doc.numPages ?? 0);
  useEffect(() => {
    if (!A || !B) return; let off = false;
    (async () => { const [a, b] = await Promise.all([pageCanvas(A.doc, n, 900), pageCanvas(B.doc, n, 900)]); if (off) return; const d = diffCanvas(a, b); setImgs({ a: a?.toDataURL(), b: b?.toDataURL(), d: d.canvas.toDataURL(), score: d.score }); })();
    return () => { off = true; };
  }, [A, B, n]);
  useEffect(() => {
    if (!A || !B) return; let off = false; setScores(null); setTextDiff(null);
    (async () => {
      const res = []; const ta = [], tb = [];
      for (let i = 1; i <= max; i++) { if (off) return; const [a, b] = await Promise.all([pageCanvas(A.doc, i, 260), pageCanvas(B.doc, i, 260)]); res.push(!a || !b ? 1 : diffCanvas(a, b).score);
        ta.push(i <= A.doc.numPages ? await pageText(A.doc, i) : ''); tb.push(i <= B.doc.numPages ? await pageText(B.doc, i) : ''); setScores([...res]); }
      const { diffArrays } = await import('../lib/diff.js');
      if (!off) { try { const sp = (s) => s.join('\n').split('\n').map((l) => l.trim()).filter(Boolean); setTextDiff(diffArrays(sp(ta), sp(tb)).map(([t, text]) => ({ type: t === '+' ? 'add' : t === '-' ? 'del' : 'same', text }))); } catch { /* too large */ } }
    })();
    return () => { off = true; };
  }, [A, B, max]);
  useEffect(() => { if (mode !== 'blink') return; const t = setInterval(() => setBlink((x) => !x), 700); return () => clearInterval(t); }, [mode]);
  const slot = (v, set, label) => v
    ? <div className="file-row"><span className="mono muted" style={{ width: 20 }}>{label}</span><span className="name">{v.file.name}</span><span className="muted">{v.doc.numPages} pages</span><button className="icon-btn" aria-label="Remove" onClick={() => { v.doc.destroy(); set(null); setImgs(null); }}><X size={14} /></button></div>
    : <DropZone accept="application/pdf,.pdf" onFiles={(fs) => { const f = fs.find(isPdf); if (f) load(f, set); }} hint={label === 'A' ? 'Original (A)' : 'Changed version (B)'} />;
  const changedPages = scores ? scores.filter((s) => s > 0.0005).length : null;
  const img = (src, style) => src ? <img src={src} alt="" style={{ width: '100%', display: 'block', background: '#fff', boxShadow: '0 1px 4px #0003', ...style }} /> : <div className="panel muted">No page {n}</div>;
  return (
    <div className="stack">
      <div className="grid2">{slot(A, setA, 'A')}{slot(B, setB, 'B')}</div>
      {err && <div className="err">{err}</div>}
      {A && B && <>
        <div className="panel row" style={{ padding: 10, justifyContent: 'space-between' }}>
          <div className="tabs" style={{ minWidth: 380 }}>{[['side', 'Side by side'], ['overlay', 'Overlay'], ['blink', 'Blink'], ['diff', 'Difference']].map(([v, l]) => <button key={v} className={mode === v ? 'on' : ''} onClick={() => setMode(v)}>{l}</button>)}</div>
          <div className="row"><button className="icon-btn" aria-label="Previous page" disabled={n <= 1} onClick={() => setN(n - 1)}><ChevronLeft size={16} /></button><span>Page <b>{n}</b> / {max}</span><button className="icon-btn" aria-label="Next page" disabled={n >= max} onClick={() => setN(n + 1)}><ChevronRight size={16} /></button></div>
          {mode === 'overlay' && <div className="row"><span className="muted" style={{ fontSize: 12 }}>A</span><input type="range" min={0} max={100} value={opacity} onChange={(e) => setOpacity(+e.target.value)} /><span className="muted" style={{ fontSize: 12 }}>B</span></div>}
          {mode === 'blink' && <button className="btn btn-sm btn-secondary" onClick={() => setMode('side')}><Pause size={13} />Stop</button>}
        </div>
        <div className="stat-grid">
          <div className="stat"><b>{imgs ? `${(imgs.score * 100).toFixed(2)}%` : '…'}</b><span>Changed on this page</span></div>
          <div className="stat"><b>{changedPages ?? '…'}{scores && scores.length < max ? '…' : ''}</b><span>Pages with changes</span></div>
          <div className="stat"><b>{A.doc.numPages} → {B.doc.numPages}</b><span>Page count</span></div>
          {textDiff && <div className="stat"><b>+{textDiff.filter((x) => x.type === 'add').length} / −{textDiff.filter((x) => x.type === 'del').length}</b><span>Text lines added / removed</span></div>}
        </div>
        {imgs && (mode === 'side' ? <div className="grid2" style={{ alignItems: 'start' }}><div><div className="label">A · {A.file.name}</div>{img(imgs.a)}</div><div><div className="label">B · {B.file.name}</div>{img(imgs.b)}</div></div>
          : mode === 'overlay' ? <div style={{ position: 'relative', maxWidth: 900, margin: '0 auto', width: '100%' }}>{img(imgs.a)}<div style={{ position: 'absolute', inset: 0, opacity: opacity / 100 }}>{img(imgs.b)}</div></div>
          : mode === 'blink' ? <div style={{ maxWidth: 900, margin: '0 auto', width: '100%' }}><div className="label">{blink ? 'B' : 'A'}</div>{img(blink ? imgs.b : imgs.a)}</div>
          : <div style={{ maxWidth: 900, margin: '0 auto', width: '100%' }}><div className="label"><span style={{ color: '#e61e28' }}>■</span> removed / changed in A · <span style={{ color: '#14963c' }}>■</span> added in B</div>{img(imgs.d)}</div>)}
        {scores && <div className="panel"><div className="label">Change score per page (click to view)</div>
          <div className="row" style={{ gap: 6 }}>{scores.map((s, i) => <button key={i} className="btn btn-sm" onClick={() => setN(i + 1)} title={`${(s * 100).toFixed(2)}% changed`}
            style={{ minWidth: 54, background: s > 0.05 ? '#e61e2833' : s > 0.0005 ? '#ffb40033' : 'var(--surface-2)', outline: n === i + 1 ? '2px solid var(--ink)' : 'none' }}>p{i + 1} · {(s * 100).toFixed(s > 0.1 ? 0 : 1)}%</button>)}</div></div>}
        {textDiff && textDiff.some((x) => x.type !== 'same') && <div className="panel" style={{ maxHeight: 320, overflow: 'auto' }}><div className="label">Text changes</div>
          <pre className="mono" style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap' }}>{textDiff.filter((x) => x.type !== 'same').slice(0, 400).map((x, i) => <div key={i} style={{ background: x.type === 'add' ? '#14963c22' : '#e61e2822' }}>{x.type === 'add' ? '+ ' : '− '}{x.text}</div>)}</pre></div>}
      </>}
    </div>
  );
}
