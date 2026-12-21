// Photo Editor: crop, rotate, adjust, filter, and layer text / shapes / drawings / images over a photo. All on-device.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Undo2, Redo2, Type, Square, Circle, ArrowUpRight, Pencil, ImagePlus, RotateCw, RotateCcw, FlipHorizontal, FlipVertical, Trash2, MousePointer2, ChevronUp, ChevronDown, X, Check } from 'lucide-react';
import { DropZone } from '../components/ui.jsx';
import { downloadBlob, loadImg, canvasOf, toBlob, baseName, fmtBytes } from '../lib/util.js';
import { takePending } from '../lib/handoff.js';

const ADJ0 = { brightness: 100, contrast: 100, saturate: 100, hue: 0, blur: 0, warmth: 0, vignette: 0, sepia: 0, grayscale: 0, fade: 0 };
const PRESETS = [
  ['Original', {}], ['Vivid', { contrast: 115, saturate: 140 }], ['Warm', { warmth: 35, saturate: 110 }], ['Cool', { warmth: -35, brightness: 103 }],
  ['B&W', { grayscale: 100, contrast: 115 }], ['Noir', { grayscale: 100, contrast: 160, brightness: 90, vignette: 50 }], ['Sepia', { sepia: 80, contrast: 105 }],
  ['Fade', { fade: 35, contrast: 90, saturate: 85 }], ['Drama', { contrast: 145, saturate: 80, vignette: 45 }], ['Retro', { sepia: 35, hue: -10, fade: 20, vignette: 30 }], ['Pop', { saturate: 180, contrast: 120, brightness: 105 }],
];
const SLIDERS = [['brightness', 'Brightness', 0, 200], ['contrast', 'Contrast', 0, 200], ['saturate', 'Saturation', 0, 300], ['hue', 'Hue', -180, 180], ['warmth', 'Warmth', -100, 100], ['fade', 'Fade', 0, 100], ['vignette', 'Vignette', 0, 100], ['sepia', 'Sepia', 0, 100], ['grayscale', 'Grayscale', 0, 100], ['blur', 'Blur', 0, 20]];
const FONTS = ['Inter, system-ui, sans-serif', 'Georgia, serif', '"Courier New", monospace', 'Impact, "Arial Black", sans-serif', '"Brush Script MT", cursive', '"Comic Sans MS", cursive'];
let uid = 1;
const S = ({ label, children }) => <label style={{ display: 'grid', gap: 3, fontSize: 12 }}><span className="muted">{label}</span>{children}</label>;
const ratio = (s) => { const [a, b] = s.split(':').map(Number); return a / b; };

