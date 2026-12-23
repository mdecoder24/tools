import { useEffect, useMemo, useState } from 'react';
import { Play, X, ArrowUp, ArrowDown } from 'lucide-react';
import { DropZone } from '../../components/ui.jsx';
import { fmtBytes, friendlyError } from '../../lib/util.js';
import { Opts, Output, cleanOpts, initOpts, usePendingFiles } from './common.jsx';

const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/**
 * def = { files: 1 | 2 | 'many', accept, params, run(files, p) => result, live, button }
 * Result uses the shared Output renderer (downloads, rows, table, text, images…).
 */
export default function PdfOps({ def }) {
  const accept = def.acceptFn ?? isPdf;
  const [files, setFiles] = usePendingFiles(accept);
  const [raw, setP] = useState(() => initOpts(def.params));
  const p = useMemo(() => cleanOpts(def.params, raw), [def, raw]);
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const need = def.files === 'many' ? 1 : def.files ?? 1;
  const max = def.files === 'many' ? Infinity : def.files ?? 1;
  const ready = files.length >= need;

  const run = async () => {
    setBusy(true); setRes(null);
    try { setRes(await def.run(files, p)); } catch (e) { setRes({ error: friendly(e) }); }
    setBusy(false);
  };

  useEffect(() => {
    if (def.live && ready) { const t = setTimeout(run, 120); return () => clearTimeout(t); }
  }, [files, p]); // eslint-disable-line react-hooks/exhaustive-deps

  const move = (i, d) => setFiles((f) => { const a = [...f]; [a[i], a[i + d]] = [a[i + d], a[i]]; return a; });
  return (
    <div className="stack">
      {files.length < max && (
        <DropZone accept={def.accept ?? 'application/pdf,.pdf'} multiple={max > 1}
          onFiles={(f) => setFiles((prev) => [...prev, ...f.filter(accept)].slice(0, max))}
          hint={def.hint ?? (max === 2 ? (files.length ? 'Now add the second file' : 'Add two files') : max > 1 ? 'Add one or more files' : 'Processed on this device')} />
      )}
      {files.map((f, i) => (
        <div className="file-row" key={f.name + i}>
          {max > 1 && <span className="mono muted" style={{ width: 20 }}>{def.labels?.[i] ?? i + 1}</span>}
          <span className="name">{f.name}</span><span className="muted">{fmtBytes(f.size)}</span>
          {max > 1 && <><button className="icon-btn" aria-label="Move up" disabled={!i} onClick={() => move(i, -1)}><ArrowUp size={14} /></button>
            <button className="icon-btn" aria-label="Move down" disabled={i === files.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} /></button></>}
          <button className="icon-btn" aria-label={`Remove ${f.name}`} onClick={() => { setFiles((x) => x.filter((_, j) => j !== i)); setRes(null); }}><X size={14} /></button>
        </div>
      ))}
      <Opts opts={def.params} values={raw} set={setP} />
      {!def.live && <button className="btn btn-lg btn-primary" disabled={!ready || busy} onClick={run}><Play size={16} />{busy ? 'Working…' : def.button ?? 'Run'}</button>}
      {busy && def.live && <div className="muted">Working…</div>}
      <Output res={res} />
    </div>
  );
}

function friendly(e) {
  const m = e?.message || String(e);
  // Our own validation messages are already user-facing; only translate library errors.
  if (/Unlock PDF first|Incorrect password|^Enter a password|^The passwords do not match/.test(m)) return m;
  if (/encrypt/i.test(m)) return 'This PDF is encrypted. Use Unlock PDF first (you need its password).';
  if (/password/i.test(m)) return 'Incorrect password, or the PDF needs one.';
  if (/Invalid PDF|No PDF header|parse/i.test(m)) return 'This file could not be read as a PDF.';
  const ch = m.match(/WinAnsi cannot encode "(.*?)"/); if (ch) return `This tool can only stamp Latin letters, digits and common symbols, so “${ch[1]}” can’t be used here.`;
  return friendlyError(e);
}
