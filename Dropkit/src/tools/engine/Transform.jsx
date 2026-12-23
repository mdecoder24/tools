import { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, FolderOpen, RefreshCw, Play, X } from 'lucide-react';
import { DropZone, toast } from '../../components/ui.jsx';
import { fmtBytes } from '../../lib/util.js';
import { Opts, Output, initOpts, cleanOpts, usePendingText, usePendingFiles, useAsyncResult } from './common.jsx';

/**
 * Generic engine. def = {
 *   in: 'text' | 'two' | 'none' | 'file' | 'files',
 *   sample, sampleB, inLabel, inLabelB, accept,
 *   opts: [...], fn(input, opts, extra) => result | Promise<result>,
 *   live (default true), button, downloadName, layout: 'stack' | 'side'
 * }
 */
const MAX_TEXT = 50 * 1024 * 1024;
async function readText(file, set) {
  if (!file) return;
  if (file.size > MAX_TEXT) { toast('That file is too large to open as text (50 MB limit)'); return; }
  const t = await file.text();
  if (t.slice(0, 4000).includes('\u0000')) { toast('That looks like a binary file, not text'); return; }
  set(t.replace(/^\uFEFF/, '')); toast(`Opened ${file.name}`);
}

/** Text box with Sample, Open file and Clear. A file dropped on it is read as text. */
function TextInput({ val, set, label, sample, minHeight, placeholder }) {
  const file = useRef(null); const [drag, setDrag] = useState(false);
  const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  return (
    <div className="panel">
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <span className="label" style={{ margin: 0 }}>{label}</span>
        <div className="row">
          {sample && val !== sample && <button className="btn btn-sm btn-secondary" onClick={() => set(sample)}>Sample</button>}
          <button className="btn btn-sm btn-secondary" onClick={() => file.current.click()}><FolderOpen size={13} />Open file</button>
          <button className="btn btn-sm btn-secondary" disabled={!val} onClick={() => set('')}>Clear</button>
        </div>
      </div>
      <textarea className={`field ${drag ? 'drag' : ''}`} aria-label={label} style={{ minHeight }} value={val} placeholder={placeholder} onChange={(e) => set(e.target.value)} spellCheck={false}
        onDragOver={(e) => { if (hasFiles(e)) { e.preventDefault(); setDrag(true); } }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { setDrag(false); if (hasFiles(e)) { e.preventDefault(); readText(e.dataTransfer.files[0], set); } }} />
      <input ref={file} type="file" hidden onChange={(e) => { readText(e.target.files[0], set); e.target.value = ''; }} />
    </div>
  );
}

export default function Transform({ def }) {
  const mode = def.in ?? 'text';
  const [a, setA] = usePendingText(def.sample ?? '', mode === 'text' || mode === 'two');
  const [b, setB] = useState(def.sampleB ?? '');
  const [files, setFilesRaw] = usePendingFiles(def.acceptFn);
  const [rawOpts, setOpts] = useState(() => initOpts(def.opts));
  const opts = useMemo(() => cleanOpts(def.opts, rawOpts), [def, rawOpts]); // options as typed vs. inside their limits
  const [seed, setSeed] = useState(0);
  const [runs, setRuns] = useState(def.live === false ? 0 : 1);
  const live = def.live !== false;
  const setFiles = (f) => { setFilesRaw(f); if (!live) setRuns(0); }; // a result belongs to the files it came from
  const move = (i, d) => setFiles((x) => { const y = [...x]; [y[i], y[i + d]] = [y[i + d], y[i]]; return y; });

  const input = mode === 'two' ? [a, b] : mode === 'file' ? files[0] : mode === 'files' ? files : mode === 'none' ? null : a;
  const ready = mode === 'file' ? !!files[0] : mode === 'files' ? files.length > 0 : true;

  const [res, busy] = useAsyncResult(async () => {
    if (!ready || runs === 0) return null;
    if (mode === 'text' && !a && !def.allowEmpty) return null;
    return def.fn(input, opts, { seed });
  }, live ? [a, b, files, opts, seed] : [runs], mode === 'files' || mode === 'file' ? 50 : 160);

  const side = (def.layout ?? (mode === 'text' ? 'side' : 'stack')) === 'side' && !(res && (res.rows || res.table || res.images || res.html != null || res.list));

  const textIn = (val, set, label, sample) => <TextInput val={val} set={set} label={label} sample={sample} minHeight={def.inHeight ?? 260} placeholder={def.placeholder ?? 'Paste, type or drop a file here…'} />;

  const fileIn = (
    <div className="stack">
      <DropZone accept={def.accept} multiple={mode === 'files'} onFiles={(f) => setFiles((prev) => (mode === 'files' ? [...prev, ...f] : f.slice(0, 1)))} hint={def.hint ?? 'Processed on this device'} folder={def.folder} />
      {files.length > 1 && <div className="row" style={{ justifyContent: 'space-between' }}><span className="muted">{files.length} files · {fmtBytes(files.reduce((a, f) => a + f.size, 0))}</span><button className="btn btn-sm btn-secondary" onClick={() => setFiles([])}>Clear all</button></div>}
      {files.slice(0, 40).map((f, i) => (
        <div className="file-row" key={f.name + i}>
          <span className="name">{f.relPath || f.webkitRelativePath || f.name}</span><span className="muted">{fmtBytes(f.size)}</span>
          {files.length > 1 && <>
            <button className="icon-btn" aria-label={`Move ${f.name} up`} disabled={!i} onClick={() => move(i, -1)}><ChevronUp size={14} /></button>
            <button className="icon-btn" aria-label={`Move ${f.name} down`} disabled={i === files.length - 1} onClick={() => move(i, 1)}><ChevronDown size={14} /></button>
          </>}
          <button className="icon-btn" aria-label={`Remove ${f.name}`} onClick={() => setFiles((x) => x.filter((_, j) => j !== i))}><X size={14} /></button>
        </div>
      ))}
      {files.length > 40 && <div className="muted">…and {files.length - 40} more</div>}
    </div>
  );

  const controls = (
    <>
      <Opts opts={def.opts} values={rawOpts} set={setOpts} />
      {(mode === 'none' || def.regen) && live && <div className="row"><button className="btn btn-primary" onClick={() => setSeed((s) => s + 1)}><RefreshCw size={14} />{def.button ?? 'Regenerate'}</button></div>}
      {!live && <div className="row"><button className="btn btn-lg btn-primary" disabled={!ready || busy} onClick={() => setRuns((r) => r + 1)}><Play size={15} />{busy ? 'Working…' : def.button ?? 'Run'}</button></div>}
    </>
  );

  const output = busy && !res ? <div className="muted" role="status">Working…</div> : <Output res={res} downloadName={def.downloadName} label={def.outLabel} />;

  if (mode === 'two') {
    return (
      <div className="stack">
        <div className="grid2">{textIn(a, setA, def.inLabel ?? 'A', def.sample)}{textIn(b, setB, def.inLabelB ?? 'B', def.sampleB)}</div>
        {controls}{output}
      </div>
    );
  }
  if (mode === 'text' && side) {
    return (
      <div className="stack">
        {def.optsFirst !== false && controls}
        <div className="grid2" style={{ alignItems: 'start' }}>
          {textIn(a, setA, def.inLabel ?? 'Input', def.sample)}
          <div>{res ? output : <div className="panel muted" style={{ minHeight: 120 }}>Output appears here as you type.</div>}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="stack">
      {mode === 'text' && textIn(a, setA, def.inLabel ?? 'Input', def.sample)}
      {(mode === 'file' || mode === 'files') && fileIn}
      {controls}
      {output}
    </div>
  );
}
