import { useEffect, useMemo, useState } from 'react';
import { Copy, Download, RotateCcw } from 'lucide-react';
import { CopyBtn, toast } from '../../components/ui.jsx';
import { downloadBlob, friendlyError, toCSV } from '../../lib/util.js';
import { takePending } from '../../lib/handoff.js';

export const initOpts = (opts = []) => Object.fromEntries(opts.map((o) => [o.k, o.def ?? (o.type === 'check' ? false : o.type === 'select' ? (Array.isArray(o.options[0]) ? o.options[0][0] : o.options[0]) : '')]));

export function Field({ o, value, onChange }) {
  const id = `f-${o.k}`;
  if (o.type === 'check') return <label className="check"><input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />{o.label}</label>;
  const lid = `${id}-label`;
  let control; let grouped = false;
  if (o.type === 'select') {
    const opts = o.options.map((x) => (Array.isArray(x) ? x : [x, x]));
    grouped = opts.length <= (o.tabs ?? 4) && !o.dropdown;
    control = grouped
      ? <div className="tabs" role="group" aria-labelledby={lid}>{opts.map(([v, l]) => <button key={v} type="button" aria-pressed={String(value) === String(v)} className={String(value) === String(v) ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}</div>
      : <select id={id} className="field" value={value} onChange={(e) => onChange(e.target.value)}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
  } else if (o.type === 'range') {
    control = <input id={id} type="range" min={o.min} max={o.max} step={o.step ?? 1} value={value} onChange={(e) => onChange(+e.target.value)} />;
  } else if (o.type === 'textarea' || o.type === 'list') {
    control = <textarea id={id} className="field" style={{ minHeight: o.rows ? o.rows * 22 : 110 }} value={value} placeholder={o.placeholder} onChange={(e) => onChange(e.target.value)} spellCheck={false} />;
  } else if (o.type === 'color') {
    control = <div className="row" style={{ flexWrap: 'nowrap' }}><input id={id} type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'} onChange={(e) => onChange(e.target.value)} /><input className="field mono" aria-label={`${o.label} (hex)`} value={value} onChange={(e) => onChange(e.target.value)} /></div>;
  } else {
    control = <input id={id} className={`field ${o.mono ? 'mono' : ''}`} type={o.type === 'number' ? 'number' : o.type || 'text'} step={o.step ?? 'any'} min={o.min} max={o.max}
      value={value} placeholder={o.placeholder} onChange={(e) => onChange(o.type === 'number' ? (e.target.value === '' ? '' : +e.target.value) : e.target.value)} />;
  }
  return (
    <div style={o.wide ? { gridColumn: '1 / -1' } : undefined}>
      <label className="label" id={lid} htmlFor={grouped ? undefined : id}>{o.label}{o.type === 'range' ? ` · ${value}${o.suffix ?? ''}` : o.suffix ? ` (${o.suffix})` : ''}</label>
      {control}
    </div>
  );
}

/** The values a tool receives: numbers are kept inside the limits its option declares, however they were typed. */
export function cleanOpts(opts, values) {
  let out = values;
  for (const o of opts ?? []) {
    if (o.type !== 'number' || values[o.k] === '' || values[o.k] == null || !Number.isFinite(+values[o.k])) continue;
    const v = Math.min(o.max ?? Infinity, Math.max(o.min ?? -Infinity, +values[o.k]));
    if (v !== +values[o.k]) { if (out === values) out = { ...values }; out[o.k] = v; }
  }
  return out;
}
export function Opts({ opts, values, set, cols = 2 }) {
  if (!opts?.length) return null;
  const visible = opts.filter((o) => !o.show || o.show(values));
  const checks = visible.filter((o) => o.type === 'check');
  const rest = visible.filter((o) => o.type !== 'check');
  const start = initOpts(opts); const changed = opts.some((o) => values[o.k] !== start[o.k]);
  return (
    <div className="panel">
      {rest.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${cols === 1 ? 400 : 220}px, 1fr))`, gap: 14 }}>
        {rest.map((o) => <Field key={o.k} o={o} value={values[o.k]} onChange={(v) => set((p) => ({ ...p, [o.k]: v }))} />)}
      </div>}
      {checks.length > 0 && <div className="row" style={{ marginTop: rest.length ? 14 : 0, gap: 18 }}>
        {checks.map((o) => <Field key={o.k} o={o} value={values[o.k]} onChange={(v) => set((p) => ({ ...p, [o.k]: v }))} />)}
      </div>}
      {changed && opts.length > 1 && <div className="row" style={{ marginTop: 12 }}><button type="button" className="btn btn-sm btn-secondary" onClick={() => set(start)}><RotateCcw size={13} />Reset options</button></div>}
    </div>
  );
}

/** Renders any engine result: text, html, rows, table, list, images, iframe, error, note. */
export function Output({ res, label = 'Output', downloadName, minHeight = 260 }) {
  if (!res) return null;
  if (res.error) return <div className="err" role="alert">{res.error}</div>;
  const parts = [];
  if (res.note) parts.push(<div key="note" className={res.noteKind === 'ok' ? 'ok' : 'panel muted'} style={{ fontSize: 13 }}>{res.note}</div>);
  if (res.stats) parts.push(
    <div key="stats" className="stat-grid">{res.stats.map(([k, v]) => <div className="stat" key={k}><b>{v}</b><span>{k}</span></div>)}</div>);
  if (res.big) parts.push(
    <div key="big" className="hero-out"><span style={{ fontSize: 12, fontWeight: 700 }}>{res.big[0]}</span>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}><span className="val">{res.big[1]}</span><CopyBtn text={String(res.big[1])} label="" small /></div></div>);
  if (res.text != null) parts.push(
    <div key="text" className="panel">
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <span className="label" style={{ margin: 0 }}>{res.label ?? label}{res.text.length > 0 && <span className="muted"> · {res.text.length.toLocaleString()} chars</span>}</span>
        <div className="row">
          {(downloadName || res.downloadName) && <button className="btn btn-sm btn-secondary" disabled={!res.text} onClick={() => downloadBlob(new Blob([res.text], { type: res.mime || 'text/plain' }), res.downloadName || downloadName)}><Download size={13} />Download</button>}
          <CopyBtn text={res.text} small />
        </div>
      </div>
      <textarea className="field" readOnly aria-label={res.label ?? label} value={res.text} style={{ minHeight }} spellCheck={false} />
    </div>);
  if (res.rows) parts.push(
    <div key="rows" className="panel">
      {res.rowsTitle && <span className="label">{res.rowsTitle}</span>}
      <ul className="out-list">{res.rows.filter(Boolean).map(([k, v], i) => (
        <li key={i}><b className="k">{k}</b><span>{v == null ? '—' : String(v)}</span>{v != null && String(v) !== '' && <CopyBtn text={String(v)} label="" small />}</li>
      ))}</ul>
    </div>);
  if (res.table) parts.push(<DataTable key="table" {...res.table} />);
  if (res.list) parts.push(
    <div key="list" className="panel">
      <div className="row" style={{ justifyContent: 'space-between' }}><span className="label">{res.listTitle ?? `${res.list.length} items`}</span><CopyBtn text={res.list.join('\n')} label="Copy all" small /></div>
      <ul className="out-list">{res.list.slice(0, 2000).map((x, i) => <li key={i}><span>{x}</span><CopyBtn text={x} label="" small /></li>)}</ul>
    </div>);
  if (res.html != null) parts.push(<div key="html" className="panel prose" dangerouslySetInnerHTML={{ __html: res.html }} />);
  if (res.iframe != null) parts.push(<iframe key="iframe" title="Preview" sandbox={res.sandbox ?? 'allow-scripts'} srcDoc={res.iframe} style={{ width: '100%', height: res.height ?? 420, border: '1px solid var(--edge)', borderRadius: 12, background: '#fff' }} />);
  if (res.images) parts.push(<ImageResults key="imgs" images={res.images} zipName={res.zipName} />);
  if (res.custom) parts.push(<div key="custom">{res.custom}</div>);
  if (res.downloads) parts.push(
    <div key="dl" className="row">{res.downloads.map(([blob, name, lab], i) => <button key={i} className="btn btn-lg btn-primary" onClick={() => downloadBlob(blob, name)}><Download size={16} />{lab ?? `Download ${name}`}</button>)}</div>);
  return <div className="stack">{parts}</div>;
}

export function DataTable({ head, rows, max = 500, title }) {
  const plain = (c) => (c == null ? '' : typeof c === 'object' && c?.$$typeof ? '' : String(c));
  const all = () => [...(head ? [head] : []), ...rows].map((r) => r.map(plain));
  return (
    <div className="panel" style={{ padding: 0, overflow: 'hidden' }}>
      <div className="row" style={{ justifyContent: 'space-between', padding: '10px 14px' }}>
        <span className="label" style={{ margin: 0 }}>{title ?? `${rows.length.toLocaleString()} row${rows.length === 1 ? '' : 's'}`}</span>
        {rows.length > 0 && <div className="row">
          <CopyBtn text={toCSV(all(), '\t')} label="Copy table" small />
          <button className="btn btn-sm btn-secondary" onClick={() => downloadBlob(new Blob(['\uFEFF' + toCSV(all())], { type: 'text/csv' }), 'table.csv')}><Download size={13} />CSV</button>
        </div>}
      </div>
      <div style={{ overflow: 'auto', maxHeight: 520 }}>
        <table className="dtable">
          {head && <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>}
          <tbody>{rows.slice(0, max).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c == null ? '' : typeof c === 'object' && !Array.isArray(c) && c?.$$typeof ? c : String(c)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {rows.length > max && <div className="muted" style={{ padding: 10, fontSize: 12 }}>Showing {max} of {rows.length.toLocaleString()} rows.</div>}
    </div>
  );
}

const canCopyImage = typeof ClipboardItem !== 'undefined' && !!globalThis.navigator?.clipboard?.write;
export function ImageResults({ images, zipName = 'images.zip' }) {
  const urls = useMemo(() => images.map((i) => i.url || URL.createObjectURL(i.blob)), [images]);
  useEffect(() => () => urls.forEach((u, i) => !images[i].url && URL.revokeObjectURL(u)), [urls]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="stack">
      {images.length > 1 && (
        <button className="btn btn-lg btn-primary" onClick={async () => { const { zipBlobs } = await import('../../lib/util.js'); downloadBlob(await zipBlobs(images), zipName); }}>
          <Download size={16} />Download all ({images.length}) as ZIP
        </button>
      )}
      <div className="img-grid">
        {images.map((im, i) => (
          <figure key={i} className="panel" style={{ padding: 8, margin: 0 }}>
            <img src={urls[i]} alt={im.name} className="preview-img" style={{ maxHeight: images.length > 1 ? 220 : 480 }} />
            <figcaption className="row" style={{ justifyContent: 'space-between', marginTop: 6, flexWrap: 'nowrap' }}>
              <span className="muted" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{im.name}{im.blob && ` · ${(im.blob.size / 1024).toFixed(0)} KB`}{im.caption ? ` · ${im.caption}` : ''}</span>
              <span className="row" style={{ flexWrap: 'nowrap' }}>
                {im.blob?.type === 'image/png' && canCopyImage && <button className="btn btn-sm btn-secondary" aria-label={`Copy ${im.name}`} title="Copy image" onClick={async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': im.blob })]); toast('Image copied'); } catch { toast('Copy failed: your browser blocked clipboard access'); } }}><Copy size={13} /></button>}
                <button className="btn btn-sm btn-secondary" aria-label={`Download ${im.name}`} title="Download" onClick={() => downloadBlob(im.blob, im.name)}><Download size={13} />{images.length === 1 && 'Download'}</button>
              </span>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

/** Text from the universal drop / paste, or a dropped text file. Pass enabled=false in file tools. */
export function usePendingText(def = '', enabled = true) {
  const [v, setV] = useState(def);
  useEffect(() => {
    if (!enabled) return;
    const p = takePending('text');
    if (p) { setV(p.text); return; }
    const f = takePending('files');
    if (f?.files[0]) f.files[0].text().then(setV);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return [v, setV];
}

export function usePendingFiles(accept) {
  const [files, setFiles] = useState([]);
  useEffect(() => {
    const p = takePending('files');
    if (p) setFiles(accept ? p.files.filter(accept) : p.files);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return [files, setFiles];
}

/** Debounced async evaluation of fn(deps). */
export function useAsyncResult(fn, deps, delay = 150) {
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let off = false;
    const t = setTimeout(async () => {
      setBusy(true);
      try { const r = await fn(); if (!off) setRes(r); }
      catch (e) { if (!off) setRes({ error: friendlyError(e) }); }
      if (!off) setBusy(false);
    }, delay);
    return () => { off = true; clearTimeout(t); };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return [res, busy];
}
