// JSON Studio and CSV Studio: workspaces for exploring, cleaning and converting data locally.
import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, ChevronDown, Download, Upload, Plus, Trash2, Undo2, ArrowUp, ArrowDown, X } from 'lucide-react';
import { DropZone, CopyBtn } from '../components/ui.jsx';
import { downloadBlob, parseCSV, toCSV, detectDelimiter, isNum, isPlainNum, fmtBytes, escHtml } from '../lib/util.js';
import { jsonPath } from '../lib/code.js';
import { svgChart } from '../lib/chart.js';
import { takePending } from '../lib/handoff.js';

const Tabs = ({ tabs, value, set }) => <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={value === k ? 'on' : ''} onClick={() => set(k)}>{l}</button>)}</div>;
// Pasted text (or a dropped file) handed over from the home page.
const pendText = () => takePending('text')?.text ?? null;
function usePendingFile(onText) {
  useEffect(() => { const f = takePending('files')?.files[0]; if (f) f.text().then((t) => onText(t, f.name)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

/* ==================== JSON Studio ==================== */
const SAMPLE_JSON = `{
  "store": "Krudex Books",
  "open": true,
  "rating": 4.7,
  "address": { "city": "Lisbon", "zip": "1100-148" },
  "books": [
    { "id": 1, "title": "Dune", "author": "Frank Herbert", "price": 9.99, "tags": ["sci-fi", "classic"] },
    { "id": 2, "title": "Neuromancer", "author": "William Gibson", "price": 7.5, "tags": ["cyberpunk"] },
    { "id": 3, "title": "The Hobbit", "author": "J.R.R. Tolkien", "price": 12, "tags": ["fantasy", "classic"], "sale": null }
  ]
}`;
function parseLoose(text) {
  try { return { v: JSON.parse(text) }; } catch (e) {
    const m = String(e.message).match(/position (\d+)/); let line, col;
    if (m) { const pos = +m[1]; const before = text.slice(0, pos); line = before.split('\n').length; col = pos - before.lastIndexOf('\n'); }
    else { const lm = String(e.message).match(/line (\d+) column (\d+)/); if (lm) { line = +lm[1]; col = +lm[2]; } }
    // try JSON5-ish repairs to offer a fix
    let fixed = null;
    try { const keep = []; const hold = (s) => `\u0000${keep.push(s) - 1}\u0000`; // strings are set aside first, so a // inside a link is never taken for a comment
      const t = text.replace(/"(?:[^"\\\n]|\\.)*"|'((?:[^'\\\n]|\\.)*)'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, s) => (m[0] === '"' ? hold(m) : m[0] === "'" ? hold(JSON.stringify(s.replace(/\\'/g, "'"))) : ''))
        .replace(/,(\s*[}\]])/g, '$1').replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":').replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i]); JSON.parse(t); fixed = t; } catch { /* no auto-fix */ }
    return { error: e.message.replace(/^JSON\.parse: /, ''), line, col, fixed };
  }
}
const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
function statsOf(v) { let nodes = 0, depth = 0, keys = new Set(); const walk = (x, d) => { nodes++; depth = Math.max(depth, d); if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) { if (!Array.isArray(x)) keys.add(k); walk(y, d + 1); } }; walk(v, 0); return { nodes, depth, keys: keys.size }; }
const sortDeep = (v) => (Array.isArray(v) ? v.map(sortDeep) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortDeep(v[k])])) : v);
function flatten(v, pre = '', out = {}) { if (v && typeof v === 'object' && !(Array.isArray(v) && v.every((x) => x === null || typeof x !== 'object'))) { for (const [k, x] of Object.entries(v)) flatten(x, pre ? `${pre}.${k}` : k, out); } else out[pre || 'value'] = Array.isArray(v) ? v.join('; ') : v; return out; }
function toRows(v) { const arr = Array.isArray(v) ? v : Object.values(v).find(Array.isArray) ?? [v]; const flat = arr.map((x) => flatten(x)); const head = [...new Set(flat.flatMap(Object.keys))]; return [head, ...flat.map((r) => head.map((h) => (r[h] == null ? '' : String(r[h]))))]; }
const COLORS = { string: '#2e9e6a', number: '#3554f5', boolean: '#c48a12', null: '#999' };

