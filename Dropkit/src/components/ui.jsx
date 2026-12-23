import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Check, Upload } from 'lucide-react';
import { getIcon, CAT_BY_ID } from '../data/catalog.js';
import { IMPLEMENTED } from '../tools/registry.js';

/** Four tool tiles forming a drop. Same artwork as public/dropkit-logo.svg. */
export function LogoMark({ className = 'logo-mark' }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
      <g transform="translate(16 18.4) scale(.9 1) rotate(45)">
        <path className="tile-top" fill="#3554f5" d="M-11.2 -12.4H-.6V-1.5A.9 .9 0 0 1 -1.5 -.6H-12.4V-11.2A1.2 1.2 0 0 1 -11.2 -12.4Z" />
        <path className="tile-right" fill="#ff8577" d="M1.5 .6H12.4A11.8 11.8 0 0 1 .6 12.4V1.5A.9 .9 0 0 1 1.5 .6Z" transform="rotate(-90)" />
        <path className="tile-bottom" fill="#ffc83d" d="M1.5 .6H12.4A11.8 11.8 0 0 1 .6 12.4V1.5A.9 .9 0 0 1 1.5 .6Z" />
        <path className="tile-left" fill="#35c98b" d="M1.5 .6H12.4A11.8 11.8 0 0 1 .6 12.4V1.5A.9 .9 0 0 1 1.5 .6Z" transform="rotate(90)" />
      </g>
    </svg>
  );
}

export function Logo() {
  return (
    <Link to="/" className="logo" aria-label="Dropkit by Krudex home">
      <LogoMark />
      <span className="logo-text">Dropkit<small>by Krudex</small></span>
    </Link>
  );
}

// The Krudex "X": blue forward chevron crossed by an ink-coloured back chevron.
// The ink half uses currentColor so it follows light/dark theme.
export function KrudexX({ className }) {
  return (
    <svg className={className} viewBox="0 0 122 133" aria-hidden="true" focusable="false">
      <polygon fill="currentColor" points="100,9 118,9 82,58 97,109 79,109 62,59" />
      <polygon fill="#2b7bb4" points="23,30 41,30 73,68 20,130 2,130 55,68" />
    </svg>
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
    <li>
      <Link to={`/tools/${tool.slug}/`} data-cat={tool.cat} className="tcard">
        <CatChip cat={tool.cat} icon={tool.icon} size={18} />
        <span className="grow">
          <b>{tool.name}{!IMPLEMENTED[tool.slug] && <span className="soon">Coming soon</span>}</b>
          <span className="d">{tool.desc}</span>
        </span>
      </Link>
    </li>
  );
}

export function ToolGrid({ tools }) {
  return <ul className="tool-grid">{tools.map((t) => <ToolCard key={t.slug} tool={t} />)}</ul>;
}

/** The single h1 of a page, with an optional description and actions on the right. */
export function PageHead({ title, desc, children }) {
  return (
    <header className="page-head">
      <div className="grow"><h1>{title}</h1>{desc && <p>{desc}</p>}</div>
      {children}
    </header>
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
    el.setAttribute('role', 'status');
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
      aria-label={label || 'Copy'}
      title={label ? undefined : 'Copy'}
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
