// Transform-engine definitions for data tools (CSV, JSON, statistics).
import { parseCSV, toCSV, isNum, isPlainNum, uniqueNames, parseJSON, bigNumberNote, stats, parseNumbers, fmtNum, escHtml } from '../../lib/util.js';
import { svgChart } from '../../lib/chart.js';
import { diffArrays } from '../../lib/diff.js';

const CSV = `name,city,age,score,joined
Ada,London,36,91.5,2023-01-12
Lin,Oslo,29,78,2024-03-02
Mo,Rome,41,,2022-11-30
 Sara ,Paris,33,88.25,2023-07-19
Lin,Oslo,29,78,2024-03-02
Theo,London,,64,2025-02-01`;
const csvHint = { inLabel: 'CSV (or drop a .csv file)', layout: 'stack', inHeight: 180 };
const delimOpt = { k: 'delim', type: 'select', label: 'Input delimiter', options: [['', 'Auto'], [',', 'Comma'], [';', 'Semicolon'], ['\t', 'Tab'], ['|', 'Pipe']] };
const load = (s, o = {}) => { const rows = parseCSV(s, o.delim || undefined); if (!rows.length) throw new Error('No rows found.'); return rows; };
const preview = (rows, title) => ({ head: rows[0], rows: rows.slice(1), title });
const out = (rows, delim = ',', name = 'data.csv') => ({ text: toCSV(rows, delim), downloadName: name, mime: 'text/csv', table: preview(rows, `Preview · ${rows.length - 1} rows`) });
const colOpt = (k, label, def = '') => ({ k, label, def, placeholder: 'Column name or number' });
const colIndex = (head, c) => { if (/^\d+$/.test(String(c).trim())) { if (+c < 1 || +c > head.length) throw new Error(`There is no column ${c}: this file has ${head.length}.`); return +c - 1; } const i = head.findIndex((h) => h.trim().toLowerCase() === String(c).trim().toLowerCase()); if (i < 0) throw new Error(`Column “${c}” not found. Columns: ${head.join(', ')}`); return i; };
const colType = (vals) => { const v = vals.filter((x) => x !== ''); if (!v.length) return 'empty'; if (v.every((x) => /^-?\d+$/.test(x) && isPlainNum(x))) return 'integer'; if (v.every(isPlainNum)) return 'number'; if (v.every((x) => /^(true|false|yes|no)$/i.test(x))) return 'boolean'; if (v.every((x) => !isNaN(Date.parse(x)) && /\d{4}|\d{1,2}[/-]\d{1,2}/.test(x))) return 'date'; return 'text'; };
/** Number in a cell, ignoring currency signs, thousands separators and %. Empty cells are not 0. */
const cell = (c) => { const x = String(c ?? '').replace(/[^\d.eE-]/g, ''); return /\d/.test(x) ? parseFloat(x) : NaN; };
const NUMS = '12, 15, 15, 18, 21, 22, 22, 22, 25, 30, 31, 47, 95';

