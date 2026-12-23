// Markup workspace for PDFs: annotate, sign, redact, edit, studio. Objects live in visual point
// coordinates (top-left origin, as displayed) and are drawn into the PDF with pdf-lib on export.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MousePointer2, Highlighter, Underline, Strikethrough, PenLine, Square, Type, StickyNote, Image as ImageIcon, Signature, EyeOff, Eraser, CalendarDays, Undo2, Trash2, ZoomIn, ZoomOut, Download, ArrowUp, ArrowDown, X, Search, Minus } from 'lucide-react';
import { downloadBlob, baseName, fmtBytes, toBlob, canvasOf, loadImg } from '../lib/util.js';
import { usePdfDoc, PageCanvas } from './PdfView.jsx';
import { pdfjs, renderPage } from '../lib/pdfx.js';

const TOOLS = {
  select: { icon: MousePointer2, label: 'Select / move' },
  highlight: { icon: Highlighter, label: 'Highlight', color: '#ffd400' },
  underline: { icon: Underline, label: 'Underline', color: '#1f6feb' },
  strike: { icon: Strikethrough, label: 'Strike out', color: '#d11a2a' },
  ink: { icon: PenLine, label: 'Draw', color: '#1f6feb' },
  rect: { icon: Square, label: 'Rectangle', color: '#d11a2a' },
  line: { icon: Minus, label: 'Line', color: '#111111' },
  text: { icon: Type, label: 'Text', color: '#111111' },
  note: { icon: StickyNote, label: 'Comment', color: '#111111' },
  date: { icon: CalendarDays, label: 'Date', color: '#111111' },
  image: { icon: ImageIcon, label: 'Image' },
  signature: { icon: Signature, label: 'Signature' },
  whiteout: { icon: Eraser, label: 'White-out' },
  redact: { icon: EyeOff, label: 'Redact' },
};
const PRESETS = {
  annotate: { tools: ['select', 'highlight', 'underline', 'strike', 'ink', 'rect', 'line', 'note', 'text'], start: 'highlight' },
  sign: { tools: ['select', 'signature', 'text', 'date', 'ink'], start: 'signature' },
  redact: { tools: ['select', 'redact'], start: 'redact', search: true },
  editor: { tools: ['select', 'text', 'image', 'signature', 'whiteout', 'highlight', 'ink', 'rect', 'line', 'note', 'date', 'redact'], start: 'text', forms: true, pages: true, search: true },
  studio: { tools: ['select', 'highlight', 'underline', 'strike', 'ink', 'rect', 'line', 'text', 'note', 'date', 'image', 'signature', 'whiteout', 'redact'], start: 'select', pages: true, watermark: true, search: true },
};
const SWATCHES = ['#111111', '#d11a2a', '#1f6feb', '#14963c', '#ffd400', '#ff7a00', '#8a3ffc', '#ffffff'];
const uid = () => Math.random().toString(36).slice(2, 10);
const today = () => new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
const RECTISH = new Set(['highlight', 'rect', 'whiteout', 'redact', 'image', 'signature', 'note']);

export function PdfAnnotate() { return <Workspace preset="annotate" />; }
export function PdfSign() { return <Workspace preset="sign" />; }
export function PdfRedact() { return <Workspace preset="redact" />; }
export function PdfEditor() { return <Workspace preset="editor" />; }
export function PdfStudio() { return <Workspace preset="studio" />; }