function Node({ k, v, path, depth, open, toggle, q, onPick }) {
  const t = typeOf(v); const isObj = t === 'object' || t === 'array'; const isOpen = open.has(path) || (depth < 1 && !open.has('!' + path));
  const entries = isObj ? Object.entries(v) : [];
  const hit = q && ((k != null && String(k).toLowerCase().includes(q)) || (!isObj && String(v).toLowerCase().includes(q)));
  return (
    <div style={{ marginLeft: depth ? 14 : 0 }}>
      <div className="row" style={{ gap: 4, flexWrap: 'nowrap', cursor: isObj ? 'pointer' : 'default', background: hit ? 'rgba(255,212,0,.25)' : undefined, borderRadius: 4, padding: '1px 2px' }} onClick={() => (isObj ? toggle(path, isOpen) : onPick(path, v))} title={path}>
        {isObj ? (isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />) : <span style={{ width: 13 }} />}
        {k != null && <span style={{ color: '#a35cd6' }}>{Array.isArray(k) ? k : typeof k === 'number' ? k : JSON.stringify(k)}</span>}{k != null && <span className="muted">:</span>}
        {isObj ? <span className="muted">{t === 'array' ? `[${entries.length}]` : `{${entries.length}}`}</span> : <span style={{ color: COLORS[t], wordBreak: 'break-all' }}>{t === 'string' ? JSON.stringify(v) : String(v)}</span>}
      </div>
      {isObj && isOpen && entries.slice(0, 500).map(([ck, cv]) => <Node key={ck} k={t === 'array' ? +ck : ck} v={cv} path={t === 'array' ? `${path}[${ck}]` : /^[A-Za-z_$][\w$]*$/.test(ck) ? `${path}.${ck}` : `${path}[${JSON.stringify(ck)}]`} depth={depth + 1} open={open} toggle={toggle} q={q} onPick={onPick} />)}
      {isObj && isOpen && entries.length > 500 && <div className="muted" style={{ marginLeft: 28 }}>…{entries.length - 500} more</div>}
    </div>
  );
}