function jsonTree(v, key, depth = 0) {
  const k = key != null ? `<span class="jk">${escHtml(key)}</span>: ` : '';
  if (v === null || typeof v !== 'object') {
    const cls = v === null ? 'jn' : typeof v === 'string' ? 'js' : typeof v === 'number' ? 'jnum' : 'jb';
    return `<div class="jrow">${k}<span class="${cls}">${escHtml(JSON.stringify(v))}</span></div>`;
  }
  const arr = Array.isArray(v), entries = arr ? v.map((x, i) => [i, x]) : Object.entries(v);
  const sum = arr ? `Array(${v.length})` : `{${entries.length} key${entries.length === 1 ? '' : 's'}}`;
  return `<details ${depth < 2 ? 'open' : ''}><summary>${k}<span class="jm">${sum}</span></summary><div class="jchildren">${entries.slice(0, 1000).map(([kk, x]) => jsonTree(x, kk, depth + 1)).join('')}${entries.length > 1000 ? `<div class="jm">… ${entries.length - 1000} more</div>` : ''}</div></details>`;
}
/** One schema that fits every example of a field, not just the first one. */
function oneOfAll(xs) {
  const arrays = xs.filter(Array.isArray), objs = xs.filter((x) => x && typeof x === 'object' && !Array.isArray(x)), rest = xs.filter((x) => x === null || typeof x !== 'object');
  const list = [...new Set(rest.map((x) => JSON.stringify(inferSchema(x))))].map((x) => JSON.parse(x));
  if (list.some((x) => x.type === 'number')) list.splice(0, list.length, ...list.filter((x) => x.type !== 'integer'));
  const strings = list.filter((x) => x.type === 'string'); // mixed formats: it is just a string
  if (strings.length > 1) list.splice(0, list.length, ...list.filter((x) => x.type !== 'string'), { type: 'string' });
  if (objs.length) list.push(inferSchema(objs).items);
  if (arrays.length) list.push(inferSchema(arrays.flat()));
  if (list.length === 1) return list[0];
  return list.every((x) => Object.keys(x).length === 1 && x.type) ? { type: list.map((x) => x.type) } : { anyOf: list };
}
function inferSchema(v) {
  if (v === null) return { type: 'null' };
  if (Array.isArray(v)) {
    if (!v.length) return { type: 'array', items: {} };
    const objs = v.filter((x) => x && typeof x === 'object' && !Array.isArray(x));
    if (objs.length === v.length) {
      const props = {}; const counts = {};
      objs.forEach((o) => Object.entries(o).forEach(([k, x]) => { counts[k] = (counts[k] || 0) + 1; (props[k] ??= []).push(x); }));
      return { type: 'array', items: { type: 'object', properties: Object.fromEntries(Object.entries(props).map(([k, xs]) => [k, oneOfAll(xs)])), required: Object.keys(counts).filter((k) => counts[k] === objs.length) } };
    }
    const types = [...new Set(v.map((x) => JSON.stringify(inferSchema(x))))].map((x) => JSON.parse(x));
    return { type: 'array', items: types.length === 1 ? types[0] : { anyOf: types } };
  }
  if (typeof v === 'object') return { type: 'object', properties: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, inferSchema(x)])), required: Object.keys(v) };
  if (typeof v === 'number') return { type: Number.isInteger(v) ? 'integer' : 'number' };
  if (typeof v === 'string') { if (/^\d{4}-\d{2}-\d{2}T/.test(v)) return { type: 'string', format: 'date-time' }; if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return { type: 'string', format: 'date' }; if (/^[^@\s]+@[^@\s]+\.\w+$/.test(v)) return { type: 'string', format: 'email' }; if (/^https?:\/\//.test(v)) return { type: 'string', format: 'uri' }; return { type: 'string' }; }
  return { type: typeof v };
}
function jsonDiff(a, b, path = '$', out = []) {
  if (JSON.stringify(a) === JSON.stringify(b)) return out;
  const ta = Array.isArray(a) ? 'array' : a === null ? 'null' : typeof a, tb = Array.isArray(b) ? 'array' : b === null ? 'null' : typeof b;
  if (ta !== tb || ta !== 'object' && ta !== 'array') { out.push(['changed', path, JSON.stringify(a), JSON.stringify(b)]); return out; }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const p = ta === 'array' ? `${path}[${k}]` : `${path}.${k}`;
    if (!(k in a)) out.push(['added', p, '', JSON.stringify(b[k])]);
    else if (!(k in b)) out.push(['removed', p, JSON.stringify(a[k]), '']);
    else jsonDiff(a[k], b[k], p, out);
  }
  return out;
}
const jsonOf = parseJSON;
const statsInput = { inLabel: 'Numbers (any separator)', layout: 'stack', inHeight: 110, sample: NUMS };

