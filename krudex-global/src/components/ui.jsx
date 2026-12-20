import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Copy, Check, Upload } from 'lucide-react';
import { getIcon, CAT_BY_ID } from '../data/catalog.js';
import { IMPLEMENTED } from '../tools/registry.js';

export function Logo() {
  return (
    <Link to="/" className="logo" aria-label="Dropkit by Krudex home">
      <span className="logo-mark" aria-hidden="true">
        <i style={{ background: '#3554f5' }} /><i style={{ background: '#f3b1a8' }} />
        <i style={{ background: '#f6dc84' }} /><i style={{ background: '#aee3c6' }} />
      </span>
      <span className="logo-text">Dropkit<small>by Krudex</small></span>
    </Link>
  );
}

export function CatChip({ cat, icon, size = 16 }) {
  const Icon = getIcon(icon);
  return (
    <span className="cat-chip" data-cat={cat} aria-hidden="true">
      <Icon size={size} strokeWidth={2.25} />
    </span>
  );
}

export function ToolCard({ tool }) {
  return (
    <li style={{ display: 'flex' }}>
      <Link to={`/tools/${tool.slug}/`} data-cat={tool.cat} className="card press tcard" style={{ width: '100%' }}>
        <CatChip cat={tool.cat} icon={tool.icon} />
        <span className="grow">
          <b>{tool.name}{IMPLEMENTED[tool.slug] && <span className="live">LIVE</span>}</b>
          <span className="d">{tool.desc}</span>
        </span>
        <ArrowUpRight className="go" size={16} strokeWidth={2.75} />
      </Link>
    </li>
  );
}

export function SectionTitle({ children, right }) {
  return (
    <div className="section-title">
      <h2>{children}</h2>
      <span className="rule" />
      {right}
    </div>
  );
}

export function catName(id) {
  return CAT_BY_ID[id]?.name ?? id;
}

let toastTimer;
export function toast(msg) {
  let el = document.getElementById('kg-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'kg-toast';
    el.className = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.style.display = 'none'), 1600);
}

export function CopyBtn({ text, label = 'Copy', small }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className={`btn btn-secondary ${small ? 'btn-sm' : ''}`}
      onClick={async () => {
        try { await navigator.clipboard.writeText(text ?? ''); } catch { toast('Copy failed: your browser blocked clipboard access'); return; }
        setDone(true);
        toast('Copied');
        setTimeout(() => setDone(false), 1200);
      }}
      disabled={!text}
      aria-label={label}
    >
      {done ? <Check size={14} /> : <Copy size={14} />}
      {label && <span>{label}</span>}
    </button>
  );
}

/** Reads dropped folders recursively; each File gets a `relPath` like "folder/sub/a.txt". */
async function filesFromDrop(dt) {
  const entries = [...(dt.items ?? [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length || entries.every((e) => e.isFile)) return [...dt.files];
  const out = [];
  const walk = async (entry, path) => {
    if (entry.isFile) { const f = await new Promise((ok, bad) => entry.file(ok, bad)); try { Object.defineProperty(f, 'relPath', { value: path + f.name }); } catch { /* read-only */ } out.push(f); return; }
    const reader = entry.createReader(); let batch;
    do { batch = await new Promise((ok, bad) => reader.readEntries(ok, bad)); for (const e of batch) await walk(e, `${path}${entry.name}/`); } while (batch.length);
  };
  for (const e of entries) await walk(e, '');
  return out;
}
export const relPath = (f) => f.relPath || f.webkitRelativePath || f.name;

export function DropZone({ accept, multiple, onFiles, hint, folder }) {
  const input = useRef(null);
  const dir = useRef(null);
  const [drag, setDrag] = useState(false);
  return (
    <div
      className={`dropzone ${drag ? 'drag' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={async (e) => { e.preventDefault(); setDrag(false); onFiles(multiple ? await filesFromDrop(e.dataTransfer) : [...e.dataTransfer.files]); }}
    >
      <Upload size={26} />
      <b>Drop {folder ? 'files or a folder' : multiple ? 'files' : 'a file'} here</b>
      <div>{hint}</div>
      <div className="row" style={{ marginTop: 14, justifyContent: 'center' }}>
        <button className="btn btn-primary" onClick={() => input.current.click()}>Choose file{multiple ? 's' : ''}</button>
        {folder && <button className="btn btn-secondary" onClick={() => dir.current.click()}>Choose folder</button>}
      </div>
      <input ref={input} type="file" hidden accept={accept} multiple={multiple}
        onChange={(e) => { onFiles([...e.target.files]); e.target.value = ''; }} />
      {folder && <input ref={dir} type="file" hidden webkitdirectory="" directory="" multiple
        onChange={(e) => { onFiles([...e.target.files]); e.target.value = ''; }} />}
    </div>
  );
}

export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function fmtBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(2)} MB`;
}