export function JsonStudio() {
  const [text, setText] = useState(() => pendText() ?? SAMPLE_JSON);
  usePendingFile((t) => setText(t));
  const [tab, setTab] = useState('tree'); const [indent, setIndent] = useState('2'); const [open, setOpen] = useState(new Set()); const [q, setQ] = useState(''); const [path, setPath] = useState('$.books[?(@.price < 10)].title'); const [picked, setPicked] = useState(null); const [conv, setConv] = useState('csv');
  const parsed = useMemo(() => (text.trim() ? parseLoose(text) : { error: 'Empty input' }), [text]);
  const v = parsed.v; const ok = !parsed.error;
  const st = useMemo(() => (ok ? statsOf(v) : null), [ok, v]);
  const ind = indent === 'tab' ? '\t' : +indent;
  const toggle = (p, isOpen) => setOpen((s) => { const n = new Set(s); if (isOpen) { n.delete(p); n.add('!' + p); } else { n.add(p); n.delete('!' + p); } return n; });
  const expandAll = () => { const n = new Set(); const walk = (x, p) => { if (x && typeof x === 'object') { n.add(p); for (const [k, y] of Object.entries(x)) walk(y, Array.isArray(x) ? `${p}[${k}]` : /^[A-Za-z_$][\w$]*$/.test(k) ? `${p}.${k}` : `${p}[${JSON.stringify(k)}]`); } }; walk(v, '$'); setOpen(n); };
  const query = useMemo(() => { if (!ok || tab !== 'query') return null; try { return { r: jsonPath(v, path.trim() || '$') }; } catch (e) { return { e: e.message }; } }, [ok, v, path, tab]);
  const converted = useMemo(() => {
    if (!ok || tab !== 'convert') return '';
    try {
      if (conv === 'csv' || conv === 'tsv') { const rows = toRows(v); return toCSV(rows, conv === 'csv' ? ',' : '\t'); }
      if (conv === 'md') { const [h, ...r] = toRows(v); const e = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' '); return [`| ${h.map(e).join(' | ')} |`, `| ${h.map(() => '---').join(' | ')} |`, ...r.map((x) => `| ${x.map(e).join(' | ')} |`)].join('\n'); }
      if (conv === 'xml') { const tag = (k) => String(k).replace(/[^\w.-]/g, '_').replace(/^(\d)/, '_$1'); const x = (val, k, d) => { const pad = '  '.repeat(d); if (Array.isArray(val)) return val.map((y) => x(y, k, d)).join('\n'); if (val && typeof val === 'object') return `${pad}<${tag(k)}>\n${Object.entries(val).map(([kk, y]) => x(y, kk, d + 1)).join('\n')}\n${pad}</${tag(k)}>`; return `${pad}<${tag(k)}>${val == null ? '' : escHtml(String(val))}</${tag(k)}>`; }; return `<?xml version="1.0" encoding="UTF-8"?>\n${x(v, 'root', 0)}`; }
      if (conv === 'ts') { const name = (k) => k.replace(/(^|[^a-zA-Z0-9])([a-z])/g, (_, a, b) => b.toUpperCase()).replace(/[^a-zA-Z0-9]/g, '') || 'Item'; const out = []; const ty = (val, n) => { if (val === null) return 'null'; if (Array.isArray(val)) { const ts = [...new Set(val.map((y) => ty(y, n.replace(/s$/, ''))))]; return ts.length ? (ts.length > 1 ? `(${ts.join(' | ')})[]` : `${ts[0]}[]`) : 'unknown[]'; } if (typeof val === 'object') { const N = name(n); if (!out.some((o) => o.startsWith(`interface ${N} `))) out.push(`interface ${N} {\n${Object.entries(val).map(([k, y]) => `  ${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${ty(y, k)};`).join('\n')}\n}`); return N; } return typeof val; }; ty(v, 'Root'); return out.reverse().join('\n\n'); }
      return '';
    } catch (e) { return `Could not convert: ${e.message}`; }
  }, [ok, v, conv, tab]);
  const [yamlText, setYamlText] = useState('');
  useEffect(() => { let alive = true; if (!ok || tab !== 'convert' || conv !== 'yaml') return undefined; import('js-yaml').then((Y) => alive && setYamlText(Y.dump(v, { lineWidth: 120, noRefs: true }))); return () => { alive = false; }; }, [ok, v, tab, conv]);
  const out = conv === 'yaml' ? yamlText : converted;
  const loadFile = async (f) => { const t = await f.text(); if (/\.ya?ml$/i.test(f.name)) { const Y = await import('js-yaml'); setText(JSON.stringify(Y.load(t), null, 2)); } else if (/\.csv$/i.test(f.name)) { const rows = parseCSV(t); const [h, ...r] = rows; setText(JSON.stringify(r.map((x) => Object.fromEntries(h.map((k, i) => [k, isNum(x[i]) ? +x[i] : x[i] ?? '']))), null, 2)); } else setText(t); };
  return (
    <div className="stack">
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn btn-secondary" disabled={!ok} onClick={() => setText(JSON.stringify(v, null, ind))}>Format</button>
        <button className="btn btn-secondary" disabled={!ok} onClick={() => setText(JSON.stringify(v))}>Minify</button>
        <button className="btn btn-secondary" disabled={!ok} onClick={() => setText(JSON.stringify(sortDeep(v), null, ind))}>Sort keys</button>
        <select className="field" style={{ width: 110 }} value={indent} onChange={(e) => setIndent(e.target.value)} aria-label="Indent"><option value="2">2 spaces</option><option value="4">4 spaces</option><option value="tab">Tabs</option></select>
        <label className="btn btn-secondary" style={{ cursor: 'pointer' }}><Upload size={14} />Open file<input type="file" hidden accept=".json,.geojson,.yaml,.yml,.csv,.txt,application/json" onChange={(e) => { if (e.target.files[0]) loadFile(e.target.files[0]); e.target.value = ''; }} /></label>
        <button className="btn btn-secondary" disabled={!ok} onClick={() => downloadBlob(new Blob([text], { type: 'application/json' }), 'data.json')}><Download size={14} />Save</button>
        <button className="btn btn-secondary" onClick={() => setText(SAMPLE_JSON)}>Sample</button>
        <button className="btn btn-secondary" onClick={() => setText('')}>Clear</button>
      </div>
      {ok ? <div className="stat-grid"><div className="stat"><b>Valid</b><span>JSON</span></div><div className="stat"><b>{typeOf(v)}</b><span>Root</span></div><div className="stat"><b>{st.nodes.toLocaleString()}</b><span>Values</span></div><div className="stat"><b>{st.depth}</b><span>Max depth</span></div><div className="stat"><b>{st.keys}</b><span>Distinct keys</span></div><div className="stat"><b>{fmtBytes(new Blob([text]).size)}</b><span>Size</span></div></div>
        : text.trim() && <div className="err">{parsed.error}{parsed.line ? ` (line ${parsed.line}, column ${parsed.col})` : ''}{parsed.fixed && <> · <button className="btn btn-sm btn-secondary" onClick={() => setText(JSON.stringify(JSON.parse(parsed.fixed), null, ind))}>Auto-fix (comments, trailing commas, quotes)</button></>}</div>}
      <div className="grid2" style={{ alignItems: 'start' }}>
        <textarea className="field" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} style={{ minHeight: 520, fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 12.5 }} aria-label="JSON input" placeholder="Paste JSON, or open a .json / .yaml / .csv file" />
        <div className="panel stack" style={{ minHeight: 520 }}>
          <Tabs value={tab} set={setTab} tabs={[['tree', 'Tree'], ['query', 'Query'], ['convert', 'Convert']]} />
          {!ok ? <p className="muted">Fix the JSON on the left to explore it.</p>
            : tab === 'tree' ? <>
              <div className="row"><input className="field" style={{ flex: 1 }} aria-label="Highlight keys or values" placeholder="Highlight keys or values…" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn btn-sm btn-secondary" onClick={expandAll}>Expand all</button><button className="btn btn-sm btn-secondary" onClick={() => setOpen(new Set(['!$']))}>Collapse</button></div>
              {picked && <div className="row" style={{ fontSize: 12 }}><code style={{ wordBreak: 'break-all' }}>{picked.p}</code><CopyBtn small text={picked.p} label="Copy path" /><CopyBtn small text={typeof picked.v === 'string' ? picked.v : JSON.stringify(picked.v)} label="Copy value" /></div>}
              <div style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 12.5, maxHeight: 440, overflow: 'auto' }}><Node v={v} path="$" depth={0} open={open} toggle={toggle} q={q.toLowerCase()} onPick={(p, val) => setPicked({ p, v: val })} /></div>
              <div className="muted" style={{ fontSize: 12 }}>Click a value to get its path.</div>
            </> : tab === 'query' ? <>
              <input className="field" style={{ fontFamily: 'monospace' }} value={path} onChange={(e) => setPath(e.target.value)} placeholder="$.books[*].title" aria-label="JSONPath" />
              <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>{['$..title', '$.books[0]', '$.books[-1:]', '$.books[?(@.price > 8)]', '$..tags[*]', '$.*'].map((x) => <button key={x} className="btn btn-sm btn-secondary" style={{ fontFamily: 'monospace' }} onClick={() => setPath(x)}>{x}</button>)}</div>
              {query?.e ? <div className="err">{query.e}</div> : query && <><div className="muted">{query.r.length} match{query.r.length === 1 ? '' : 'es'}</div><pre style={{ maxHeight: 340, overflow: 'auto', fontSize: 12.5, margin: 0 }}>{JSON.stringify(query.r.map((x) => x.v), null, 2)}</pre><div className="row"><CopyBtn text={JSON.stringify(query.r.map((x) => x.v), null, 2)} /></div></>}
            </> : <>
              <div className="row"><select className="field" value={conv} onChange={(e) => setConv(e.target.value)} aria-label="Convert to">{[['csv', 'CSV'], ['tsv', 'TSV'], ['yaml', 'YAML'], ['xml', 'XML'], ['md', 'Markdown table'], ['ts', 'TypeScript interfaces']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                <CopyBtn text={out} /><button className="btn btn-secondary" onClick={() => downloadBlob(new Blob([out], { type: 'text/plain' }), `data.${{ csv: 'csv', tsv: 'tsv', yaml: 'yaml', xml: 'xml', md: 'md', ts: 'ts' }[conv]}`)}><Download size={14} />Download</button></div>
              <pre style={{ maxHeight: 420, overflow: 'auto', fontSize: 12.5, margin: 0, whiteSpace: 'pre' }}>{out}</pre>
              {(conv === 'csv' || conv === 'tsv' || conv === 'md') && <div className="muted" style={{ fontSize: 12 }}>Nested objects are flattened into dotted columns (address.city); arrays of plain values are joined with “; ”.</div>}
            </>}
        </div>
      </div>
    </div>
  );
}