export const defs = {
  'csv-analyzer': {
    sample: CSV, ...csvHint, opts: [delimOpt],
    fn: (s, o) => { const rows = load(s, o); const head = rows[0], body = rows.slice(1);
      const cols = head.map((h, i) => { const vals = body.map((r) => (r[i] ?? '').trim()); const t = colType(vals); const filled = vals.filter((x) => x !== '');
        const st = t === 'integer' || t === 'number' ? stats(filled.map(Number)) : null;
        const freq = {}; filled.forEach((x) => (freq[x] = (freq[x] || 0) + 1)); const top = Object.entries(freq).sort((a, b) => b[1] - a[1])[0];
        return [h, t, filled.length, body.length - filled.length, new Set(filled).size, st ? fmtNum(st.min) : '', st ? fmtNum(st.max) : '', st ? fmtNum(st.mean) : '', st ? fmtNum(st.median) : '', st ? st.outliers.length : '', top ? `${top[0]} (${top[1]})` : ''];
      });
      return { stats: [['Rows', body.length], ['Columns', head.length], ['Delimiter', JSON.stringify(rows.delim)], ['Empty cells', cols.reduce((a, c) => a + c[3], 0)]],
        table: { head: ['Column', 'Type', 'Filled', 'Empty', 'Unique', 'Min', 'Max', 'Mean', 'Median', 'Outliers', 'Most common'], rows: cols } }; },
  },
  'csv-cleaner': {
    sample: CSV, ...csvHint,
    opts: [delimOpt, { k: 'trim', type: 'check', label: 'Trim cells', def: true }, { k: 'dedupe', type: 'check', label: 'Remove duplicate rows', def: true }, { k: 'empty', type: 'check', label: 'Remove empty rows', def: true },
      { k: 'headers', type: 'select', label: 'Header names', options: [['keep', 'Keep'], ['snake', 'snake_case'], ['lower', 'lowercase'], ['title', 'Title Case']] },
      { k: 'rename', label: 'Rename (old=new, comma-separated)', placeholder: 'joined=signup_date' }, { k: 'drop', label: 'Drop columns (comma-separated)', placeholder: 'age' },
      { k: 'fill', label: 'Fill empty cells with', placeholder: 'e.g. 0 or N/A' }, { k: 'outDelim', type: 'select', label: 'Output delimiter', options: [[',', 'Comma'], [';', 'Semicolon'], ['\t', 'Tab']] }],
    fn: (s, o) => {
      let rows = load(s, o).map((r) => r.map((c) => (o.trim ? c.trim().replace(/\s+/g, ' ') : c)));
      let head = rows[0];
      if (o.headers === 'snake') head = head.map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
      if (o.headers === 'lower') head = head.map((h) => h.toLowerCase());
      if (o.headers === 'title') head = head.map((h) => h.toLowerCase().replace(/(^|[\s_-])(\w)/g, (m, a, b) => a + b.toUpperCase()));
      (o.rename ?? '').split(',').map((x) => x.split('=')).filter((x) => x.length === 2).forEach(([a, b]) => { const i = head.findIndex((h) => h.trim().toLowerCase() === a.trim().toLowerCase()); if (i >= 0) head[i] = b.trim(); });
      let body = rows.slice(1);
      if (o.empty) body = body.filter((r) => r.some((c) => c.trim()));
      if (o.dedupe) { const seen = new Set(); body = body.filter((r) => { const k = JSON.stringify(r); if (seen.has(k)) return false; seen.add(k); return true; }); }
      if (o.fill) body = body.map((r) => head.map((_, i) => (r[i] ?? '') === '' ? o.fill : r[i]));
      const drop = new Set((o.drop ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean));
      const keep = head.map((h, i) => !drop.has(h.trim().toLowerCase()) && !drop.has(String(i + 1)));
      rows = [head, ...body].map((r) => r.filter((_, i) => keep[i]));
      return out(rows, o.outDelim, 'cleaned.csv');
    },
  },
  'csv-chart': {
    sample: 'month,revenue,costs\nJan,120,80\nFeb,150,95\nMar,170,90\nApr,160,110\nMay,210,120\nJun,240,130', ...csvHint,
    opts: [{ k: 'type', type: 'select', label: 'Chart', options: [['bar', 'Bar'], ['line', 'Line'], ['histogram', 'Histogram'], ['scatter', 'Scatter'], ['pie', 'Pie']], tabs: 5 },
      colOpt('x', 'Label / X column', '1'), colOpt('y', 'Value column(s), comma-separated', '2,3'), { k: 'title', label: 'Title', def: '' }, { k: 'bins', type: 'number', label: 'Histogram bins', def: 10, show: (v) => v.type === 'histogram' }],
    fn: (s, o) => {
      const rows = load(s); const head = rows[0], body = rows.slice(1).filter((r) => r.some((c) => c.trim()));
      const xi = colIndex(head, o.x || 1); const ys = String(o.y || 2).split(',').map((c) => colIndex(head, c.trim()));
      let svg;
      if (o.type === 'scatter') svg = svgChart({ type: 'scatter', points: body.map((r) => [cell(r[xi]), cell(r[ys[0]])]).filter((p) => p.every(Number.isFinite)), title: o.title || `${head[ys[0]]} vs ${head[xi]}` });
      else if (o.type === 'histogram') {
        const v = body.map((r) => cell(r[ys[0]])).filter(Number.isFinite); const st = stats(v); if (!st) throw new Error('No numeric values in that column.');
        const k = Math.max(2, Math.min(60, +o.bins || 10)), w = (st.max - st.min) / k || 1; const c = Array(k).fill(0);
        v.forEach((x) => c[Math.min(k - 1, Math.floor((x - st.min) / w))]++);
        svg = svgChart({ type: 'histogram', labels: c.map((_, i) => fmtNum(st.min + i * w, 1)), series: [{ name: head[ys[0]], values: c }], title: o.title || `Distribution of ${head[ys[0]]}` });
      } else svg = svgChart({ type: o.type, labels: body.map((r) => r[xi]), series: ys.map((i) => ({ name: head[i], values: body.map((r) => cell(r[i])) })), title: o.title });
      return { html: svg, downloads: [[new Blob([svg], { type: 'image/svg+xml' }), 'chart.svg', 'Download SVG']] };
    },
  },
  'csv-duplicates': {
    sample: CSV, ...csvHint, opts: [delimOpt, { k: 'cols', label: 'Compare only these columns (blank = all)', placeholder: 'name,city' }, { k: 'ci', type: 'check', label: 'Ignore case and spaces', def: true }],
    fn: (s, o) => { const rows = load(s, o); const head = rows[0]; const idx = o.cols ? o.cols.split(',').map((c) => colIndex(head, c)) : head.map((_, i) => i);
      const key = (r) => JSON.stringify(idx.map((i) => (o.ci ? (r[i] ?? '').trim().toLowerCase() : r[i] ?? '')));
      const seen = new Map(); const dups = []; const kept = [head];
      rows.slice(1).forEach((r, n) => { const k = key(r); if (seen.has(k)) dups.push([n + 2, `same as row ${seen.get(k)}`, ...r]); else { seen.set(k, n + 2); kept.push(r); } });
      return { stats: [['Rows', rows.length - 1], ['Duplicates', dups.length], ['Unique rows', kept.length - 1]], table: { title: 'Duplicate rows', head: ['Row', 'Match', ...head], rows: dups }, text: toCSV(kept, rows.delim), downloadName: 'deduplicated.csv', label: 'Without duplicates' }; },
  },
  'csv-missing': {
    sample: CSV, ...csvHint, opts: [delimOpt, { k: 'na', label: 'Also treat as missing', def: 'NA, N/A, null, -' }],
    fn: (s, o) => { const rows = load(s, o); const na = new Set(['', ...o.na.split(',').map((x) => x.trim().toLowerCase())]); const body = rows.slice(1);
      const miss = (c) => na.has((c ?? '').trim().toLowerCase());
      const cols = rows[0].map((h, i) => { const n = body.filter((r) => miss(r[i])).length; return [h, n, `${((n / Math.max(1, body.length)) * 100).toFixed(1)}%`, '█'.repeat(Math.round((n / Math.max(1, body.length)) * 20)) || '·']; });
      const incomplete = body.map((r, i) => [i + 2, rows[0].filter((_, j) => miss(r[j])).join(', ')]).filter((r) => r[1]);
      return { stats: [['Rows', body.length], ['Complete rows', body.length - incomplete.length], ['Missing cells', cols.reduce((a, c) => a + c[1], 0)]], table: { head: ['Column', 'Missing', 'Share', ''], rows: cols }, rows: incomplete.slice(0, 200).map(([r, c]) => [`Row ${r}`, c]), rowsTitle: 'Rows with gaps' }; },
  },
  'csv-split-column': {
    sample: 'id,full_name,location\n1,Ada Lovelace,London; UK\n2,Alan Turing,Wilmslow; UK', ...csvHint,
    opts: [colOpt('col', 'Column to split', 'full_name'), { k: 'sep', label: 'Split on', def: ' ' }, { k: 'names', label: 'New column names (comma-separated, optional)', def: 'first_name,last_name' }, { k: 'keep', type: 'check', label: 'Keep original column' }],
    fn: (s, o) => { const rows = load(s); const i = colIndex(rows[0], o.col); const sep = o.sep === '' ? ' ' : o.sep.replace(/\\t/g, '\t');
      const parts = rows.slice(1).map((r) => (r[i] ?? '').split(sep).map((x) => x.trim())); const n = Math.max(1, ...parts.map((p) => p.length));
      const names = o.names ? o.names.split(',').map((x) => x.trim()) : []; const newHead = Array.from({ length: n }, (_, k) => names[k] || `${rows[0][i]}_${k + 1}`);
      const build = (r, add) => [...r.slice(0, i), ...(o.keep ? [r[i]] : []), ...add, ...r.slice(i + 1)];
      return out([build(rows[0], newHead), ...rows.slice(1).map((r, k) => build(r, Array.from({ length: n }, (_, j) => parts[k][j] ?? '')))], ',', 'split.csv'); },
  },
  'csv-merge-columns': {
    sample: 'first,last,city\nAda,Lovelace,London\nAlan,Turing,Wilmslow', ...csvHint,
    opts: [{ k: 'cols', label: 'Columns to merge (in order)', def: 'first,last' }, { k: 'sep', label: 'Separator', def: ' ' }, { k: 'name', label: 'New column name', def: 'full_name' }, { k: 'keep', type: 'check', label: 'Keep original columns' }],
    fn: (s, o) => { const rows = load(s); const idx = o.cols.split(',').map((c) => colIndex(rows[0], c.trim())); const at = Math.min(...idx);
      const tr = (r, merged) => { const base = o.keep ? [...r] : r.filter((_, j) => !idx.includes(j)); base.splice(o.keep ? r.length : at, 0, merged); return base; };
      return out([tr(rows[0], o.name || 'merged'), ...rows.slice(1).map((r) => tr(r, idx.map((j) => r[j] ?? '').filter((x) => x !== '').join(o.sep)))], ',', 'merged.csv'); },
  },
  'csv-sort-filter': {
    sample: CSV, ...csvHint,
    opts: [colOpt('sort', 'Sort by column', 'score'), { k: 'dir', type: 'select', label: 'Order', options: [['asc', 'Ascending'], ['desc', 'Descending']] },
      colOpt('fcol', 'Filter column'), { k: 'op', type: 'select', label: 'Condition', options: [['contains', 'contains'], ['eq', '='], ['neq', '≠'], ['gt', '>'], ['lt', '<'], ['empty', 'is empty'], ['nonempty', 'is not empty']], dropdown: true }, { k: 'val', label: 'Value' }],
    fn: (s, o) => { const rows = load(s); const head = rows[0]; let body = rows.slice(1);
      if (o.fcol) { const i = colIndex(head, o.fcol); const v = (o.val ?? '').toLowerCase();
        body = body.filter((r) => { const c = (r[i] ?? '').trim(), cl = c.toLowerCase(); switch (o.op) { case 'eq': return cl === v; case 'neq': return cl !== v; case 'gt': return isNum(c) && isNum(v) ? +c > +v : cl > v; case 'lt': return isNum(c) && isNum(v) ? +c < +v : cl < v; case 'empty': return !c; case 'nonempty': return !!c; default: return cl.includes(v); } }); }
      if (o.sort) { const i = colIndex(head, o.sort); body.sort((a, b) => { const x = (a[i] ?? '').trim(), y = (b[i] ?? '').trim(); if (x === '' || y === '') return x === y ? 0 : x === '' ? 1 : -1; const c = isNum(x) && isNum(y) ? x - y : x.localeCompare(y, undefined, { numeric: true }); return o.dir === 'desc' ? -c : c; }); }
      return out([head, ...body], rows.delim, 'sorted.csv'); },
  },
  'csv-to-json': {
    sample: CSV, ...csvHint,
    opts: [delimOpt, { k: 'shape', type: 'select', label: 'Shape', options: [['objects', 'Array of objects'], ['arrays', 'Array of arrays'], ['keyed', 'Object keyed by first column']] }, { k: 'types', type: 'check', label: 'Convert numbers and booleans', def: true }, { k: 'trim', type: 'check', label: 'Trim values', def: true }],
    fn: (s, o) => { const rows = load(s, o); const conv = (v) => { if (o.trim) v = v.trim(); if (!o.types) return v; if (v === '') return null; if (isPlainNum(v)) return +v; if (/^(true|false)$/i.test(v)) return v.toLowerCase() === 'true'; return v; };
      const head = uniqueNames(rows[0]); let data;
      if (o.shape === 'arrays') data = rows.map((r, i) => (i ? r.map(conv) : r));
      else { const objs = rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, conv(r[i] ?? '')]))); data = o.shape === 'keyed' ? Object.fromEntries(objs.map((x) => [x[head[0]], x])) : objs; }
      return { text: JSON.stringify(data, null, 2), downloadName: 'data.json', mime: 'application/json' }; },
  },
  'json-to-csv': {
    sample: '[{"id":1,"name":"Ada","address":{"city":"London","zip":"N1"},"tags":["a","b"]},{"id":2,"name":"Lin","address":{"city":"Oslo"}}]', layout: 'stack', inHeight: 160,
    opts: [{ k: 'delim', type: 'select', label: 'Delimiter', options: [[',', 'Comma'], [';', 'Semicolon'], ['\t', 'Tab']] }, { k: 'flat', type: 'check', label: 'Flatten nested objects (a.b)', def: true }],
    fn: (s, o) => { let data = jsonOf(s); if (!Array.isArray(data)) data = (data && typeof data === 'object' && Object.values(data).find((x) => Array.isArray(x) && x[0] && typeof x[0] === 'object')) || [data];
      if (!data.length) throw new Error('That array is empty, so there are no rows to convert.');
      const flat = (x, p = '', r = {}) => { if (x && typeof x === 'object' && !Array.isArray(x) && o.flat) Object.entries(x).forEach(([k, v]) => flat(v, p ? `${p}.${k}` : k, r)); else r[p || 'value'] = Array.isArray(x) || (x && typeof x === 'object') ? JSON.stringify(x) : x; return r; };
      const objs = data.map((x) => flat(x)); const head = [...new Set(objs.flatMap(Object.keys))];
      return out([head, ...objs.map((x) => head.map((h) => x[h] ?? ''))], o.delim, 'data.csv'); },
  },
  'json-viewer': {
    sample: '{"store":{"name":"Krudex","open":true,"rating":4.8,"book":[{"title":"Dune","price":9.99},{"title":"Emma","price":5.5,"author":null}]}}', layout: 'stack', inHeight: 150,
    fn: (s) => { const v = jsonOf(s); let n = 0, depth = 0; const walk = (x, d) => { n++; depth = Math.max(depth, d); if (x && typeof x === 'object') Object.values(x).forEach((y) => walk(y, d + 1)); }; walk(v, 0);
      return { note: bigNumberNote(s), stats: [['Nodes', n.toLocaleString()], ['Max depth', depth], ['Size', `${(s.length / 1024).toFixed(1)} KB`]], html: `<div class="jtree mono">${jsonTree(v)}</div>` }; },
  },
  'json-schema': {
    sample: '[{"id":1,"email":"ada@example.com","joined":"2024-01-02","tags":["a"],"profile":{"age":36}},{"id":2,"email":"lin@example.com","joined":"2024-03-09","tags":[]}]',
    opts: [{ k: 'draft', type: 'select', label: 'Draft', options: [['2020-12', '2020-12'], ['07', 'Draft-07']] }, { k: 'title', label: 'Title', def: 'Root' }],
    fn: (s, o) => ({ text: JSON.stringify({ $schema: o.draft === '07' ? 'http://json-schema.org/draft-07/schema#' : 'https://json-schema.org/draft/2020-12/schema', title: o.title, ...inferSchema(jsonOf(s)) }, null, 2), downloadName: 'schema.json' }),
  },
  'json-diff': {
    in: 'two', inLabel: 'Original JSON', inLabelB: 'Changed JSON', sample: '{"name":"Ada","age":36,"tags":["a","b"],"address":{"city":"London"}}', sampleB: '{"age":37,"name":"Ada","tags":["a","c"],"address":{"city":"London","zip":"N1"},"active":true}',
    fn: ([a, b]) => { const d = jsonDiff(jsonOf(a), jsonOf(b)); if (!d.length) return { note: '✓ Identical (key order ignored)', noteKind: 'ok' };
      return { stats: [['Changes', d.length], ['Added', d.filter((x) => x[0] === 'added').length], ['Removed', d.filter((x) => x[0] === 'removed').length], ['Changed', d.filter((x) => x[0] === 'changed').length]], table: { head: ['Change', 'Path', 'Before', 'After'], rows: d } }; },
  },
  'tsv-to-csv': { sample: 'name\tnote\nAda\tSays "hi", often\nLin\tplain', ...csvHint, inLabel: 'TSV', fn: (s) => out(parseCSV(s, '\t'), ',', 'data.csv') },
  'csv-to-tsv': { sample: 'name,note\nAda,"Says ""hi"", often"\nLin,plain', ...csvHint, fn: (s) => { const r = parseCSV(s, ','); return { ...out(r, '\t', 'data.tsv'), mime: 'text/tab-separated-values' }; } },
  'csv-delimiter-converter': {
    sample: 'name;city;amount\nAda;London;1,5\nLin;Oslo;2,25', ...csvHint,
    opts: [delimOpt, { k: 'to', type: 'select', label: 'Convert to', options: [[',', 'Comma'], [';', 'Semicolon'], ['\t', 'Tab'], ['|', 'Pipe']] }, { k: 'dec', type: 'check', label: 'Convert decimal commas to dots' }],
    fn: (s, o) => { let r = load(s, o); if (o.dec) r = r.map((row) => row.map((c) => (/^-?\d+,\d+$/.test(c.trim()) ? c.replace(',', '.') : c))); return out(r, o.to, 'converted.csv'); },
  },
  'csv-validator': {
    sample: 'id,name,name,email\n1,Ada,X,ada@example.com\n2,Lin\n3,"Unclosed,quote', ...csvHint, opts: [delimOpt],
    fn: (s, o) => { const rows = load(s, o); const issues = []; const head = rows[0]; const n = head.length;
      const dupH = head.filter((h, i) => head.indexOf(h) !== i); if (dupH.length) issues.push(['Header', `Duplicate column names: ${[...new Set(dupH)].join(', ')}`]);
      head.forEach((h, i) => { if (!h.trim()) issues.push(['Header', `Column ${i + 1} has no name`]); });
      rows.slice(1).forEach((r, i) => { if (r.length !== n) issues.push([`Row ${i + 2}`, `${r.length} fields, expected ${n}`]); });
      rows.errors.forEach((e) => issues.push(['File', e]));
      if (/\r\n/.test(s) && /[^\r]\n/.test(s)) issues.push(['File', 'Mixed line endings (CRLF and LF)']);
      return { note: issues.length ? `${issues.length} problem${issues.length === 1 ? '' : 's'} found` : `✓ Valid: ${rows.length - 1} rows × ${n} columns, delimiter ${JSON.stringify(rows.delim)}`, noteKind: issues.length ? null : 'ok', rows: issues.slice(0, 500) }; },
  },
  'csv-formatter': {
    sample: ' name , city \r\n"Ada",  London \r\nLin,"Oslo"\n', ...csvHint,
    opts: [delimOpt, { k: 'quote', type: 'select', label: 'Quoting', options: [['min', 'Only when needed'], ['all', 'Quote every field']] }, { k: 'trim', type: 'check', label: 'Trim cells', def: true }, { k: 'eol', type: 'select', label: 'Line endings', options: [['\n', 'LF (Unix)'], ['\r\n', 'CRLF (Windows)']] }, { k: 'outDelim', type: 'select', label: 'Delimiter', options: [[',', 'Comma'], [';', 'Semicolon'], ['\t', 'Tab']] }],
    fn: (s, o) => { let r = load(s, o); if (o.trim) r = r.map((x) => x.map((c) => c.trim()));
      const text = o.quote === 'all' ? r.map((x) => x.map((c) => `"${c.replace(/"/g, '""')}"`).join(o.outDelim)).join(o.eol) : toCSV(r, o.outDelim, o.eol);
      return { text, downloadName: 'formatted.csv', table: preview(r) }; },
  },
  'statistics-calculator': {
    ...statsInput,
    fn: (s) => { const st = stats(parseNumbers(s)); if (!st) return { error: 'Enter some numbers.' };
      return { stats: [['Count', st.n], ['Sum', fmtNum(st.sum, 6)], ['Mean', fmtNum(st.mean, 6)], ['Median', fmtNum(st.median, 6)], ['Mode', st.mode.length ? st.mode.join(', ') : 'none'], ['Range', fmtNum(st.range, 6)]],
        rows: [['Minimum', st.min], ['Maximum', st.max], ['Q1 (25th)', fmtNum(st.q1, 6)], ['Q3 (75th)', fmtNum(st.q3, 6)], ['IQR', fmtNum(st.iqr, 6)], ['Std dev (sample)', fmtNum(st.sdS, 6)], ['Std dev (population)', fmtNum(st.sdP, 6)],
          ['Variance (sample)', fmtNum(st.varS, 6)], ['Variance (population)', fmtNum(st.varP, 6)], ['Coefficient of variation', st.mean && st.n > 1 ? `${fmtNum((st.sdS / Math.abs(st.mean)) * 100, 2)}%` : '—'], ['Standard error', fmtNum(st.sdS / Math.sqrt(st.n), 6)],
          ['Outliers (1.5×IQR)', st.outliers.join(', ') || 'none'], ['Sorted', st.sorted.join(', ')]] }; },
  },
  'standard-deviation': {
    ...statsInput,
    fn: (s) => { const st = stats(parseNumbers(s)); if (!st) return { error: 'Enter some numbers.' };
      return { stats: [['Sample SD (s)', fmtNum(st.sdS, 6)], ['Population SD (σ)', fmtNum(st.sdP, 6)], ['Sample variance', fmtNum(st.varS, 6)], ['Population variance', fmtNum(st.varP, 6)], ['Mean', fmtNum(st.mean, 6)], ['Count', st.n]],
        table: { title: 'Deviations', head: ['Value', 'x − mean', '(x − mean)²'], rows: parseNumbers(s).map((x) => [x, fmtNum(x - st.mean, 4), fmtNum((x - st.mean) ** 2, 4)]) } }; },
  },
  'percentile-calculator': {
    ...statsInput, opts: [{ k: 'p', type: 'number', label: 'Custom percentile', def: 90 }, { k: 'x', type: 'number', label: 'Percentile rank of value', def: 25 }],
    fn: (s, o) => { const st = stats(parseNumbers(s)); if (!st) return { error: 'Enter some numbers.' };
      const rank = (st.sorted.filter((v) => v < o.x).length + 0.5 * st.sorted.filter((v) => v === +o.x).length) / st.n * 100;
      return { stats: [[`P${o.p}`, fmtNum(st.q(Math.min(100, Math.max(0, +o.p)) / 100), 4)], [`Percentile rank of ${o.x}`, `${fmtNum(rank, 1)}%`], ['Q1', fmtNum(st.q1, 4)], ['Median', fmtNum(st.median, 4)], ['Q3', fmtNum(st.q3, 4)], ['IQR', fmtNum(st.iqr, 4)]],
        table: { head: ['Percentile', 'Value'], rows: [1, 5, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 95, 99].map((p) => [`P${p}`, fmtNum(st.q(p / 100), 4)]) } }; },
  },
};
export { diffArrays };