function cssFilter(a) { return [`brightness(${a.brightness}%)`, `contrast(${a.contrast}%)`, `saturate(${a.saturate}%)`, a.hue && `hue-rotate(${a.hue}deg)`, a.sepia && `sepia(${a.sepia}%)`, a.grayscale && `grayscale(${a.grayscale}%)`, a.blur && `blur(${a.blur}px)`].filter(Boolean).join(' '); }
function drawArrow(g, x1, y1, x2, y2, w) { const a = Math.atan2(y2 - y1, x2 - x1), h = Math.max(10, w * 3.2); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2 - Math.cos(a) * h * 0.6, y2 - Math.sin(a) * h * 0.6); g.stroke(); g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - h * Math.cos(a - 0.45), y2 - h * Math.sin(a - 0.45)); g.lineTo(x2 - h * Math.cos(a + 0.45), y2 - h * Math.sin(a + 0.45)); g.closePath(); g.fill(); }
function textBox(g, L) { g.font = `${L.italic ? 'italic ' : ''}${L.bold ? 700 : 400} ${L.size}px ${L.font}`; const lines = L.text.split('\n'); const w = Math.max(...lines.map((s) => g.measureText(s).width), 4); return { w, h: lines.length * L.size * 1.2, lines }; }
function bounds(g, L) {
  if (L.type === 'text') { const { w, h } = textBox(g, L); const x = L.align === 'center' ? L.x - w / 2 : L.align === 'right' ? L.x - w : L.x; return [x - 6, L.y - 6, w + 12, h + 12]; }
  if (L.type === 'draw') { const xs = L.pts.map((p) => p[0]), ys = L.pts.map((p) => p[1]); const p = L.width; return [Math.min(...xs) - p, Math.min(...ys) - p, Math.max(...xs) - Math.min(...xs) + 2 * p, Math.max(...ys) - Math.min(...ys) + 2 * p]; }
  if (L.type === 'arrow') { const p = L.width * 3; return [Math.min(L.x, L.x2) - p, Math.min(L.y, L.y2) - p, Math.abs(L.x2 - L.x) + 2 * p, Math.abs(L.y2 - L.y) + 2 * p]; }
  return [Math.min(L.x, L.x + L.w), Math.min(L.y, L.y + L.h), Math.abs(L.w), Math.abs(L.h)];
}
function drawLayer(g, L) {
  g.save(); g.globalAlpha = L.opacity ?? 1;
  if (L.shadow) { g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 12; g.shadowOffsetY = 3; }
  g.strokeStyle = L.color; g.fillStyle = L.color; g.lineWidth = L.width ?? 4; g.lineCap = 'round'; g.lineJoin = 'round';
  if (L.type === 'text') {
    const { lines } = textBox(g, L); g.textBaseline = 'top'; g.textAlign = L.align;
    lines.forEach((s, i) => { const y = L.y + i * L.size * 1.2; if (L.bg) { const w = g.measureText(s).width; const x = L.align === 'center' ? L.x - w / 2 : L.align === 'right' ? L.x - w : L.x; g.save(); g.shadowColor = 'transparent'; g.fillStyle = L.bg; g.fillRect(x - L.size * 0.25, y - L.size * 0.08, w + L.size * 0.5, L.size * 1.2); g.restore(); g.fillStyle = L.color; } if (L.outline) { g.save(); g.shadowColor = 'transparent'; g.lineWidth = Math.max(2, L.size / 9); g.strokeStyle = L.outline; g.strokeText(s, L.x, y); g.restore(); } g.fillText(s, L.x, y); });
  } else if (L.type === 'rect') { if (L.fill) g.fillRect(L.x, L.y, L.w, L.h); else g.strokeRect(L.x, L.y, L.w, L.h); }
  else if (L.type === 'ellipse') { g.beginPath(); g.ellipse(L.x + L.w / 2, L.y + L.h / 2, Math.abs(L.w / 2), Math.abs(L.h / 2), 0, 0, Math.PI * 2); if (L.fill) g.fill(); else g.stroke(); }
  else if (L.type === 'arrow') drawArrow(g, L.x, L.y, L.x2, L.y2, L.width);
  else if (L.type === 'draw') { g.beginPath(); L.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (L.pts.length === 1) g.lineTo(L.pts[0][0] + 0.1, L.pts[0][1]); if (L.highlighter) { g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.45; } g.stroke(); }
  else if (L.type === 'image') g.drawImage(L.img, L.x, L.y, L.w, L.h);
  g.restore();
}
function compose(base, adj, layers, { sel, crop } = {}) {
  const W = base.width, H = base.height; const c = canvasOf(W, H); const g = c.getContext('2d');
  g.filter = cssFilter(adj); g.drawImage(base, 0, 0); g.filter = 'none';
  if (adj.warmth) { g.save(); g.globalCompositeOperation = 'soft-light'; g.globalAlpha = Math.abs(adj.warmth) / 100 * 0.6; g.fillStyle = adj.warmth > 0 ? '#ff9a2e' : '#2e8bff'; g.fillRect(0, 0, W, H); g.restore(); }
  if (adj.fade) { g.save(); g.globalCompositeOperation = 'lighten'; g.globalAlpha = adj.fade / 100 * 0.5; g.fillStyle = '#3a3a3a'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; g.globalAlpha = adj.fade / 100 * 0.12; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.restore(); }
  if (adj.vignette) { const r = Math.hypot(W, H) / 2; const gr = g.createRadialGradient(W / 2, H / 2, r * (1 - adj.vignette / 150) * 0.55, W / 2, H / 2, r); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${adj.vignette / 100 * 0.85})`); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  for (const L of layers) drawLayer(g, L);
  const k = Math.max(W, H) / 900;
  if (sel) { const L = layers.find((l) => l.id === sel); if (L) { const [x, y, w, h] = bounds(g, L); g.save(); g.setLineDash([6 * k, 4 * k]); g.lineWidth = 1.5 * k; g.strokeStyle = '#ffd400'; g.strokeRect(x, y, w, h); if (L.type !== 'text' && L.type !== 'draw' && L.type !== 'arrow') { g.setLineDash([]); g.fillStyle = '#ffd400'; g.fillRect(x + w - 6 * k, y + h - 6 * k, 12 * k, 12 * k); } g.restore(); } }
  if (crop) { const [x, y, w, h] = crop; g.save(); g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.rect(0, 0, W, H); g.rect(x, y + h, w, -h); g.fill('evenodd'); g.strokeStyle = '#fff'; g.lineWidth = 2 * k; g.strokeRect(x, y, w, h); g.lineWidth = 0.7 * k; g.globalAlpha = 0.6; for (let i = 1; i < 3; i++) { g.beginPath(); g.moveTo(x + (w * i) / 3, y); g.lineTo(x + (w * i) / 3, y + h); g.moveTo(x, y + (h * i) / 3); g.lineTo(x + w, y + (h * i) / 3); g.stroke(); } g.restore(); }
  return c;
}
function transformBase(base, op) {
  const W = base.width, H = base.height;
  if (op === 'cw' || op === 'ccw') { const c = canvasOf(H, W); const g = c.getContext('2d'); g.translate(H / 2, W / 2); g.rotate(op === 'cw' ? Math.PI / 2 : -Math.PI / 2); g.drawImage(base, -W / 2, -H / 2); return c; }
  const c = canvasOf(W, H); const g = c.getContext('2d'); if (op === 'fh') { g.translate(W, 0); g.scale(-1, 1); } else { g.translate(0, H); g.scale(1, -1); } g.drawImage(base, 0, 0); return c;
}
function mapLayers(layers, op, W, H) {
  const P = (x, y) => (op === 'cw' ? [H - y, x] : op === 'ccw' ? [y, W - x] : op === 'fh' ? [W - x, y] : [x, H - y]);
  return layers.map((L) => {
    if (L.type === 'text') { const [x, y] = P(L.x, L.y); return { ...L, x, y }; }
    if (L.type === 'draw') return { ...L, pts: L.pts.map(([x, y]) => P(x, y)) };
    if (L.type === 'arrow') { const [x, y] = P(L.x, L.y), [x2, y2] = P(L.x2, L.y2); return { ...L, x, y, x2, y2 }; }
    const [a, b] = P(L.x, L.y), [c, d] = P(L.x + L.w, L.y + L.h); return { ...L, x: Math.min(a, c), y: Math.min(b, d), w: Math.abs(c - a), h: Math.abs(d - b) };
  });
}

export default function PhotoEditor() {
  const [doc, setDoc] = useState(null); // { base, adj, layers }
  const [hist, setHist] = useState({ past: [], future: [] });
  const [name, setName] = useState('photo'); const [srcSize, setSrcSize] = useState(0);
  const [tab, setTab] = useState('adjust'); const [tool, setTool] = useState('move'); const [sel, setSel] = useState(null);
  const [style, setStyle] = useState({ color: '#ffffff', width: 6, size: 64, font: FONTS[0], bold: true, italic: false, align: 'left', outline: '#000000', bg: '', shadow: true, fill: false, opacity: 1, highlighter: false });
  const [crop, setCrop] = useState(null); const [cropAR, setCropAR] = useState('free');
  const [exp, setExp] = useState({ fmt: 'image/jpeg', q: 0.9, scale: 1 }); const [outInfo, setOutInfo] = useState('');
  const view = useRef(null); const drag = useRef(null); const fileIn = useRef(null);
  const commit = (next) => { setHist((h) => ({ past: [...h.past.slice(-40), doc], future: [] })); setDoc(next); };
  const undo = () => setHist((h) => { if (!h.past.length) return h; const prev = h.past.at(-1); const cur = doc; setDoc(prev); return { past: h.past.slice(0, -1), future: [cur, ...h.future] }; });
  const redo = () => setHist((h) => { if (!h.future.length) return h; const nxt = h.future[0]; const cur = doc; setDoc(nxt); return { past: [...h.past, cur], future: h.future.slice(1) }; });
  const open = async (f) => { const url = URL.createObjectURL(f); try { const img = await loadImg(url); const c = canvasOf(img.naturalWidth, img.naturalHeight); c.getContext('2d').drawImage(img, 0, 0); setDoc({ base: c, adj: { ...ADJ0 }, layers: [] }); setHist({ past: [], future: [] }); setName(baseName(f.name)); setSrcSize(f.size); setSel(null); setCrop(null); setTool('move'); } finally { URL.revokeObjectURL(url); } };
  useEffect(() => { const f = takePending('files')?.files[0]; if (f) open(f); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const rendered = useMemo(() => (doc ? compose(doc.base, doc.adj, doc.layers, { sel: tool === 'move' ? sel : null, crop: tab === 'crop' ? crop : null }) : null), [doc, sel, crop, tab, tool]);
  useEffect(() => { const v = view.current; if (!v || !rendered) return; v.width = rendered.width; v.height = rendered.height; v.getContext('2d').drawImage(rendered, 0, 0); }, [rendered]);
  useEffect(() => { if (tab === 'crop' && doc && !crop) setCrop([0, 0, doc.base.width, doc.base.height]); if (tab !== 'crop') setCrop(null); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e) => { if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return; if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel && doc) { e.preventDefault(); commit({ ...doc, layers: doc.layers.filter((l) => l.id !== sel) }); setSel(null); } };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });
  const selL = doc?.layers.find((l) => l.id === sel);
  const patchSel = (p, live = false) => { setStyle((s) => ({ ...s, ...p })); if (!selL) return; const layers = doc.layers.map((l) => (l.id === sel ? { ...l, ...p } : l)); if (live) setDoc({ ...doc, layers }); else commit({ ...doc, layers }); };
  const setAdj = (p, live) => { const next = { ...doc, adj: { ...doc.adj, ...p } }; if (live) setDoc(next); else commit(next); };
  const pt = (e) => { const r = view.current.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * view.current.width, ((e.clientY - r.top) / r.height) * view.current.height]; };
  const hit = (x, y) => { const g = view.current.getContext('2d'); for (let i = doc.layers.length - 1; i >= 0; i--) { const [bx, by, bw, bh] = bounds(g, doc.layers[i]); if (x >= bx && x <= bx + bw && y >= by && y <= by + bh) return doc.layers[i]; } return null; };
  const k = doc ? Math.max(doc.base.width, doc.base.height) / 900 : 1;
  const down = (e) => {
    if (!doc) return; e.currentTarget.setPointerCapture(e.pointerId); const [x, y] = pt(e);
    if (tab === 'crop' && crop) { const [cx, cy, cw, ch] = crop; const near = (a, b) => Math.abs(a - b) < 24 * k; const mode = near(x, cx + cw) && near(y, cy + ch) ? 'br' : near(x, cx) && near(y, cy) ? 'tl' : x > cx && x < cx + cw && y > cy && y < cy + ch ? 'move' : 'new'; drag.current = { kind: 'crop', mode, x, y, crop }; return; }
    if (tool === 'move') { const L = hit(x, y); setSel(L?.id ?? null); if (L) { const [bx, by, bw, bh] = bounds(view.current.getContext('2d'), L); const resize = L.type !== 'text' && L.type !== 'draw' && L.type !== 'arrow' && Math.abs(x - (bx + bw)) < 18 * k && Math.abs(y - (by + bh)) < 18 * k; drag.current = { kind: resize ? 'resize' : 'move', x, y, start: doc, L }; } return; }
    if (tool === 'text') { const L = { id: uid++, type: 'text', x, y, text: 'Your text', ...style, width: undefined }; commit({ ...doc, layers: [...doc.layers, L] }); setSel(L.id); setTool('move'); return; }
    const base = { id: uid++, color: style.color, width: style.width * k, opacity: style.opacity, shadow: style.shadow, fill: style.fill };
    const L = tool === 'draw' ? { ...base, type: 'draw', pts: [[x, y]], highlighter: style.highlighter } : tool === 'arrow' ? { ...base, type: 'arrow', x, y, x2: x, y2: y } : { ...base, type: tool, x, y, w: 0, h: 0 };
    drag.current = { kind: 'create', start: doc, L }; setDoc({ ...doc, layers: [...doc.layers, L] });
  };
  const move = (e) => {
    const d = drag.current; if (!d) return; const [x, y] = pt(e);
    if (d.kind === 'crop') { const [cx, cy, cw, ch] = d.crop; const W = doc.base.width, H = doc.base.height; let r; if (d.mode === 'move') { const nx = Math.min(Math.max(0, cx + x - d.x), W - cw), ny = Math.min(Math.max(0, cy + y - d.y), H - ch); r = [nx, ny, cw, ch]; } else { const ox = d.mode === 'br' ? cx : d.mode === 'tl' ? cx + cw : d.x, oy = d.mode === 'br' ? cy : d.mode === 'tl' ? cy + ch : d.y; let w = x - ox, h = y - oy; const ar = cropAR === 'free' ? 0 : cropAR === 'orig' ? W / H : ratio(cropAR); if (ar) h = (Math.sign(h) || 1) * Math.abs(w) / ar; let nx = Math.min(ox, ox + w), ny = Math.min(oy, oy + h); w = Math.abs(w); h = Math.abs(h); nx = Math.max(0, nx); ny = Math.max(0, ny); w = Math.min(w, W - nx); h = Math.min(h, H - ny); if (ar) { if (w / h > ar) w = h * ar; else h = w / ar; } r = [nx, ny, w, h]; } setCrop(r.map(Math.round)); return; }
    if (d.kind === 'create') { const L = d.L.type === 'draw' ? { ...d.L, pts: [...d.L.pts, [x, y]] } : d.L.type === 'arrow' ? { ...d.L, x2: x, y2: y } : { ...d.L, w: x - d.L.x, h: e.shiftKey ? (Math.sign(y - d.L.y) || 1) * Math.abs(x - d.L.x) : y - d.L.y }; d.L = L; setDoc({ ...d.start, layers: [...d.start.layers, L] }); return; }
    const dx = x - d.x, dy = y - d.y; const L = d.L;
    const nl = d.kind === 'resize' ? { ...L, w: Math.max(8, L.w + dx), h: L.type === 'image' && !e.shiftKey ? Math.max(8, L.w + dx) * (L.h / L.w) : Math.max(8, L.h + dy) } : L.type === 'draw' ? { ...L, pts: L.pts.map(([a, b]) => [a + dx, b + dy]) } : L.type === 'arrow' ? { ...L, x: L.x + dx, y: L.y + dy, x2: L.x2 + dx, y2: L.y2 + dy } : { ...L, x: L.x + dx, y: L.y + dy };
    setDoc({ ...d.start, layers: d.start.layers.map((l) => (l.id === L.id ? nl : l)) });
  };
  const up = () => {
    const d = drag.current; drag.current = null; if (!d || d.kind === 'crop') return;
    if (d.kind === 'create') { const L = d.L; const tiny = L.type === 'arrow' ? Math.hypot(L.x2 - L.x, L.y2 - L.y) < 4 : L.type !== 'draw' && Math.abs(L.w) < 4 && Math.abs(L.h) < 4; if (tiny) { setDoc(d.start); return; } const norm = L.type === 'rect' || L.type === 'ellipse' ? { ...L, x: Math.min(L.x, L.x + L.w), y: Math.min(L.y, L.y + L.h), w: Math.abs(L.w), h: Math.abs(L.h) } : L; setHist((h) => ({ past: [...h.past.slice(-40), d.start], future: [] })); setDoc({ ...d.start, layers: [...d.start.layers, norm] }); return; }
    if (doc !== d.start) setHist((h) => ({ past: [...h.past.slice(-40), d.start], future: [] }));
  };
  const applyCrop = () => { const [x, y, w, h] = crop; if (w < 2 || h < 2) return; const c = canvasOf(w, h); c.getContext('2d').drawImage(doc.base, x, y, w, h, 0, 0, w, h); commit({ ...doc, base: c, layers: doc.layers.map((L) => (L.type === 'draw' ? { ...L, pts: L.pts.map(([a, b]) => [a - x, b - y]) } : L.type === 'arrow' ? { ...L, x: L.x - x, y: L.y - y, x2: L.x2 - x, y2: L.y2 - y } : { ...L, x: L.x - x, y: L.y - y })) }); setCrop([0, 0, w, h]); };
  const geo = (op) => commit({ ...doc, base: transformBase(doc.base, op), layers: mapLayers(doc.layers, op, doc.base.width, doc.base.height) });
  const addImage = async (f) => { const url = URL.createObjectURL(f); const img = await loadImg(url); const W = doc.base.width, H = doc.base.height; const s = Math.min(1, (W * 0.4) / img.naturalWidth, (H * 0.4) / img.naturalHeight); const L = { id: uid++, type: 'image', img, x: W / 2 - (img.naturalWidth * s) / 2, y: H / 2 - (img.naturalHeight * s) / 2, w: img.naturalWidth * s, h: img.naturalHeight * s, opacity: 1 }; commit({ ...doc, layers: [...doc.layers, L] }); setSel(L.id); setTool('move'); };
  const reorder = (dir) => { const i = doc.layers.findIndex((l) => l.id === sel); const j = i + dir; if (i < 0 || j < 0 || j >= doc.layers.length) return; const a = doc.layers.slice(); [a[i], a[j]] = [a[j], a[i]]; commit({ ...doc, layers: a }); };
  const exportImg = async () => { let c = compose(doc.base, doc.adj, doc.layers); if (+exp.scale !== 1) { const s = canvasOf(c.width * exp.scale, c.height * exp.scale); const g = s.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, s.width, s.height); c = s; } if (exp.fmt === 'image/jpeg') { const j = canvasOf(c.width, c.height); const g = j.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, j.width, j.height); g.drawImage(c, 0, 0); c = j; } const b = await toBlob(c, exp.fmt, +exp.q); setOutInfo(`${c.width}×${c.height} · ${fmtBytes(b.size)}`); downloadBlob(b, `${name}-edited.${{ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[exp.fmt]}`); };

  if (!doc) return <DropZone accept="image/*" onFiles={(f) => open(f[0])} hint="JPG, PNG, WebP, GIF, AVIF: edited on this device, never uploaded" />;
  const btn = (t, icon, label) => <button key={t} className={`btn btn-sm ${tool === t ? 'btn-primary' : 'btn-secondary'}`} onClick={() => { setTool(t); if (tab === 'crop') setTab('layers'); }} title={label}>{icon}{label}</button>;
  const cursor = tab === 'crop' ? 'crosshair' : tool === 'move' ? 'default' : tool === 'text' ? 'text' : 'crosshair';
  return (
    <div className="stack">
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn btn-sm btn-secondary" onClick={undo} disabled={!hist.past.length}><Undo2 size={14} />Undo</button>
        <button className="btn btn-sm btn-secondary" onClick={redo} disabled={!hist.future.length}><Redo2 size={14} />Redo</button>
        <span style={{ width: 8 }} />
        {btn("move", <MousePointer2 size={14} />, "Select")}{btn("text", <Type size={14} />, "Text")}{btn("draw", <Pencil size={14} />, "Draw")}
        {btn("rect", <Square size={14} />, "Box")}{btn("ellipse", <Circle size={14} />, "Ellipse")}{btn("arrow", <ArrowUpRight size={14} />, "Arrow")}
        <button className="btn btn-sm btn-secondary" onClick={() => fileIn.current.click()}><ImagePlus size={14} />Image</button><input ref={fileIn} type="file" accept="image/*" hidden onChange={(e) => { if (e.target.files[0]) addImage(e.target.files[0]); e.target.value = ''; }} />
        <span style={{ flex: 1 }} />
        <span className="muted" style={{ fontSize: 12 }}>{doc.base.width}×{doc.base.height}</span>
        <button className="btn btn-sm btn-secondary" onClick={() => { setDoc(null); setSel(null); }}><X size={14} />Close</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 290px', gap: 14, alignItems: 'start' }} className="pe-grid">
        <div className="panel" style={{ padding: 10, background: 'repeating-conic-gradient(rgba(127,127,127,.15) 0 25%, transparent 0 50%) 0 0/20px 20px', textAlign: 'center' }}>
          <canvas ref={view} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={(e) => { const [x, y] = pt(e); const L = hit(x, y); if (L?.type === 'text') { setSel(L.id); setTab('layers'); setTimeout(() => document.getElementById('pe-text')?.focus(), 30); } }} style={{ maxWidth: '100%', maxHeight: '70vh', touchAction: 'none', cursor, display: 'block', margin: '0 auto' }} aria-label="Photo canvas" />
        </div>
        <div className="panel stack" style={{ gap: 10 }}>
          <div className="tabs">{[['adjust', 'Adjust'], ['filters', 'Filters'], ['crop', 'Crop'], ['layers', 'Layers'], ['export', 'Export']].map(([kk, l]) => <button key={kk} className={tab === kk ? 'on' : ''} onClick={() => setTab(kk)}>{l}</button>)}</div>
          {tab === 'adjust' && <>{SLIDERS.map(([kk, l, mn, mx]) => <S key={kk} label={`${l} · ${doc.adj[kk]}`}><input type="range" min={mn} max={mx} value={doc.adj[kk]} onChange={(e) => setAdj({ [kk]: +e.target.value }, true)} onPointerDown={() => setHist((h) => ({ past: [...h.past.slice(-40), doc], future: [] }))} onDoubleClick={() => setAdj({ [kk]: ADJ0[kk] })} /></S>)}<button className="btn btn-sm btn-secondary" onClick={() => setAdj(ADJ0)}>Reset adjustments</button><div className="muted" style={{ fontSize: 11 }}>Double-click a slider to reset it.</div></>}
          {tab === 'filters' && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>{PRESETS.map(([l, p]) => { const a = { ...ADJ0, ...p }; const on = Object.keys(ADJ0).every((kk) => doc.adj[kk] === a[kk]); return <button key={l} className={`btn btn-sm ${on ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAdj(a)}>{l}</button>; })}</div>}
          {tab === 'crop' && <>
            <S label="Aspect ratio"><select className="field" value={cropAR} onChange={(e) => { const ar = e.target.value; setCropAR(ar); const W = doc.base.width, H = doc.base.height; if (ar === 'free') return setCrop([0, 0, W, H]); const r = ar === 'orig' ? W / H : ratio(ar); const w = W / H > r ? H * r : W, h = w / r; setCrop([Math.round((W - w) / 2), Math.round((H - h) / 2), Math.round(w), Math.round(h)]); return undefined; }}>{[['free', 'Free'], ['orig', 'Original'], ['1:1', '1:1 Square'], ['4:5', '4:5 Portrait'], ['3:2', '3:2'], ['4:3', '4:3'], ['16:9', '16:9'], ['9:16', '9:16 Story'], ['2:3', '2:3']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></S>
            {crop && <div className="muted" style={{ fontSize: 12 }}>Selection {crop[2]}×{crop[3]} at {crop[0]},{crop[1]}. Drag inside to move, drag corners to resize, or drag outside for a new box.</div>}
            <button className="btn btn-primary" onClick={applyCrop}><Check size={14} />Apply crop</button>
            <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}><button className="btn btn-sm btn-secondary" onClick={() => { geo('ccw'); setCrop(null); setTimeout(() => setTab('crop'), 0); }}><RotateCcw size={14} />Left</button><button className="btn btn-sm btn-secondary" onClick={() => { geo('cw'); setCrop(null); }}><RotateCw size={14} />Right</button><button className="btn btn-sm btn-secondary" onClick={() => geo('fh')}><FlipHorizontal size={14} />Flip H</button><button className="btn btn-sm btn-secondary" onClick={() => geo('fv')}><FlipVertical size={14} />Flip V</button></div>
          </>}
          {tab === 'layers' && <>
            {(selL || ['text', 'draw', 'rect', 'ellipse', 'arrow'].includes(tool)) && <div className="stack" style={{ gap: 8 }}>
              <b style={{ fontSize: 13 }}>{selL ? `Selected: ${selL.type}` : `New ${tool}`}</b>
              {selL?.type === 'text' && <textarea id="pe-text" className="field" rows={2} value={selL.text} onChange={(e) => patchSel({ text: e.target.value }, true)} />}
              {selL?.type !== 'image' && <div className="row"><S label="Color"><input type="color" value={selL?.color ?? style.color} onChange={(e) => patchSel({ color: e.target.value }, true)} /></S>{(selL?.type === 'text' || (!selL && tool === 'text')) && <><S label="Outline"><input type="color" value={(selL?.outline ?? style.outline) || '#000000'} onChange={(e) => patchSel({ outline: e.target.value }, true)} /></S><label className="check" style={{ fontSize: 12 }}><input type="checkbox" checked={!!(selL?.outline ?? style.outline)} onChange={(e) => patchSel({ outline: e.target.checked ? '#000000' : '' })} />Outline</label></>}</div>}
              {(selL?.type === 'text' || (!selL && tool === 'text')) ? <>
                <S label={`Size · ${Math.round(selL?.size ?? style.size)}px`}><input type="range" min={10} max={Math.max(200, Math.round(doc.base.width / 4))} value={selL?.size ?? style.size} onChange={(e) => patchSel({ size: +e.target.value }, true)} /></S>
                <S label="Font"><select className="field" value={selL?.font ?? style.font} onChange={(e) => patchSel({ font: e.target.value })}>{FONTS.map((f) => <option key={f} value={f}>{f.split(',')[0].replace(/"/g, '')}</option>)}</select></S>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}><label className="check" style={{ fontSize: 12 }}><input type="checkbox" checked={selL?.bold ?? style.bold} onChange={(e) => patchSel({ bold: e.target.checked })} />Bold</label><label className="check" style={{ fontSize: 12 }}><input type="checkbox" checked={selL?.italic ?? style.italic} onChange={(e) => patchSel({ italic: e.target.checked })} />Italic</label><label className="check" style={{ fontSize: 12 }}><input type="checkbox" checked={!!(selL?.bg ?? style.bg)} onChange={(e) => patchSel({ bg: e.target.checked ? 'rgba(0,0,0,0.6)' : '' })} />Label bg</label>
                  <select className="field" style={{ width: 90 }} value={selL?.align ?? style.align} onChange={(e) => patchSel({ align: e.target.value })} aria-label="Align"><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></div>
              </> : selL?.type !== 'image' && <>
                <S label={`Stroke · ${Math.round((selL?.width ?? style.width * k) / k)}`}><input type="range" min={1} max={40} value={Math.round((selL?.width ?? style.width * k) / k)} onChange={(e) => { setStyle((s) => ({ ...s, width: +e.target.value })); if (selL) patchSel({ width: +e.target.value * k }, true); }} /></S>
                {(selL?.type === 'rect' || selL?.type === 'ellipse' || (!selL && (tool === 'rect' || tool === 'ellipse'))) && <label className="check" style={{ fontSize: 12 }}><input type="checkbox" checked={selL?.fill ?? style.fill} onChange={(e) => patchSel({ fill: e.target.checked })} />Filled</label>}
                {(selL?.type === 'draw' || (!selL && tool === 'draw')) && <label className="check" style={{ fontSize: 12 }}><input type="checkbox" checked={selL?.highlighter ?? style.highlighter} onChange={(e) => patchSel({ highlighter: e.target.checked })} />Highlighter</label>}
              </>}
              <S label={`Opacity · ${Math.round((selL?.opacity ?? style.opacity) * 100)}%`}><input type="range" min={0.1} max={1} step={0.05} value={selL?.opacity ?? style.opacity} onChange={(e) => patchSel({ opacity: +e.target.value }, true)} /></S>
              <label className="check" style={{ fontSize: 12 }}><input type="checkbox" checked={selL?.shadow ?? style.shadow} onChange={(e) => patchSel({ shadow: e.target.checked })} />Drop shadow</label>
              {selL && <div className="row" style={{ gap: 6 }}><button className="btn btn-sm btn-secondary" onClick={() => reorder(1)} title="Bring forward"><ChevronUp size={14} /></button><button className="btn btn-sm btn-secondary" onClick={() => reorder(-1)} title="Send back"><ChevronDown size={14} /></button><button className="btn btn-sm btn-secondary" onClick={() => { const c = { ...selL, id: uid++, x: selL.x + 20 * k, y: selL.y + 20 * k, ...(selL.type === 'draw' ? { pts: selL.pts.map(([a, b]) => [a + 20 * k, b + 20 * k]) } : {}), ...(selL.type === 'arrow' ? { x2: selL.x2 + 20 * k, y2: selL.y2 + 20 * k } : {}) }; commit({ ...doc, layers: [...doc.layers, c] }); setSel(c.id); }}>Duplicate</button><button className="btn btn-sm btn-secondary" onClick={() => { commit({ ...doc, layers: doc.layers.filter((l) => l.id !== sel) }); setSel(null); }}><Trash2 size={14} />Delete</button></div>}
            </div>}
            <b style={{ fontSize: 13 }}>Layers ({doc.layers.length})</b>
            {!doc.layers.length && <div className="muted" style={{ fontSize: 12 }}>Pick Text, Draw, Box, Ellipse, Arrow or Image above, then click or drag on the photo.</div>}
            <div className="stack" style={{ gap: 4, maxHeight: 220, overflow: 'auto' }}>{doc.layers.slice().reverse().map((L) => <button key={L.id} className={`btn btn-sm ${L.id === sel ? 'btn-primary' : 'btn-secondary'}`} style={{ justifyContent: 'flex-start' }} onClick={() => { setSel(L.id); setTool('move'); }}>{L.type === 'text' ? `“${L.text.slice(0, 22)}”` : L.type}</button>)}</div>
          </>}
          {tab === 'export' && <>
            <S label="Format"><select className="field" value={exp.fmt} onChange={(e) => setExp({ ...exp, fmt: e.target.value })}><option value="image/jpeg">JPG</option><option value="image/png">PNG (lossless)</option><option value="image/webp">WebP</option></select></S>
            {exp.fmt !== 'image/png' && <S label={`Quality · ${Math.round(exp.q * 100)}%`}><input type="range" min={0.3} max={1} step={0.01} value={exp.q} onChange={(e) => setExp({ ...exp, q: +e.target.value })} /></S>}
            <S label="Size"><select className="field" value={exp.scale} onChange={(e) => setExp({ ...exp, scale: +e.target.value })}>{[1, 0.75, 0.5, 0.25, 2].map((s) => <option key={s} value={s}>{s * 100}% · {Math.round(doc.base.width * s)}×{Math.round(doc.base.height * s)}</option>)}</select></S>
            <button className="btn btn-lg btn-primary" onClick={exportImg}><Download size={16} />Download</button>
            {outInfo && <div className="muted" style={{ fontSize: 12 }}>Saved {outInfo}{srcSize ? ` (original ${fmtBytes(srcSize)})` : ''}</div>}
          </>}
        </div>
      </div>
      <style>{`@media (max-width: 860px) { .pe-grid { grid-template-columns: 1fr !important; } }`}</style>
    </div>
  );
}