/* ==================== CSV Studio ==================== */
const SAMPLE_CSV = `date,region,product,units,price,customer
2026-01-04,North,Desk Lamp,12,24.99,Acme Inc
2026-01-04,South,Notebook,40,3.50,Globex
2026-01-05,North,Headphones,5,89.00,Initech
2026-01-06,East,Desk Lamp,8,24.99,Acme Inc
2026-01-06,West,Backpack,,49.95,Hooli
2026-01-07,South,Headphones,9,89.00,Globex
2026-01-08,East,Notebook,55,3.50,Initech
2026-01-08,East,Notebook,55,3.50,Initech
2026-01-09,West,Desk Lamp,14,24.99, Umbrella Corp
2026-01-10,North,Backpack,7,49.95,Acme Inc`;
const colType = (vals) => { const ne = vals.filter((x) => x !== ''); if (!ne.length) return 'empty'; if (ne.every((x) => isPlainNum(String(x).trim()))) return ne.every((x) => /^-?\d+$/.test(x.trim())) ? 'integer' : 'number'; if (ne.every((x) => /^\d{4}-\d{2}-\d{2}/.test(x) || (!Number.isNaN(Date.parse(x)) && /\d{4}/.test(x) && /[-/]/.test(x)))) return 'date'; if (ne.every((x) => /^(true|false|yes|no|0|1)$/i.test(x))) return 'boolean'; return 'text'; };
function profile(head, rows) {
  return head.map((h, c) => {
    const vals = rows.map((r) => r[c] ?? ''); const ne = vals.filter((x) => x !== ''); const t = colType(vals); const uniq = new Set(ne);
    const base = { name: h, type: t, filled: ne.length, empty: vals.length - ne.length, unique: uniq.size };
    if (t === 'integer' || t === 'number') { const n = ne.map(Number).sort((a, b) => a - b); const sum = n.reduce((a, b) => a + b, 0); return { ...base, min: n[0], max: n.at(-1), mean: sum / n.length, median: n.length % 2 ? n[n.length >> 1] : (n[n.length / 2 - 1] + n[n.length / 2]) / 2, sum }; }
    const freq = Object.create(null); ne.forEach((x) => { freq[x] = (freq[x] ?? 0) + 1; }); const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return { ...base, top, minLen: ne.reduce((a, x) => Math.min(a, x.length), ne[0]?.length ?? 0), maxLen: ne.reduce((a, x) => Math.max(a, x.length), 0) };
  });
}
const PAGE = 100;
export function CsvStudio() {
  const [data, setData] = useState(() => { const t = pendText(); const rows = parseCSV(t ?? SAMPLE_CSV); return { head: rows[0] ?? [], rows: rows.slice(1), name: t ? 'pasted.csv' : 'sample.csv', delim: rows.delim }; });
  const [hist, setHist] = useState([]); const [tab, setTab] = useState('table'); const [q, setQ] = useState(''); const [sort, setSort] = useState(null); const [page, setPage] = useState(0); const [paste, setPaste] = useState('');
  const [chart, setChart] = useState({ type: 'bar', x: 0, y: -1, agg: 'sum' }); const [exp, setExp] = useState('csv'); const [sel, setSel] = useState(null);
  const { head, rows } = data; const W = head.length;
  const commit = (nd, label) => { setHist((h) => [...h.slice(-30), { d: data, label }]); setData({ ...data, ...nd }); };
  const undo = () => setHist((h) => { if (!h.length) return h; setData(h.at(-1).d); return h.slice(0, -1); });
  const load = (text, name) => { const rows2 = parseCSV(text, detectDelimiter(text)); if (!rows2.length) return; setHist([]); setData({ head: rows2[0].map((x, i) => x || `column_${i + 1}`), rows: rows2.slice(1).map((r) => (r.length < rows2[0].length ? [...r, ...Array(rows2[0].length - r.length).fill('')] : r)), name, delim: rows2.delim }); setPage(0); setSort(null); setQ(''); };
  usePendingFile(load);
  const view = useMemo(() => {
    let idx = rows.map((_, i) => i); const ql = q.trim().toLowerCase();
    if (ql) { const m = ql.match(/^(\w[\w ]*?)\s*(=|!=|>|<|>=|<=|~)\s*(.+)$/); const ci = m ? head.findIndex((h) => h.toLowerCase() === m[1].trim()) : -1;
      if (m && ci >= 0) { const [, , op, raw] = m; const val = raw.trim(); idx = idx.filter((i) => { const x = rows[i][ci] ?? ''; const a = isNum(x) && isNum(val) ? +x : x.toLowerCase(), b = isNum(x) && isNum(val) ? +val : val.toLowerCase(); return op === '=' ? a === b : op === '!=' ? a !== b : op === '>' ? a > b : op === '<' ? a < b : op === '>=' ? a >= b : op === '<=' ? a <= b : String(x).toLowerCase().includes(String(b)); }); }
      else idx = idx.filter((i) => rows[i].some((x) => String(x).toLowerCase().includes(ql))); }
    if (sort) { const { c, dir } = sort; idx.sort((a, b) => { const x = rows[a][c] ?? '', y = rows[b][c] ?? ''; if (x === '' || y === '') return x === y ? 0 : x === '' ? 1 : -1; const r = isNum(x) && isNum(y) ? x - y : x.localeCompare(y, undefined, { numeric: true }); return r * dir; }); }
    return idx;
  }, [rows, q, sort, head]);
  const prof = useMemo(() => (tab === 'profile' || tab === 'chart' ? profile(head, rows) : null), [tab, head, rows]);
  const pages = Math.max(1, Math.ceil(view.length / PAGE)); const pg = Math.min(page, pages - 1);
  const setCell = (ri, c, v) => { const r2 = rows.slice(); r2[ri] = r2[ri].slice(); r2[ri][c] = v; commit({ rows: r2 }, 'edit'); };
  const clean = {
    trim: () => commit({ rows: rows.map((r) => r.map((x) => String(x).trim().replace(/\s+/g, ' '))), head: head.map((x) => x.trim()) }, 'trim'),
    dedupe: () => { const s = new Set(); commit({ rows: rows.filter((r) => { const k = JSON.stringify(r); if (s.has(k)) return false; s.add(k); return true; }) }, 'dedupe'); },
    empty: () => commit({ rows: rows.filter((r) => r.some((x) => String(x).trim() !== '')) }, 'empty rows'),
    emptyCols: () => { const keep = head.map((_, c) => rows.some((r) => String(r[c] ?? '').trim() !== '')); commit({ head: head.filter((_, c) => keep[c]), rows: rows.map((r) => r.filter((_, c) => keep[c])) }, 'empty cols'); },
    snake: () => commit({ head: head.map((h) => h.trim().replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'col') }, 'headers'),
    applySort: () => sort && commit({ rows: view.map((i) => rows[i]) }, 'sort'),
    keepFiltered: () => commit({ rows: view.map((i) => rows[i]) }, 'filter'),
  };
  const fill = (c, mode) => { const vals = rows.map((r) => r[c]).filter((x) => x !== ''); const nums = vals.filter(isNum).map(Number); const val = mode === 'zero' ? '0' : mode === 'mean' ? String(+(nums.reduce((a, b) => a + b, 0) / (nums.length || 1)).toFixed(4)) : mode === 'prev' ? null : mode; let last = ''; commit({ rows: rows.map((r) => { const r2 = r.slice(); if ((r2[c] ?? '') === '') r2[c] = mode === 'prev' ? last : val; last = r2[c]; return r2; }) }, 'fill'); };
  const exportText = () => {
    if (exp === 'csv' || exp === 'tsv' || exp === 'semi') return toCSV([head, ...rows], exp === 'csv' ? ',' : exp === 'tsv' ? '\t' : ';');
    if (exp === 'json') { const types = profile(head, rows).map((p) => p.type); return JSON.stringify(rows.map((r) => Object.fromEntries(head.map((h, i) => [h, (types[i] === 'integer' || types[i] === 'number') && r[i] !== '' ? +r[i] : r[i] ?? '']))), null, 2); }
    if (exp === 'md') { const e = (s) => String(s ?? '').replace(/\|/g, '\\|'); return [`| ${head.map(e).join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map(e).join(' | ')} |`)].join('\n'); }
    if (exp === 'html') return `<table>\n  <thead><tr>${head.map((h) => `<th>${escHtml(h)}</th>`).join('')}</tr></thead>\n  <tbody>\n${rows.map((r) => `    <tr>${r.map((x) => `<td>${escHtml(x ?? '')}</td>`).join('')}</tr>`).join('\n')}\n  </tbody>\n</table>`;
    if (exp === 'sql') { const types = profile(head, rows).map((p) => p.type); const id = (s) => `"${String(s).replace(/"/g, '""')}"`; const t = (data.name || 'data').replace(/\.\w+$/, '').replace(/\W+/g, '_') || 'data'; return `CREATE TABLE ${id(t)} (\n${head.map((h, i) => `  ${id(h)} ${{ integer: 'INTEGER', number: 'REAL', date: 'DATE', boolean: 'BOOLEAN' }[types[i]] ?? 'TEXT'}`).join(',\n')}\n);\n\n${rows.map((r) => `INSERT INTO ${id(t)} VALUES (${r.map((x, i) => (x === '' || x == null ? 'NULL' : (types[i] === 'integer' || types[i] === 'number') ? x : `'${String(x).replace(/'/g, "''")}'`)).join(', ')});`).join('\n')}`; }
    return '';
  };
  const chartSvg = useMemo(() => {
    if (tab !== 'chart' || !W) return '';
    const x = chart.x, y = +chart.y; const groups = new Map();
    for (const r of rows) { const k = r[x] ?? ''; const v = y < 0 ? 1 : +r[y]; if (y >= 0 && !isNum(r[y])) continue; const g = groups.get(k) ?? []; g.push(v); groups.set(k, g); }
    let entries = [...groups].map(([k, vs]) => [k, chart.agg === 'avg' ? vs.reduce((a, b) => a + b, 0) / vs.length : chart.agg === 'max' ? vs.reduce((a, b) => Math.max(a, b)) : chart.agg === 'min' ? vs.reduce((a, b) => Math.min(a, b)) : chart.agg === 'count' || y < 0 ? vs.length : vs.reduce((a, b) => a + b, 0)]);
    if (chart.type === 'line') entries.sort((a, b) => String(a[0]).localeCompare(String(b[0]), undefined, { numeric: true })); else entries.sort((a, b) => b[1] - a[1]);
    entries = entries.slice(0, chart.type === 'pie' ? 12 : 40);
    if (chart.type === 'scatter') return svgChart({ type: 'scatter', points: rows.filter((r) => isNum(r[x]) && isNum(r[y])).map((r) => [+r[x], +r[y]]), title: `${head[y]} vs ${head[x]}` });
    return svgChart({ type: chart.type, labels: entries.map((e) => String(e[0]).slice(0, 18)), series: [{ name: y < 0 ? 'count' : head[y], values: entries.map((e) => +e[1].toFixed(4)) }], title: `${y < 0 ? 'Count' : `${chart.agg} of ${head[y]}`} by ${head[x]}` });
  }, [tab, chart, rows, head, W]);
  const numCols = head.map((h, i) => [i, h]).filter(([i]) => rows.some((r) => isNum(r[i])));
  return (
    <div className="stack">
      {!rows.length && !head.length ? <DropZone accept=".csv,.tsv,.txt,text/csv" onFiles={async (f) => load(await f[0].text(), f[0].name)} hint="CSV or TSV" /> : null}
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <label className="btn btn-secondary" style={{ cursor: 'pointer' }}><Upload size={14} />Open CSV / TSV<input type="file" hidden accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values" onChange={async (e) => { const f = e.target.files[0]; if (f) load(await f.text(), f.name); e.target.value = ''; }} /></label>
        <button className="btn btn-secondary" onClick={() => setTab('paste')}>Paste data</button>
        <button className="btn btn-secondary" onClick={undo} disabled={!hist.length}><Undo2 size={14} />Undo{hist.length ? ` (${hist.at(-1).label})` : ''}</button>
        <span className="muted">{data.name} · {rows.length.toLocaleString()} rows × {W} columns · delimiter “{data.delim === '\t' ? 'tab' : data.delim}”</span>
      </div>
      <Tabs value={tab} set={setTab} tabs={[['table', 'Table'], ['profile', 'Profile'], ['clean', 'Clean'], ['chart', 'Chart'], ['export', 'Export'], ['paste', 'Paste']]} />
      {tab === 'paste' && <div className="panel stack"><textarea className="field" style={{ minHeight: 220, fontFamily: 'monospace' }} value={paste} aria-label="Data to paste" onChange={(e) => setPaste(e.target.value)} placeholder="Paste CSV, TSV or cells copied from a spreadsheet" /><div className="row"><button className="btn btn-primary" disabled={!paste.trim()} onClick={() => { load(paste, 'pasted.csv'); setPaste(''); setTab('table'); }}>Load</button><button className="btn btn-secondary" onClick={() => { load(SAMPLE_CSV, 'sample.csv'); setTab('table'); }}>Load sample</button></div></div>}
      {tab === 'table' && <>
        <div className="row"><input className="field" style={{ flex: 1 }} aria-label="Search or filter" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder={`Search, or filter like: ${head[3] ?? 'units'} > 10   ${head[1] ?? 'region'} = north   ${head[5] ?? 'customer'} ~ acme`} />
          <button className="btn btn-secondary" onClick={() => commit({ rows: [...rows, Array(W).fill('')] }, 'add row')}><Plus size={14} />Row</button>
          <button className="btn btn-secondary" onClick={() => { commit({ head: [...head, `column_${W + 1}`], rows: rows.map((r) => [...r, '']) }, 'add column'); }}><Plus size={14} />Column</button></div>
        {(q || sort) && <div className="row"><span className="muted">{view.length.toLocaleString()} of {rows.length.toLocaleString()} rows</span>{q && <button className="btn btn-sm btn-secondary" onClick={clean.keepFiltered}>Keep only these rows</button>}{sort && <button className="btn btn-sm btn-secondary" onClick={clean.applySort}>Save this order</button>}</div>}
        <div className="panel" style={{ padding: 0, overflow: 'auto', maxHeight: 560 }}>
          <table className="dtable" style={{ minWidth: '100%', fontSize: 13 }}>
            <thead style={{ position: 'sticky', top: 0, zIndex: 1, background: 'var(--panel, #1b1b1f)' }}><tr><th style={{ width: 44 }}>#</th>{head.map((h, c) => (
              <th key={c} style={{ whiteSpace: 'nowrap' }}>
                <input className="field" value={h} onChange={(e) => { const h2 = head.slice(); h2[c] = e.target.value; setData({ ...data, head: h2 }); }} style={{ padding: '3px 6px', fontWeight: 700, minWidth: 90 }} aria-label={`Column ${c + 1} name`} />
                <span className="row" style={{ gap: 2, marginTop: 2 }}>
                  <button className="icon-btn" aria-label="Sort" onClick={() => setSort((s) => (s?.c === c ? (s.dir === 1 ? { c, dir: -1 } : null) : { c, dir: 1 }))}>{sort?.c === c ? (sort.dir === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />) : <ArrowUp size={13} style={{ opacity: 0.3 }} />}</button>
                  <button className="icon-btn" aria-label="Delete column" onClick={() => commit({ head: head.filter((_, i) => i !== c), rows: rows.map((r) => r.filter((_, i) => i !== c)) }, 'delete column')}><X size={13} /></button>
                </span></th>))}<th /></tr></thead>
            <tbody>{view.slice(pg * PAGE, pg * PAGE + PAGE).map((ri) => (
              <tr key={ri}><td className="muted">{ri + 1}</td>{head.map((_, c) => (
                <td key={c} onClick={() => setSel([ri, c])} style={{ padding: 0, background: (rows[ri][c] ?? '') === '' ? 'rgba(229,72,77,.08)' : undefined }}>
                  {sel && sel[0] === ri && sel[1] === c ? <input className="field" autoFocus defaultValue={rows[ri][c] ?? ''} onBlur={(e) => { if (e.target.value !== (rows[ri][c] ?? '')) setCell(ri, c, e.target.value); setSel(null); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Tab') e.target.blur(); if (e.key === 'Escape') setSel(null); }} style={{ padding: '4px 6px', borderRadius: 0 }} />
                    : <div style={{ padding: '5px 8px', whiteSpace: 'nowrap', maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', textAlign: isNum(rows[ri][c]) ? 'right' : 'left', minHeight: 26 }}>{rows[ri][c]}</div>}
                </td>))}<td><button className="icon-btn" aria-label="Delete row" onClick={() => commit({ rows: rows.filter((_, i) => i !== ri) }, 'delete row')}><Trash2 size={13} /></button></td></tr>))}</tbody>
          </table>
        </div>
        {pages > 1 && <div className="row" style={{ justifyContent: 'center' }}><button className="btn btn-sm btn-secondary" disabled={pg === 0} onClick={() => setPage(pg - 1)}>◀</button><span className="muted">Page {pg + 1} of {pages}</span><button className="btn btn-sm btn-secondary" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>▶</button></div>}
        <div className="muted" style={{ fontSize: 12 }}>Click a cell to edit it. Red cells are empty.</div>
      </>}
      {tab === 'profile' && prof && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>{prof.map((p, c) => (
        <div key={c} className="panel" style={{ fontSize: 13 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}><b style={{ wordBreak: 'break-all' }}>{p.name}</b><span className="muted">{p.type}</span></div>
          <div style={{ height: 6, background: 'rgba(229,72,77,.35)', borderRadius: 3, margin: '8px 0', overflow: 'hidden' }}><div style={{ height: '100%', width: `${(p.filled / Math.max(1, rows.length)) * 100}%`, background: '#2fbf71' }} /></div>
          <div className="muted">{p.filled} filled · {p.empty} empty · {p.unique} unique</div>
          {p.min !== undefined ? <div style={{ marginTop: 6 }}>min {+p.min.toFixed(4)} · max {+p.max.toFixed(4)}<br />mean {+p.mean.toFixed(4)} · median {+p.median.toFixed(4)}<br />sum {+p.sum.toFixed(4)}</div>
            : p.top?.length ? <div style={{ marginTop: 6 }}>{p.top.map(([k, n]) => <div key={k} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{k} <span className="muted">×{n}</span></div>)}</div> : null}
          {p.empty > 0 && <div className="row" style={{ gap: 4, marginTop: 8 }}><span className="muted">Fill empty:</span>{(p.min !== undefined ? [['zero', '0'], ['mean', 'mean'], ['prev', '↓ above']] : [['N/A', 'N/A'], ['prev', '↓ above']]).map(([m, l]) => <button key={m} className="btn btn-sm btn-secondary" onClick={() => fill(c, m)}>{l}</button>)}</div>}
        </div>))}</div>}
      {tab === 'clean' && <div className="panel stack">
        {[['trim', 'Trim spaces in every cell', 'Removes leading/trailing spaces and collapses repeated spaces.'], ['dedupe', 'Remove duplicate rows', `${rows.length - new Set(rows.map((r) => JSON.stringify(r))).size} exact duplicates found.`], ['empty', 'Remove empty rows', `${rows.filter((r) => r.every((x) => String(x).trim() === '')).length} empty rows.`], ['emptyCols', 'Remove empty columns', `${head.filter((_, c) => !rows.some((r) => String(r[c] ?? '').trim() !== '')).length} empty columns.`], ['snake', 'Normalize headers to snake_case', head.slice(0, 4).join(', ')]].map(([k, l, d]) => (
          <div key={k} className="row" style={{ justifyContent: 'space-between' }}><div><b>{l}</b><div className="muted" style={{ fontSize: 12 }}>{d}</div></div><button className="btn btn-secondary" onClick={clean[k]}>Apply</button></div>))}
        <div className="muted" style={{ fontSize: 12 }}>Every change can be undone. To fill empty cells, use the Profile tab.</div>
      </div>}
      {tab === 'chart' && <div className="stack">
        <div className="panel row" style={{ flexWrap: 'wrap' }}>
          <select className="field" style={{ width: 130 }} value={chart.type} onChange={(e) => setChart({ ...chart, type: e.target.value })} aria-label="Chart type">{[['bar', 'Bar'], ['line', 'Line'], ['pie', 'Pie'], ['scatter', 'Scatter']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <label className="row" style={{ gap: 6 }}>{chart.type === 'scatter' ? 'X' : 'Group by'} <select className="field" value={chart.x} onChange={(e) => setChart({ ...chart, x: +e.target.value })}>{head.map((h, i) => <option key={i} value={i}>{h}</option>)}</select></label>
          <label className="row" style={{ gap: 6 }}>{chart.type === 'scatter' ? 'Y' : 'Value'} <select className="field" value={chart.y} onChange={(e) => setChart({ ...chart, y: +e.target.value })}>{chart.type !== 'scatter' && <option value={-1}>(row count)</option>}{numCols.map(([i, h]) => <option key={i} value={i}>{h}</option>)}</select></label>
          {chart.type !== 'scatter' && +chart.y >= 0 && <select className="field" style={{ width: 110 }} value={chart.agg} onChange={(e) => setChart({ ...chart, agg: e.target.value })} aria-label="Aggregate">{['sum', 'avg', 'min', 'max', 'count'].map((a) => <option key={a}>{a}</option>)}</select>}
        </div>
        {chart.type === 'scatter' && +chart.y < 0 ? <p className="muted">Pick a numeric Y column.</p> : <div className="panel" dangerouslySetInnerHTML={{ __html: chartSvg }} />}
        <div className="row"><button className="btn btn-secondary" onClick={() => downloadBlob(new Blob([chartSvg], { type: 'image/svg+xml' }), 'chart.svg')}><Download size={14} />SVG</button></div>
      </div>}
      {tab === 'export' && <div className="panel stack">
        <div className="row"><select className="field" style={{ width: 220 }} value={exp} onChange={(e) => setExp(e.target.value)} aria-label="Export format">{[['csv', 'CSV (comma)'], ['semi', 'CSV (semicolon, Excel EU)'], ['tsv', 'TSV'], ['json', 'JSON'], ['md', 'Markdown table'], ['html', 'HTML table'], ['sql', 'SQL (CREATE + INSERT)']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <button className="btn btn-primary" onClick={() => downloadBlob(new Blob([exp === 'semi' || exp === 'csv' ? '\ufeff' + exportText() : exportText()], { type: 'text/plain' }), `${(data.name || 'data').replace(/\.\w+$/, '')}.${{ csv: 'csv', semi: 'csv', tsv: 'tsv', json: 'json', md: 'md', html: 'html', sql: 'sql' }[exp]}`)}><Download size={14} />Download</button>
          <CopyBtn text={exportText()} /></div>
        <pre style={{ maxHeight: 380, overflow: 'auto', fontSize: 12.5, margin: 0 }}>{exportText().slice(0, 20000)}</pre>
      </div>}
    </div>
  );
}
