import { useState } from 'react';
import { RefreshCw, Play, X } from 'lucide-react';
import { DropZone } from '../../components/ui.jsx';
import { fmtBytes } from '../../lib/util.js';
import { Opts, Output, initOpts, usePendingText, usePendingFiles, useAsyncResult } from './common.jsx';

/**
 * Generic engine. def = {
 *   in: 'text' | 'two' | 'none' | 'file' | 'files',
 *   sample, sampleB, inLabel, inLabelB, accept,
 *   opts: [...], fn(input, opts, extra) => result | Promise<result>,
 *   live (default true), button, downloadName, layout: 'stack' | 'side'
 * }
 */
export default function Transform({ def }) {
  const mode = def.in ?? 'text';
  const [a, setA] = usePendingText(def.sample ?? '', mode === 'text' || mode === 'two');
  const [b, setB] = useState(def.sampleB ?? '');
  const [files, setFiles] = usePendingFiles(def.acceptFn);
  const [opts, setOpts] = useState(() => initOpts(def.opts));
  const [seed, setSeed] = useState(0);
  const [runs, setRuns] = useState(def.live === false ? 0 : 1);
  const live = def.live !== false;

  const input = mode === 'two' ? [a, b] : mode === 'file' ? files[0] : mode === 'files' ? files : mode === 'none' ? null : a;
  const ready = mode === 'file' ? !!files[0] : mode === 'files' ? files.length > 0 : true;

  const [res, busy] = useAsyncResult(async () => {
    if (!ready || runs === 0) return null;
    if (mode === 'text' && !a && !def.allowEmpty) return null;
    return def.fn(input, opts, { seed });
  }, live ? [a, b, files, opts, seed] : [runs], mode === 'files' || mode === 'file' ? 50 : 160);

  const side = (def.layout ?? (mode === 'text' ? 'side' : 'stack')) === 'side' && !(res && (res.rows || res.table || res.images || res.html != null || res.list));

  const textIn = (val, set, label) => (
    <div className="panel">
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <span className="label" style={{ margin: 0 }}>{label}</span>
        <div className="row">
          {def.sample && <button className="btn btn-sm btn-secondary" onClick={() => set(def.sample)}>Sample</button>}
          <button className="btn btn-sm btn-secondary" onClick={() => set('')}>Clear</button>
        </div>
      </div>
      <textarea className="field" style={{ minHeight: def.inHeight ?? 260 }} value={val} placeholder={def.placeholder ?? 'Paste or type here…'} onChange={(e) => set(e.target.value)} spellCheck={false} />
    </div>
  );

  const fileIn = (
    <div className="stack">
      <DropZone accept={def.accept} multiple={mode === 'files'} onFiles={(f) => setFiles((prev) => (mode === 'files' ? [...prev, ...f] : f.slice(0, 1)))} hint={def.hint ?? 'Processed on this device'} folder={def.folder} />
      {files.length > 1 && <div className="row" style={{ justifyContent: 'space-between' }}><span className="muted">{files.length} files · {fmtBytes(files.reduce((a, f) => a + f.size, 0))}</span><button className="btn btn-sm btn-secondary" onClick={() => setFiles([])}>Clear all</button></div>}
      {files.slice(0, 40).map((f, i) => (
        <div className="file-row" key={f.name + i}>
          <span className="name">{f.relPath || f.webkitRelativePath || f.name}</span><span className="muted">{fmtBytes(f.size)}</span>
          <button className="icon-btn" aria-label="Remove" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))}><X size={14} /></button>
        </div>
      ))}
      {files.length > 40 && <div className="muted">…and {files.length - 40} more</div>}
    </div>
  );

  const controls = (
    <>
      <Opts opts={def.opts} values={opts} set={setOpts} />
      {(mode === 'none' || def.regen) && live && <div className="row"><button className="btn btn-primary" onClick={() => setSeed((s) => s + 1)}><RefreshCw size={14} />{def.button ?? 'Regenerate'}</button></div>}
      {!live && <div className="row"><button className="btn btn-lg btn-primary" disabled={!ready || busy} onClick={() => setRuns((r) => r + 1)}><Play size={15} />{busy ? 'Working…' : def.button ?? 'Run'}</button></div>}
    </>
  );

  const output = busy && !res ? <div className="muted">Working…</div> : <Output res={res} downloadName={def.downloadName} label={def.outLabel} />;

  if (mode === 'two') {
    return (
      <div className="stack">
        <div className="grid2">{textIn(a, setA, def.inLabel ?? 'A')}{textIn(b, setB, def.inLabelB ?? 'B')}</div>
        {controls}{output}
      </div>
    );
  }
  if (mode === 'text' && side) {
    return (
      <div className="stack">
        {def.optsFirst !== false && controls}
        <div className="grid2" style={{ alignItems: 'start' }}>
          {textIn(a, setA, def.inLabel ?? 'Input')}
          <div>{res ? output : <div className="panel muted" style={{ minHeight: 120 }}>Output appears here as you type.</div>}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="stack">
      {mode === 'text' && textIn(a, setA, def.inLabel ?? 'Input')}
      {(mode === 'file' || mode === 'files') && fileIn}
      {controls}
      {output}
    </div>
  );
}