function Workspace({ preset }) {
  const cfg = PRESETS[preset];
  const { file, doc, picker, reset } = usePdfDoc();
  const [pages, setPages] = useState([]); // [{ id, n }]
  const [sizes, setSizes] = useState({}); // n -> [w, h]
  const [objs, setObjs] = useState({}); // pageId -> [obj]
  const [hist, setHist] = useState([]);
  const [tool, setTool] = useState(cfg.start);
  const [sel, setSel] = useState(null); // { pid, id }
  const [color, setColor] = useState(null);
  const [stroke, setStroke] = useState(2);
  const [fontSize, setFontSize] = useState(14);
  const [zoom, setZoom] = useState(1);
  const [boxW, setBoxW] = useState(800);
  const [pending, setPending] = useState(null); // { src, ratio } image to place
  const [pad, setPad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [fields, setFields] = useState(null);
  const [formVals, setFormVals] = useState({});
  const [flatten, setFlatten] = useState(false);
  const [wm, setWm] = useState('');
  const [sigs, setSigs] = useState([]);
  const scroller = useRef(null);
  const imgInput = useRef(null);

  useEffect(() => { if (!doc) return; setPages(Array.from({ length: doc.numPages }, (_, i) => ({ id: `p${i + 1}`, n: i + 1 }))); setObjs({}); setHist([]); setSel(null); setFields(null); setFormVals({}); }, [doc]);
  useEffect(() => { if (!scroller.current) return; const ro = new ResizeObserver(([e]) => setBoxW(e.contentRect.width)); ro.observe(scroller.current); return () => ro.disconnect(); }, [doc]);
  useEffect(() => { // form fields
    if (!doc || !cfg.forms || !file) return; let off = false;
    (async () => { try { const { PDFDocument } = await import('pdf-lib'); const d = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true }); const fs = d.getForm().getFields().map(fieldInfo).filter(Boolean); if (!off) setFields(fs); } catch { if (!off) setFields([]); } })();
    return () => { off = true; };
  }, [doc, file, cfg.forms]);

  const objsRef = useRef(objs); objsRef.current = objs;
  const dragBase = useRef(null);
  const commit = useCallback((fn) => { setHist((h) => [...h.slice(-60), objsRef.current]); setObjs(fn); }, []);
  const undo = () => { if (!hist.length) return; setObjs(hist[hist.length - 1]); setHist(hist.slice(0, -1)); setSel(null); };
  const update = (pid, id, patch, record = true) => (record ? commit : setObjs)((o) => ({ ...o, [pid]: (o[pid] ?? []).map((x) => (x.id === id ? { ...x, ...patch } : x)) }));
  const removeSel = () => { if (!sel) return; commit((o) => ({ ...o, [sel.pid]: (o[sel.pid] ?? []).filter((x) => x.id !== sel.id) })); setSel(null); };
  const selObj = sel ? objs[sel.pid]?.find((x) => x.id === sel.id) : null;

  useEffect(() => {
    const key = (e) => {
      if (/input|textarea|select/i.test(e.target.tagName)) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); removeSel(); }
      if (e.key === 'Escape') { setSel(null); setPending(null); }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  });

  const curColor = color ?? TOOLS[tool]?.color ?? '#111111';
  const pickTool = (t) => { setTool(t); setSel(null); if (t === 'signature' && !pending) setPad(true); if (t === 'image') imgInput.current?.click(); };
  const onImage = async (f) => { if (!f) return; const url = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); }); const im = await loadImg(url); setPending({ src: await toPngUrl(im), ratio: im.height / im.width, kind: 'image' }); setTool('image'); };

  /* ---------- search (redaction / jump) ---------- */
  const [q, setQ] = useState('');
  const [found, setFound] = useState(null);
  const findBoxes = async (mark) => {
    const term = q.trim(); if (!term) return; let re;
    if (term === '@email') re = /[\w.+-]+@[\w-]+\.[\w.-]+/g; else if (term === '@phone') re = /\+?\d[\d\s().-]{7,}\d/g; else if (term === '@number') re = /\d[\d,.-]{3,}/g;
    else re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    const res = [];
    for (const pg of pages) {
      const page = await doc.getPage(pg.n); const vp = page.getViewport({ scale: 1 }); const tc = await page.getTextContent();
      for (const it of tc.items) { if (!it.str) continue; re.lastIndex = 0; let m;
        while ((m = re.exec(it.str))) {
          // Works for any text direction: walk along the baseline vector and up the glyph-height vector.
          const tx = pdfjs.Util.transform(vp.transform, it.transform); const fh = Math.hypot(tx[2], tx[3]) || 10; const bl = Math.hypot(tx[0], tx[1]) || 1;
          const dir = [tx[0] / bl, tx[1] / bl], up = [tx[2] / fh, tx[3] / fh]; const w = it.width * vp.scale; const len = it.str.length || 1;
          const a = (w * m.index) / len - 1, b = (w * (m.index + m[0].length)) / len + 1; const pts = [];
          for (const t of [a, b]) for (const u of [-0.3 * fh, 1.05 * fh]) pts.push([tx[4] + dir[0] * t + up[0] * u, tx[5] + dir[1] * t + up[1] * u]);
          const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]); const x0 = Math.min(...xs), y0 = Math.min(...ys);
          res.push({ pid: pg.id, n: pg.n, x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0, text: m[0] }); if (!m[0].length) re.lastIndex++; } }
    }
    setFound(res);
    if (mark && res.length) commit((o) => { const n = { ...o }; for (const r of res) n[r.pid] = [...(n[r.pid] ?? []), { id: uid(), type: 'redact', x: r.x, y: r.y, w: r.w, h: r.h }]; return n; });
    if (res[0]) scroller.current?.querySelector(`[data-pid="${res[0].pid}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  /* ---------- export ---------- */
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const bytes = await exportPdf({ file, doc, pages, objs, sizes, formVals, fields, flatten, wm });
      downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `${baseName(file.name)}-${preset === 'sign' ? 'signed' : preset === 'redact' ? 'redacted' : preset === 'annotate' ? 'annotated' : 'edited'}.pdf`);
    } catch (e) { setErr(/encrypt/i.test(e.message) ? 'This PDF is encrypted. Use Unlock PDF first.' : e.message); }
    setBusy(false);
  };

  if (!doc) return picker;
  const width = Math.max(260, Math.min(boxW - 40, 920) * zoom);
  const total = Object.values(objs).reduce((a, l) => a + l.length, 0);
  const redactions = Object.values(objs).flat().filter((x) => x.type === 'redact').length;
  return (
    <div className="stack">
      <input ref={imgInput} type="file" accept="image/*" hidden onChange={(e) => { onImage(e.target.files[0]); e.target.value = ''; }} />
      <div className="file-row" style={{ marginTop: 0 }}><span className="name">{file.name}</span><span className="muted">{doc.numPages} pages · {fmtBytes(file.size)}</span><button className="icon-btn" aria-label="Close file" onClick={reset}><X size={14} /></button></div>
      <div className="panel" style={{ padding: 8, position: 'sticky', top: 8, zIndex: 5 }}>
        <div className="row" style={{ gap: 4 }}>
          {cfg.tools.map((t) => { const T = TOOLS[t]; const I = T.icon; return <button key={t} title={T.label} className={`btn btn-sm ${tool === t ? 'btn-primary' : 'btn-secondary'}`} onClick={() => pickTool(t)}><I size={14} />{cfg.tools.length <= 6 && T.label}</button>; })}
          <span style={{ width: 1, height: 24, background: 'var(--edge)', margin: '0 4px' }} />
          {!['select', 'image', 'signature', 'whiteout', 'redact'].includes(tool) && SWATCHES.map((c) => <button key={c} aria-label={`Color ${c}`} onClick={() => { setColor(c); if (selObj) update(sel.pid, sel.id, { color: c }); }} style={{ width: 20, height: 20, borderRadius: 99, background: c, border: curColor === c ? '2px solid var(--ink)' : '1px solid var(--line-mid)' }} />)}
          {['ink', 'rect', 'line', 'underline', 'strike'].includes(tool) && <label className="row" style={{ gap: 4, fontSize: 12 }}>Width<input type="range" min={1} max={12} value={stroke} onChange={(e) => setStroke(+e.target.value)} style={{ width: 70 }} /></label>}
          {['text', 'note', 'date'].includes(tool) && <label className="row" style={{ gap: 4, fontSize: 12 }}>Size<input type="number" className="field" style={{ width: 56, height: 28 }} min={6} max={96} value={fontSize} onChange={(e) => setFontSize(+e.target.value || 12)} /></label>}
          <span style={{ flex: 1 }} />
          <button className="icon-btn" title="Undo (⌘Z)" disabled={!hist.length} onClick={undo}><Undo2 size={14} /></button>
          {sel && <button className="icon-btn" title="Delete selected (Del)" onClick={removeSel}><Trash2 size={14} /></button>}
          <button className="icon-btn" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))}><ZoomOut size={14} /></button>
          <span className="mono" style={{ fontSize: 12, width: 40, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
          <button className="icon-btn" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(3, z + 0.15))}><ZoomIn size={14} /></button>
        </div>
        {pending && <div className="row" style={{ marginTop: 8, fontSize: 12.5 }}><img src={pending.src} alt="" style={{ height: 28, background: '#fff', borderRadius: 4 }} /><span>Click on a page to place it.</span><button className="btn btn-sm" onClick={() => setPending(null)}>Cancel</button>
          {tool === 'signature' && <button className="btn btn-sm btn-secondary" onClick={() => setPad(true)}>New signature</button>}</div>}
        {tool === 'signature' && !pending && sigs.length > 0 && <div className="row" style={{ marginTop: 8 }}><span className="muted" style={{ fontSize: 12 }}>Saved:</span>{sigs.map((s, i) => <button key={i} className="btn btn-sm btn-secondary" style={{ height: 34 }} onClick={() => setPending(s)}><img src={s.src} alt="" style={{ height: 24 }} /></button>)}<button className="btn btn-sm" onClick={() => setPad(true)}>+ New</button></div>}
      </div>
      {pad && <SignaturePad onDone={(s) => { setPad(false); if (s) { setSigs((l) => [s, ...l].slice(0, 6)); setPending(s); setTool('signature'); } }} />}
      {cfg.search && <form className="panel row" style={{ padding: 10 }} onSubmit={(e) => { e.preventDefault(); findBoxes(false); }}>
        <Search size={15} /><input className="field" style={{ flex: 1, minWidth: 180 }} placeholder={preset === 'redact' || tool === 'redact' ? 'Text to redact · or @email, @phone, @number' : 'Find text'} value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn-sm btn-secondary">Find</button>
        {(preset === 'redact' || cfg.tools.includes('redact')) && <button type="button" className="btn btn-sm btn-primary" onClick={() => findBoxes(true)}>Redact all matches</button>}
        {found && <span className="muted" style={{ fontSize: 12 }}>{found.length} match{found.length === 1 ? '' : 'es'}{found.length ? ` on ${new Set(found.map((f) => f.n)).size} page(s)` : ''}</span>}
      </form>}
      <div className="split" style={{ display: 'grid', gridTemplateColumns: cfg.pages || (fields && fields.length) || selObj ? 'minmax(0,1fr) 250px' : '1fr', gap: 14, alignItems: 'start' }}>
        <div ref={scroller} style={{ height: '78vh', overflow: 'auto', background: 'var(--surface-2)', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', alignItems: zoom > 1 ? 'flex-start' : 'center', gap: 18 }}>
          {pages.map((pg, i) => (
            <div key={pg.id} data-pid={pg.id}>
              <div className="muted" style={{ fontSize: 11.5, marginBottom: 4 }}>Page {i + 1}{pg.n !== i + 1 ? ` (originally ${pg.n})` : ''}</div>
              <PageCanvas doc={doc} n={pg.n} width={width} onSize={(s) => setSizes((m) => (m[pg.n] ? m : { ...m, [pg.n]: s }))}>
                {sizes[pg.n] && <Overlay size={sizes[pg.n]} list={objs[pg.id] ?? []} tool={tool} color={curColor} stroke={stroke} fontSize={fontSize} pending={pending}
                  sel={sel?.pid === pg.id ? sel.id : null} found={found?.filter((f) => f.pid === pg.id)}
                  onSelect={(id) => setSel(id ? { pid: pg.id, id } : null)}
                  onAdd={(o) => { commit((m) => ({ ...m, [pg.id]: [...(m[pg.id] ?? []), o] })); if (['text', 'note', 'date', 'image', 'signature'].includes(o.type)) { setSel({ pid: pg.id, id: o.id }); if (o.type === 'image') setPending(null); } }}
                  onChange={(id, patch) => update(pg.id, id, patch, false)} onBegin={() => { dragBase.current = objsRef.current; }} onEnd={(changed) => { if (changed && dragBase.current) setHist((h) => [...h.slice(-60), dragBase.current]); dragBase.current = null; }} onNeedPad={() => setPad(true)} onNeedImage={() => imgInput.current?.click()} />}
              </PageCanvas>
            </div>
          ))}
        </div>
        {(cfg.pages || (fields && fields.length > 0) || selObj) && (
          <div className="stack" style={{ position: 'sticky', top: 80 }}>
            {selObj && <Props o={selObj} onChange={(patch) => update(sel.pid, sel.id, patch)} onDelete={removeSel} />}
            {fields && fields.length > 0 && <FormPanel fields={fields} vals={formVals} setVals={setFormVals} flatten={flatten} setFlatten={setFlatten} />}
            {cfg.pages && <PagePanel pages={pages} setPages={setPages} objs={objs} onJump={(pid) => scroller.current?.querySelector(`[data-pid="${pid}"]`)?.scrollIntoView({ behavior: 'smooth' })} />}
          </div>
        )}
      </div>
      {cfg.watermark && <div className="panel row"><span className="label" style={{ margin: 0 }}>Watermark on export</span><input className="field" style={{ flex: 1 }} placeholder="e.g. DRAFT (leave blank for none)" value={wm} onChange={(e) => setWm(e.target.value)} /></div>}
      {redactions > 0 && <div className="panel muted" style={{ fontSize: 12.5 }}>🔒 {redactions} redaction{redactions > 1 ? 's' : ''}. Pages with redactions are flattened to images on export so the hidden text is truly removed, not just covered. Document metadata is cleared too.</div>}
      {err && <div className="err">{err}</div>}
      <button className="btn btn-lg btn-primary" disabled={busy || !pages.length} onClick={save}><Download size={17} />{busy ? 'Saving…' : `Save PDF${total ? ` (${total} change${total > 1 ? 's' : ''})` : ''}`}</button>
    </div>
  );
}

/* ---------- overlay with pointer editing ---------- */
function Overlay({ size: [W, H], list, tool, color, stroke, fontSize, pending, sel, found, onSelect, onAdd, onChange, onBegin, onEnd, onNeedPad, onNeedImage }) {
  const svg = useRef(null);
  const [draft, setDraft] = useState(null);
  const drag = useRef(null);
  const pt = (e) => { const r = svg.current.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H]; };
  const down = (e) => {
    const [x, y] = pt(e); const hit = e.target.closest?.('[data-id]')?.dataset.id; const handle = e.target.dataset?.handle;
    if (tool === 'select' || (hit && (hit === sel || ['text', 'note', 'date', 'image', 'signature'].includes(tool)))) {
      if (hit) { onSelect(hit); const o = list.find((z) => z.id === hit); drag.current = { id: hit, x0: x, y0: y, o, handle, moved: false }; onBegin(); svg.current.setPointerCapture(e.pointerId); }
      else onSelect(null);
      return;
    }
    if (['text', 'note', 'date'].includes(tool)) {
      onAdd(tool === 'note' ? { id: uid(), type: 'note', x, y, w: 160, h: 70, text: 'Comment', size: Math.min(fontSize, 12), color }
        : { id: uid(), type: 'text', x, y: y - fontSize * 0.6, text: tool === 'date' ? today() : 'Text', size: fontSize, color });
      return;
    }
    if (tool === 'image' || tool === 'signature') {
      if (!pending) { if (tool === 'signature') onNeedPad(); else onNeedImage(); return; }
      const w = tool === 'signature' ? 150 : Math.min(240, W * 0.4); const h = w * pending.ratio;
      onAdd({ id: uid(), type: tool, x: x - w / 2, y: y - h / 2, w, h, src: pending.src }); return;
    }
    svg.current.setPointerCapture(e.pointerId);
    setDraft(tool === 'ink' ? { type: 'ink', pts: [[x, y]] } : { type: tool, x0: x, y0: y, x, y });
  };
  const move = (e) => {
    const [x, y] = pt(e);
    if (drag.current) {
      const { id, x0, y0, o, handle } = drag.current; const dx = x - x0, dy = y - y0; if (Math.abs(dx) + Math.abs(dy) > 0.5) drag.current.moved = true;
      if (handle) { if (o.type === 'text') onChange(id, { size: Math.max(5, o.size + dy * 0.6) }, false);
        else { let w = Math.max(6, o.w + dx), h = Math.max(4, o.h + dy); if (o.type === 'image' || o.type === 'signature') h = w * (o.h / o.w); onChange(id, { w, h }, false); } }
      else if (o.type === 'ink') onChange(id, { pts: o.pts.map(([a, b]) => [a + dx, b + dy]) }, false);
      else if (o.type === 'line' || o.type === 'underline' || o.type === 'strike') onChange(id, { x: o.x + dx, y: o.y + dy, x2: o.x2 + dx, y2: o.y2 + dy }, false);
      else onChange(id, { x: o.x + dx, y: o.y + dy }, false);
      return;
    }
    if (!draft) return;
    if (draft.type === 'ink') setDraft({ ...draft, pts: [...draft.pts, [x, y]] }); else setDraft({ ...draft, x, y });
  };
  const up = () => {
    if (drag.current) { onEnd(drag.current.moved); drag.current = null; return; }
    if (!draft) return; const d = draft; setDraft(null);
    if (d.type === 'ink') { if (d.pts.length > 1) onAdd({ id: uid(), type: 'ink', pts: simplify(d.pts), color, stroke }); return; }
    const x = Math.min(d.x0, d.x), y = Math.min(d.y0, d.y), w = Math.abs(d.x - d.x0), h = Math.abs(d.y - d.y0);
    if (d.type === 'line') { if (Math.hypot(w, h) > 3) onAdd({ id: uid(), type: 'line', x: d.x0, y: d.y0, x2: d.x, y2: d.y, color, stroke }); return; }
    if (d.type === 'underline' || d.type === 'strike') { if (w > 3) { const yy = d.type === 'underline' ? Math.max(d.y0, d.y) : (d.y0 + d.y) / 2; onAdd({ id: uid(), type: d.type, x, y: yy, x2: x + w, y2: yy, color, stroke: Math.max(1, stroke * 0.75) }); } return; }
    if (w < 3 || h < 3) return;
    onAdd({ id: uid(), type: d.type, x, y, w, h, color, stroke });
  };
  const cursor = tool === 'select' ? 'default' : ['text', 'note', 'date'].includes(tool) ? 'text' : 'crosshair';
  const dr = draft && draft.type !== 'ink' ? { x: Math.min(draft.x0, draft.x), y: Math.min(draft.y0, draft.y), w: Math.abs(draft.x - draft.x0), h: Math.abs(draft.y - draft.y0) } : null;
  return (
    <svg ref={svg} viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', cursor, touchAction: 'none' }} onPointerDown={down} onPointerMove={move} onPointerUp={up}>
      {found?.map((f, i) => <rect key={`f${i}`} x={f.x} y={f.y} width={f.w} height={f.h} fill="#ffd40055" stroke="#ff9f00" strokeWidth={0.6} pointerEvents="none" />)}
      {list.map((o) => <Shape key={o.id} o={o} selected={o.id === sel} />)}
      {draft?.type === 'ink' && <polyline points={draft.pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" />}
      {dr && (draft.type === 'line' ? <line x1={draft.x0} y1={draft.y0} x2={draft.x} y2={draft.y} stroke={color} strokeWidth={stroke} />
        : <Shape o={{ ...dr, type: draft.type === 'underline' || draft.type === 'strike' ? 'highlight' : draft.type, color: draft.type === 'underline' || draft.type === 'strike' ? '#1f6feb' : color, stroke }} />)}
    </svg>
  );
}
function Shape({ o, selected }) {
  const common = { 'data-id': o.id, style: { cursor: 'move' } };
  let el;
  switch (o.type) {
    case 'highlight': el = <rect {...common} x={o.x} y={o.y} width={o.w} height={o.h} fill={o.color} fillOpacity={0.35} style={{ ...common.style, mixBlendMode: 'multiply' }} />; break;
    case 'rect': el = <rect {...common} x={o.x} y={o.y} width={o.w} height={o.h} fill="transparent" stroke={o.color} strokeWidth={o.stroke} />; break;
    case 'whiteout': el = <rect {...common} x={o.x} y={o.y} width={o.w} height={o.h} fill="#fff" stroke={selected ? '#3554f5' : '#ddd'} strokeWidth={0.5} strokeDasharray="2 2" />; break;
    case 'redact': el = <rect {...common} x={o.x} y={o.y} width={o.w} height={o.h} fill="#000" fillOpacity={0.88} stroke="#d11a2a" strokeWidth={0.8} />; break;
    case 'line': case 'underline': case 'strike': el = <g {...common}><line x1={o.x} y1={o.y} x2={o.x2} y2={o.y2} stroke="transparent" strokeWidth={10} /><line x1={o.x} y1={o.y} x2={o.x2} y2={o.y2} stroke={o.color} strokeWidth={o.stroke} strokeLinecap="round" /></g>; break;
    case 'ink': el = <g {...common}><polyline points={o.pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="transparent" strokeWidth={10} /><polyline points={o.pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={o.color} strokeWidth={o.stroke} strokeLinecap="round" strokeLinejoin="round" /></g>; break;
    case 'text': el = <text {...common} x={o.x} y={o.y} fontSize={o.size} fill={o.color} fontFamily="Helvetica, Arial, sans-serif" style={{ ...common.style, userSelect: 'none', whiteSpace: 'pre' }}>{String(o.text).split('\n').map((l, i) => <tspan key={i} x={o.x} dy={i ? o.size * 1.2 : o.size * 0.85}>{l || ' '}</tspan>)}</text>; break;
    case 'note': el = <g {...common}><rect x={o.x} y={o.y} width={o.w} height={o.h} fill="#fff6b0" stroke="#e0c200" strokeWidth={0.8} rx={2} /><text x={o.x + 6} y={o.y} fontSize={o.size} fill={o.color} fontFamily="Helvetica, Arial, sans-serif">{wrapLines(o.text, o.w - 12, o.size).map((l, i) => <tspan key={i} x={o.x + 6} dy={i ? o.size * 1.2 : o.size * 1.25}>{l}</tspan>)}</text></g>; break;
    case 'image': case 'signature': el = <image {...common} href={o.src} x={o.x} y={o.y} width={o.w} height={o.h} preserveAspectRatio="none" />; break;
    default: el = null;
  }
  if (!selected) return el;
  const b = bounds(o);
  return <g>{el}<rect x={b.x - 2} y={b.y - 2} width={b.w + 4} height={b.h + 4} fill="none" stroke="#3554f5" strokeWidth={1} strokeDasharray="4 3" pointerEvents="none" />
    {(RECTISH.has(o.type) || o.type === 'text') && <rect data-id={o.id} data-handle="1" x={b.x + b.w - 3} y={b.y + b.h - 3} width={8} height={8} fill="#3554f5" style={{ cursor: 'nwse-resize' }} />}</g>;
}
function bounds(o) {
  if (o.type === 'ink') { const xs = o.pts.map((p) => p[0]), ys = o.pts.map((p) => p[1]); return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; }
  if (o.x2 != null) return { x: Math.min(o.x, o.x2), y: Math.min(o.y, o.y2) - 2, w: Math.abs(o.x2 - o.x), h: Math.abs(o.y2 - o.y) + 4 };
  if (o.type === 'text') { const lines = String(o.text).split('\n'); return { x: o.x, y: o.y, w: Math.max(...lines.map((l) => l.length)) * o.size * 0.52, h: lines.length * o.size * 1.2 }; }
  return { x: o.x, y: o.y, w: o.w, h: o.h };
}
function simplify(pts, tol = 0.6) { const out = [pts[0]]; for (const p of pts.slice(1)) { const l = out[out.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > tol) out.push(p); } return out; }
function wrapLines(text, maxW, size) { const out = []; for (const para of String(text).split('\n')) { let cur = ''; for (const w of para.split(' ')) { const t = cur ? `${cur} ${w}` : w; if (t.length * size * 0.5 > maxW && cur) { out.push(cur); cur = w; } else cur = t; } out.push(cur); } return out; }

function Props({ o, onChange, onDelete }) {
  return (
    <div className="panel stack" style={{ padding: 12 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}><span className="label" style={{ margin: 0 }}>{TOOLS[o.type]?.label ?? o.type}</span><button className="btn btn-sm btn-secondary" onClick={onDelete}><Trash2 size={12} />Delete</button></div>
      {(o.type === 'text' || o.type === 'note') && <>
        <textarea className="field" rows={3} value={o.text} autoFocus onChange={(e) => onChange({ text: e.target.value })} onFocus={(e) => e.target.select()} />
        <label className="row" style={{ fontSize: 12 }}>Size <input type="number" className="field" style={{ width: 70 }} min={5} max={120} value={Math.round(o.size)} onChange={(e) => onChange({ size: +e.target.value || 12 })} /></label>
      </>}
      {o.color && <div className="row" style={{ gap: 4 }}>{SWATCHES.map((c) => <button key={c} aria-label={`Color ${c}`} onClick={() => onChange({ color: c })} style={{ width: 20, height: 20, borderRadius: 99, background: c, border: o.color === c ? '2px solid var(--ink)' : '1px solid var(--line-mid)' }} />)}</div>}
      {o.stroke != null && <label className="row" style={{ fontSize: 12 }}>Width <input type="range" min={0.5} max={12} step={0.5} value={o.stroke} onChange={(e) => onChange({ stroke: +e.target.value })} /></label>}
      <div className="muted" style={{ fontSize: 11.5 }}>Drag to move{RECTISH.has(o.type) || o.type === 'text' ? ' · drag the blue corner to resize' : ''} · Delete key removes.</div>
    </div>
  );
}

function PagePanel({ pages, setPages, objs, onJump }) {
  const mv = (i, d) => setPages((p) => { const a = [...p]; [a[i], a[i + d]] = [a[i + d], a[i]]; return a; });
  return (
    <div className="panel" style={{ padding: 12, maxHeight: '40vh', overflow: 'auto' }}>
      <div className="label">Pages ({pages.length})</div>
      {pages.map((p, i) => (
        <div key={p.id} className="row" style={{ gap: 4, padding: '3px 0', borderBottom: '1px solid var(--line-soft)' }}>
          <button className="btn btn-sm" style={{ flex: 1, justifyContent: 'flex-start' }} onClick={() => onJump(p.id)}>Page {i + 1}{p.n !== i + 1 && <span className="muted">&nbsp;(was {p.n})</span>}{objs[p.id]?.length ? <span className="muted">&nbsp;· {objs[p.id].length}✎</span> : null}</button>
          <button className="icon-btn" style={{ width: 26, height: 26 }} aria-label="Move up" disabled={!i} onClick={() => mv(i, -1)}><ArrowUp size={12} /></button>
          <button className="icon-btn" style={{ width: 26, height: 26 }} aria-label="Move down" disabled={i === pages.length - 1} onClick={() => mv(i, 1)}><ArrowDown size={12} /></button>
          <button className="icon-btn" style={{ width: 26, height: 26 }} aria-label="Delete page" disabled={pages.length < 2} onClick={() => setPages((a) => a.filter((x) => x.id !== p.id))}><Trash2 size={12} /></button>
        </div>
      ))}
    </div>
  );
}

/* ---------- forms ---------- */
function fieldInfo(f) {
  const t = f.constructor.name; const name = f.getName();
  try {
    if (t === 'PDFTextField') return { name, kind: 'text', value: f.getText() ?? '', multi: f.isMultiline() };
    if (t === 'PDFCheckBox') return { name, kind: 'check', value: f.isChecked() };
    if (t === 'PDFDropdown' || t === 'PDFOptionList') return { name, kind: 'select', value: f.getSelected()[0] ?? '', options: f.getOptions() };
    if (t === 'PDFRadioGroup') return { name, kind: 'radio', value: f.getSelected() ?? '', options: f.getOptions() };
  } catch { return null; }
  return null;
}
function FormPanel({ fields, vals, setVals, flatten, setFlatten }) {
  const v = (f) => (vals[f.name] !== undefined ? vals[f.name] : f.value);
  const set = (f, x) => setVals((s) => ({ ...s, [f.name]: x }));
  return (
    <div className="panel" style={{ padding: 12, maxHeight: '45vh', overflow: 'auto' }}>
      <div className="label">Form fields ({fields.length})</div>
      <div className="stack" style={{ gap: 8 }}>
        {fields.map((f) => (
          <div key={f.name}>
            {f.kind === 'check' ? <label className="check"><input type="checkbox" checked={!!v(f)} onChange={(e) => set(f, e.target.checked)} />{f.name}</label> : <>
              <div style={{ fontSize: 11.5, fontWeight: 650, marginBottom: 3, wordBreak: 'break-all' }}>{f.name}</div>
              {f.kind === 'text' && (f.multi ? <textarea className="field" rows={2} value={v(f)} onChange={(e) => set(f, e.target.value)} /> : <input className="field" value={v(f)} onChange={(e) => set(f, e.target.value)} />)}
              {(f.kind === 'select' || f.kind === 'radio') && <select className="field" value={v(f)} onChange={(e) => set(f, e.target.value)}><option value="">—</option>{f.options.map((o) => <option key={o} value={o}>{o}</option>)}</select>}
            </>}
          </div>
        ))}
      </div>
      <label className="check" style={{ marginTop: 10 }}><input type="checkbox" checked={flatten} onChange={(e) => setFlatten(e.target.checked)} />Flatten form on save</label>
    </div>
  );
}

/* ---------- signature pad ---------- */
const SIG_FONTS = ['"Brush Script MT", "Segoe Script", cursive', '"Snell Roundhand", "Lucida Handwriting", cursive', '"Segoe Print", "Bradley Hand", cursive', 'Georgia, serif'];
function SignaturePad({ onDone }) {
  const [mode, setMode] = useState('draw');
  const [ink, setInk] = useState('#0b2a8a');
  const [name, setName] = useState('');
  const [font, setFont] = useState(0);
  const [upload, setUpload] = useState(null);
  const cv = useRef(null); const drawing = useRef(false); const has = useRef(false);
  useEffect(() => { if (mode !== 'draw' || !cv.current) return; const c = cv.current; c.width = c.clientWidth * 2; c.height = c.clientHeight * 2; has.current = false; }, [mode]);
  const p = (e) => { const r = cv.current.getBoundingClientRect(); return [(e.clientX - r.left) * 2, (e.clientY - r.top) * 2]; };
  const typed = useMemo(() => { if (!name.trim()) return null; const c = canvasOf(1200, 300); const x = c.getContext('2d'); x.fillStyle = ink; x.font = `150px ${SIG_FONTS[font]}`; x.textBaseline = 'middle'; x.fillText(name, 30, 150); return c; }, [name, font, ink]);
  const finish = async () => {
    let c;
    if (mode === 'draw') { if (!has.current) return; c = cv.current; }
    else if (mode === 'type') { if (!typed) return; c = typed; }
    else { if (!upload) return; c = upload; }
    const t = trim(c); if (!t) return; onDone({ src: t.toDataURL('image/png'), ratio: t.height / t.width, kind: 'signature' });
  };
  const onUpload = async (f) => { if (!f) return; const im = await loadImg(f); const c = canvasOf(im.width, im.height); const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) { const l = (d.data[i] + d.data[i + 1] + d.data[i + 2]) / 3; if (l > 200) d.data[i + 3] = 0; else if (l > 150) d.data[i + 3] = Math.round(((200 - l) / 50) * 255); } x.putImageData(d, 0, 0); setUpload(c); };
  return (
    <div className="panel stack" style={{ border: '2px solid var(--ink)' }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="tabs" style={{ minWidth: 260 }}>{[['draw', 'Draw'], ['type', 'Type'], ['upload', 'Upload']].map(([v, l]) => <button key={v} className={mode === v ? 'on' : ''} onClick={() => setMode(v)}>{l}</button>)}</div>
        <div className="row" style={{ gap: 6 }}>{['#111111', '#0b2a8a', '#1f6feb'].map((c) => <button key={c} aria-label={`Ink ${c}`} onClick={() => setInk(c)} style={{ width: 22, height: 22, borderRadius: 99, background: c, border: ink === c ? '2px solid var(--focus,#3554f5)' : '1px solid var(--line-mid)' }} />)}</div>
      </div>
      {mode === 'draw' && <canvas ref={cv} style={{ width: '100%', height: 180, background: '#fff', border: '1px dashed var(--line-mid)', borderRadius: 8, touchAction: 'none', cursor: 'crosshair' }}
        onPointerDown={(e) => { drawing.current = true; cv.current.setPointerCapture(e.pointerId); const x = cv.current.getContext('2d'); const [a, b] = p(e); x.beginPath(); x.moveTo(a, b); x.lineWidth = 5; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = ink; }}
        onPointerMove={(e) => { if (!drawing.current) return; const x = cv.current.getContext('2d'); const [a, b] = p(e); x.lineTo(a, b); x.stroke(); has.current = true; }}
        onPointerUp={() => { drawing.current = false; }} />}
      {mode === 'type' && <>
        <input className="field" placeholder="Type your name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <div className="row">{SIG_FONTS.map((f, i) => <button key={i} className={`btn ${font === i ? 'btn-primary' : 'btn-secondary'}`} style={{ fontFamily: f, fontSize: 20, height: 44, fontWeight: 400 }} onClick={() => setFont(i)}>{name || 'Signature'}</button>)}</div>
      </>}
      {mode === 'upload' && <>
        <input type="file" accept="image/*" onChange={(e) => onUpload(e.target.files[0])} />
        {upload && <img src={upload.toDataURL()} alt="Signature" style={{ maxHeight: 120, background: '#fff', border: '1px dashed var(--line-mid)', borderRadius: 8, alignSelf: 'flex-start' }} />}
        <div className="muted" style={{ fontSize: 12 }}>A photo of your signature on white paper works best; the white background is removed.</div>
      </>}
      <div className="row">
        <button className="btn btn-primary" onClick={finish}>Use signature</button>
        {mode === 'draw' && <button className="btn btn-secondary" onClick={() => { const c = cv.current; c.getContext('2d').clearRect(0, 0, c.width, c.height); has.current = false; }}>Clear</button>}
        <button className="btn" onClick={() => onDone(null)}>Cancel</button>
      </div>
    </div>
  );
}
function trim(c) {
  const x = c.getContext('2d', { willReadFrequently: true }); const d = x.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let i = 0; i < c.width; i++) if (d[(y * c.width + i) * 4 + 3] > 10) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null; const pad = 6; const o = canvasOf(x1 - x0 + pad * 2, y1 - y0 + pad * 2); o.getContext('2d').drawImage(c, -x0 + pad, -y0 + pad); return o;
}
async function toPngUrl(im) { const c = canvasOf(im.naturalWidth || im.width, im.naturalHeight || im.height); c.getContext('2d').drawImage(im, 0, 0); return c.toDataURL('image/png'); }

/* ---------- export ---------- */
async function exportPdf({ file, doc, pages, objs, formVals, fields, flatten, wm }) {
  const { PDFDocument, StandardFonts, rgb, degrees } = await import('pdf-lib');
  const src = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  const font = await src.embedFont(StandardFonts.Helvetica); const charset = new Set(font.getCharacterSet());
  const safe = (s) => [...String(s)].map((ch) => (charset.has(ch.codePointAt(0)) ? ch : ch.normalize('NFKD').replace(/[̀-ͯ]/g, '').split('').every((c) => charset.has(c.codePointAt(0))) ? ch.normalize('NFKD').replace(/[̀-ͯ]/g, '') : '?')).join('');
  const col = (hex) => { const n = parseInt((hex || '#000000').slice(1), 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
  // form values
  const hasForm = fields && fields.length > 0;
  if (hasForm) {
    const form = src.getForm();
    for (const [name, val] of Object.entries(formVals)) {
      try { const f = form.getField(name); const t = f.constructor.name;
        if (t === 'PDFTextField') f.setText(String(val)); else if (t === 'PDFCheckBox') { if (val) f.check(); else f.uncheck(); } else if (t === 'PDFDropdown' || t === 'PDFOptionList') { if (val) f.select(val); else f.clear(); } else if (t === 'PDFRadioGroup') { if (val) f.select(val); else f.clear(); }
      } catch { /* skip invalid */ }
    }
    if (Object.keys(formVals).length) try { form.updateFieldAppearances(font); } catch { /* keep */ }
  }
  const images = {};
  const embed = async (srcUrl) => (images[srcUrl] ??= await src.embedPng(await (await fetch(srcUrl)).arrayBuffer()));
  const anyRedact = pages.some((p) => (objs[p.id] ?? []).some((o) => o.type === 'redact'));
  if (hasForm && (flatten || anyRedact)) try { src.getForm().flatten(); } catch { /* ignore */ }

  /** Draws objects onto a pdf-lib page, mapping visual coords through the page rotation. */
  const drawObjs = async (page, list, rotated = true) => {
    const { width: W, height: Hh } = page.getSize(); const mb = page.getMediaBox(); const r = rotated ? ((page.getRotation().angle % 360) + 360) % 360 : 0;
    const VH = r % 180 ? W : Hh;
    const P = (X, Ytop) => { const Y = VH - Ytop; let x = X, y = Y; if (r === 90) { x = W - Y; y = X; } else if (r === 180) { x = W - X; y = Hh - Y; } else if (r === 270) { x = Y; y = Hh - X; } return { x: x + mb.x, y: y + mb.y }; };
    const box = (o) => { const a = P(o.x, o.y), b = P(o.x + o.w, o.y + o.h); return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }; };
    const rot = degrees(r);
    for (const o of list) {
      if (o.type === 'redact') continue;
      if (o.type === 'highlight') page.drawRectangle({ ...box(o), color: col(o.color), opacity: 0.35, blendMode: 'Multiply' });
      else if (o.type === 'rect') page.drawRectangle({ ...box(o), borderColor: col(o.color), borderWidth: o.stroke });
      else if (o.type === 'whiteout') page.drawRectangle({ ...box(o), color: rgb(1, 1, 1) });
      else if (o.type === 'line' || o.type === 'underline' || o.type === 'strike') page.drawLine({ start: P(o.x, o.y), end: P(o.x2, o.y2), thickness: o.stroke, color: col(o.color), opacity: o.type === 'line' ? 1 : 0.9 });
      else if (o.type === 'ink') for (let i = 1; i < o.pts.length; i++) page.drawLine({ start: P(...o.pts[i - 1]), end: P(...o.pts[i]), thickness: o.stroke, color: col(o.color) });
      else if (o.type === 'text') String(o.text).split('\n').forEach((ln, i) => { const q = P(o.x, o.y + o.size * 0.85 + i * o.size * 1.2); if (ln) page.drawText(safe(ln), { x: q.x, y: q.y, size: o.size, font, color: col(o.color), rotate: rot }); });
      else if (o.type === 'note') { page.drawRectangle({ ...box(o), color: rgb(1, 0.965, 0.69), borderColor: rgb(0.88, 0.76, 0), borderWidth: 0.8 }); wrapLines(o.text, o.w - 12, o.size).forEach((ln, i) => { const q = P(o.x + 6, o.y + o.size * 1.25 + i * o.size * 1.2); if (ln && o.size * 1.25 + i * o.size * 1.2 < o.h) page.drawText(safe(ln), { x: q.x, y: q.y, size: o.size, font, color: col(o.color), rotate: rot }); }); }
      else if (o.type === 'image' || o.type === 'signature') { const img = await embed(o.src); const q = P(o.x, o.y + o.h); page.drawImage(img, { x: q.x, y: q.y, width: o.w, height: o.h, rotate: rot }); }
    }
    if (wm) { const t = safe(wm); const VW = r % 180 ? Hh : W; const size = Math.min(110, (Math.hypot(VW, VH) * 0.7) / Math.max(1, font.widthOfTextAtSize(t, 1))); const ang = (Math.atan2(VH, VW) * 180) / Math.PI; const w = font.widthOfTextAtSize(t, size); const rad = (ang * Math.PI) / 180;
      const q = P(VW / 2 - (Math.cos(rad) * w) / 2 + Math.sin(rad) * size * 0.35, VH / 2 + (Math.sin(rad) * w) / 2 + Math.cos(rad) * size * 0.35); page.drawText(t, { x: q.x, y: q.y, size, font, color: rgb(0.8, 0.1, 0.15), opacity: 0.18, rotate: degrees(r + ang) }); }
  };

  const srcPages = src.getPages();
  for (const pg of pages) { const list = (objs[pg.id] ?? []); if (!list.some((o) => o.type === 'redact')) await drawObjs(srcPages[pg.n - 1], list); }
  const keepInPlace = hasForm && !flatten && !anyRedact;
  if (keepInPlace) { // preserve the live form: reorder/delete within the same document
    const all = src.getPages(); for (let i = all.length - 1; i >= 0; i--) src.removePage(i);
    for (const pg of pages) src.addPage(all[pg.n - 1]);
    src.setProducer('Dropkit by Krudex'); src.setModificationDate(new Date());
    return src.save();
  }
  const out = await PDFDocument.create();
  if (!anyRedact) { try { out.setTitle(src.getTitle() ?? ''); out.setAuthor(src.getAuthor() ?? ''); } catch { /* none */ } }
  out.setProducer('Dropkit by Krudex');
  for (const pg of pages) {
    const list = objs[pg.id] ?? [];
    if (list.some((o) => o.type === 'redact')) {
      const c = await renderPage(doc, pg.n, 2.5); const x = c.getContext('2d'); const vp = (await doc.getPage(pg.n)).getViewport({ scale: 1 }); const k = c.width / vp.width;
      x.fillStyle = '#000'; for (const o of list) if (o.type === 'redact') x.fillRect(Math.floor(o.x * k), Math.floor(o.y * k), Math.ceil(o.w * k) + 1, Math.ceil(o.h * k) + 1);
      const img = await out.embedJpg(await (await toBlob(c, 'image/jpeg', 0.92)).arrayBuffer()); const page = out.addPage([vp.width, vp.height]); page.drawImage(img, { x: 0, y: 0, width: vp.width, height: vp.height });
      await drawObjsOn(out, page, list, { rgb, degrees, StandardFonts }, wm);
    } else { const [cp] = await out.copyPages(src, [pg.n - 1]); out.addPage(cp); }
  }
  return out.save({ useObjectStreams: true });
}
/** Draw non-redaction objects on a freshly created (unrotated) page in another document. */
async function drawObjsOn(docOut, page, list, { rgb, degrees, StandardFonts }, wm) {
  const font = await docOut.embedFont(StandardFonts.Helvetica); const H = page.getHeight(); const W = page.getWidth();
  const col = (hex) => { const n = parseInt((hex || '#000000').slice(1), 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
  const cs = new Set(font.getCharacterSet()); const safe = (s) => [...String(s)].map((ch) => (cs.has(ch.codePointAt(0)) ? ch : '?')).join('');
  for (const o of list) {
    if (o.type === 'redact') continue;
    if (o.type === 'highlight') page.drawRectangle({ x: o.x, y: H - o.y - o.h, width: o.w, height: o.h, color: col(o.color), opacity: 0.35 });
    else if (o.type === 'rect') page.drawRectangle({ x: o.x, y: H - o.y - o.h, width: o.w, height: o.h, borderColor: col(o.color), borderWidth: o.stroke });
    else if (o.type === 'whiteout') page.drawRectangle({ x: o.x, y: H - o.y - o.h, width: o.w, height: o.h, color: rgb(1, 1, 1) });
    else if (o.x2 != null) page.drawLine({ start: { x: o.x, y: H - o.y }, end: { x: o.x2, y: H - o.y2 }, thickness: o.stroke, color: col(o.color) });
    else if (o.type === 'ink') for (let i = 1; i < o.pts.length; i++) page.drawLine({ start: { x: o.pts[i - 1][0], y: H - o.pts[i - 1][1] }, end: { x: o.pts[i][0], y: H - o.pts[i][1] }, thickness: o.stroke, color: col(o.color) });
    else if (o.type === 'text') String(o.text).split('\n').forEach((ln, i) => ln && page.drawText(safe(ln), { x: o.x, y: H - o.y - o.size * 0.85 - i * o.size * 1.2, size: o.size, font, color: col(o.color) }));
    else if (o.type === 'note') { page.drawRectangle({ x: o.x, y: H - o.y - o.h, width: o.w, height: o.h, color: rgb(1, 0.965, 0.69) }); wrapLines(o.text, o.w - 12, o.size).forEach((ln, i) => ln && page.drawText(safe(ln), { x: o.x + 6, y: H - o.y - o.size * 1.25 - i * o.size * 1.2, size: o.size, font, color: col(o.color) })); }
    else if (o.type === 'image' || o.type === 'signature') { const img = await docOut.embedPng(await (await fetch(o.src)).arrayBuffer()); page.drawImage(img, { x: o.x, y: H - o.y - o.h, width: o.w, height: o.h }); }
  }
  if (wm) { const t = safe(wm); const size = Math.min(110, (Math.hypot(W, H) * 0.7) / Math.max(1, font.widthOfTextAtSize(t, 1))); const ang = Math.atan2(H, W); const w = font.widthOfTextAtSize(t, size);
    page.drawText(t, { x: W / 2 - (Math.cos(ang) * w) / 2 + Math.sin(ang) * size * 0.35, y: H / 2 - (Math.sin(ang) * w) / 2 - Math.cos(ang) * size * 0.35, size, font, color: rgb(0.8, 0.1, 0.15), opacity: 0.18, rotate: degrees((ang * 180) / Math.PI) }); }
}
