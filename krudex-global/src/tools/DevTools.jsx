import { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { CopyBtn, DropZone } from '../components/ui.jsx';
import { takePending } from '../lib/handoff.js';

function usePendingText(def = '', readFiles = true) {
  const [v, setV] = useState(def);
  useEffect(() => {
    const p = takePending('text');
    if (p) return setV(p.text);
    if (!readFiles) return;
    const f = takePending('files');
    if (f?.files[0]) f.files[0].text().then(setV);
  }, []);
  return [v, setV];
}

function InOut({ input, setInput, output, error, inLabel = 'Input', outLabel = 'Output', placeholder, extra }) {
  return (
    <div className="stack">
      {extra}
      <div className="grid2">
        <div className="panel">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}><span className="label" style={{ margin: 0 }}>{inLabel}</span><button className="btn btn-sm btn-secondary" onClick={() => setInput('')}>Clear</button></div>
          <textarea className="field" style={{ minHeight: 320 }} value={input} placeholder={placeholder} onChange={(e) => setInput(e.target.value)} spellCheck={false} />
        </div>
        <div className="panel">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}><span className="label" style={{ margin: 0 }}>{outLabel}</span><CopyBtn text={error ? '' : output} small /></div>
          {error ? <div className="err">{error}</div> : <textarea className="field" style={{ minHeight: 320 }} readOnly value={output} />}
        </div>
      </div>
    </div>
  );
}

export function JsonFormatter() {
  const [input, setInput] = usePendingText('{"name":"Dropkit by Krudex","local":true,"tools":548,"tags":["fast","private"]}');
  const [indent, setIndent] = useState('2');
  const [sort, setSort] = useState(false);
  const res = useMemo(() => {
    if (!input.trim()) return { out: '' };
    try {
      let v = JSON.parse(input);
      if (sort) {
        const s = (x) => (Array.isArray(x) ? x.map(s) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, s(x[k])])) : x);
        v = s(v);
      }
      return { out: JSON.stringify(v, null, indent === 'min' ? 0 : indent === 'tab' ? '\t' : +indent) };
    } catch (e) {
      const m = e.message.match(/position (\d+)/);
      let where = '';
      if (m) { const pre = input.slice(0, +m[1]).split('\n'); where = ` (line ${pre.length}, column ${pre.at(-1).length + 1})`; }
      return { err: `Invalid JSON: ${e.message}${where}` };
    }
  }, [input, indent, sort]);
  return (
    <InOut input={input} setInput={setInput} output={res.out} error={res.err} inLabel="JSON" outLabel={res.err ? 'Error' : 'Formatted ✓ valid'}
      extra={
        <div className="row">
          <div className="tabs" style={{ width: 320 }}>{[['2', '2 spaces'], ['4', '4 spaces'], ['tab', 'Tab'], ['min', 'Minify']].map(([k, l]) => <button key={k} className={indent === k ? 'on' : ''} onClick={() => setIndent(k)}>{l}</button>)}</div>
          <label className="check"><input type="checkbox" checked={sort} onChange={(e) => setSort(e.target.checked)} />Sort keys</label>
        </div>
      } />
  );
}

export function UuidGenerator() {
  const [ver, setVer] = useState('v4');
  const [n, setN] = useState(5);
  const [upper, setUpper] = useState(false);
  const [seed, setSeed] = useState(0);
  const v7 = () => {
    const b = crypto.getRandomValues(new Uint8Array(16));
    const ts = BigInt(Date.now());
    for (let i = 0; i < 6; i++) b[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn);
    b[6] = (b[6] & 0x0f) | 0x70; b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
  const ids = useMemo(() => Array.from({ length: Math.min(500, Math.max(1, n)) }, () => {
    const id = ver === 'v4' ? crypto.randomUUID() : v7();
    return upper ? id.toUpperCase() : id;
  }), [ver, n, upper, seed]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="stack">
      <div className="hero-out">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="val">{ids[0]}</span>
          <div className="row"><CopyBtn text={ids[0]} label="" small /><button className="btn btn-sm btn-secondary" onClick={() => setSeed((s) => s + 1)}><RefreshCw size={14} />New</button></div>
        </div>
      </div>
      <div className="panel row">
        <div className="tabs" style={{ width: 240 }}>{['v4', 'v7'].map((v) => <button key={v} className={ver === v ? 'on' : ''} onClick={() => setVer(v)}>UUID {v}</button>)}</div>
        <label className="check">How many <input className="field" type="number" min="1" max="500" value={n} onChange={(e) => setN(+e.target.value)} style={{ width: 90 }} /></label>
        <label className="check"><input type="checkbox" checked={upper} onChange={(e) => setUpper(e.target.checked)} />Uppercase</label>
      </div>
      <div className="panel">
        <div className="row" style={{ justifyContent: 'space-between' }}><span className="label">{ids.length} IDs</span><CopyBtn text={ids.join('\n')} label="Copy all" small /></div>
        <ul className="out-list">{ids.map((id, i) => <li key={i}><span>{id}</span><CopyBtn text={id} label="" small /></li>)}</ul>
      </div>
    </div>
  );
}

const b64enc = (s) => { const b = new TextEncoder().encode(s); let bin = ''; b.forEach((x) => (bin += String.fromCharCode(x))); return btoa(bin); };
const b64dec = (s) => { const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '')); return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))); };

export function Base64Encode() {
  const [input, setInput] = usePendingText('Hello, Dropkit by Krudex!');
  const [urlSafe, setUrlSafe] = useState(false);
  const [fileOut, setFileOut] = useState('');
  let out = b64enc(input);
  if (urlSafe) out = out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return (
    <div className="stack">
      <InOut input={input} setInput={setInput} output={out} inLabel="Text" outLabel="Base64"
        extra={<label className="check"><input type="checkbox" checked={urlSafe} onChange={(e) => setUrlSafe(e.target.checked)} />URL-safe (base64url)</label>} />
      <DropZone onFiles={(f) => { const r = new FileReader(); r.onload = () => setFileOut(r.result); r.readAsDataURL(f[0]); }} hint="Or encode a file as a data URL" />
      {fileOut && <div className="panel"><div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}><span className="label">Data URL</span><CopyBtn text={fileOut} small /></div><textarea className="field" readOnly value={fileOut} /></div>}
    </div>
  );
}

export function Base64Decode() {
  const [input, setInput] = usePendingText('SGVsbG8sIEtydWRleCBHbG9iYWwh');
  let out = '', err = '';
  try { out = input.trim() ? b64dec(input.trim()) : ''; } catch { err = 'This is not valid Base64, or it decodes to binary data rather than UTF-8 text.'; }
  return <InOut input={input} setInput={setInput} output={out} error={err} inLabel="Base64" outLabel="Text" />;
}

export function UrlEncode() {
  const [input, setInput] = usePendingText('https://example.com/search?q=hello world&lang=en');
  const [mode, setMode] = useState('component');
  const out = mode === 'component' ? encodeURIComponent(input) : encodeURI(input);
  let params = null;
  try { const u = new URL(input); params = [...u.searchParams]; } catch { /* not a URL */ }
  return (
    <div className="stack">
      <InOut input={input} setInput={setInput} output={out} outLabel="Encoded"
        extra={<div className="tabs" style={{ maxWidth: 380 }}>{[['component', 'encodeURIComponent'], ['uri', 'encodeURI']].map(([k, l]) => <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{l}</button>)}</div>} />
      {params?.length > 0 && <div className="panel"><span className="label">Query parameters</span><ul className="out-list">{params.map(([k, v], i) => <li key={i}><b style={{ minWidth: 120 }}>{k}</b><span>{v}</span></li>)}</ul></div>}
    </div>
  );
}

export function UrlDecode() {
  const [input, setInput] = usePendingText('hello%20world%20%26%20friends%3F');
  let out = '', err = '';
  try { out = decodeURIComponent(input.replace(/\+/g, ' ')); } catch { err = 'Malformed percent-encoding.'; }
  return <InOut input={input} setInput={setInput} output={out} error={err} outLabel="Decoded" />;
}

export function Timestamp() {
  const [now, setNow] = useState(Date.now());
  const [input, setInput] = useState(String(Math.floor(Date.now() / 1000)));
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const parsed = useMemo(() => {
    const s = input.trim();
    if (!s) return null;
    let d;
    if (/^-?\d+(\.\d+)?$/.test(s)) { const n = +s; d = new Date(Math.abs(n) < 1e11 ? n * 1000 : Math.abs(n) < 1e14 ? n : n / 1000); }
    else d = new Date(s);
    return isNaN(d) ? 'err' : d;
  }, [input]);
  const rel = (d) => {
    const s = Math.round((d - now) / 1000), a = Math.abs(s);
    const [v, u] = a < 60 ? [a, 'second'] : a < 3600 ? [a / 60, 'minute'] : a < 86400 ? [a / 3600, 'hour'] : [a / 86400, 'day'];
    return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(Math.round(v) * Math.sign(s || 1), u);
  };
  return (
    <div className="stack">
      <div className="hero-out">
        <span style={{ fontSize: 12, fontWeight: 700 }}>Current Unix time</span>
        <div className="row" style={{ justifyContent: 'space-between' }}><span className="val">{Math.floor(now / 1000)}</span><CopyBtn text={String(Math.floor(now / 1000))} label="" small /></div>
      </div>
      <div className="panel">
        <span className="label">Timestamp (seconds, ms or µs) or any date string</span>
        <input className="field mono" value={input} onChange={(e) => setInput(e.target.value)} />
      </div>
      {parsed === 'err' && <div className="err">Couldn’t parse that as a timestamp or date.</div>}
      {parsed instanceof Date && (
        <div className="panel">
          <ul className="out-list">
            {[['Unix seconds', Math.floor(parsed / 1000)], ['Unix milliseconds', +parsed], ['ISO 8601 (UTC)', parsed.toISOString()], ['UTC', parsed.toUTCString()],
              ['Local', parsed.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'long' })], ['Relative', rel(parsed)]].map(([k, v]) => (
              <li key={k}><b style={{ minWidth: 160, fontFamily: 'var(--font-sans)' }}>{k}</b><span>{String(v)}</span><CopyBtn text={String(v)} label="" small /></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function RegexTester() {
  const [pattern, setPattern] = useState('\\d{4}-\\d{2}');
  const [flags, setFlags] = useState('g');
  const [text, setText] = usePendingText('Invoices due 2025-03 or 2025-04, paid 2024-12.');
  const [replace, setReplace] = useState('');
  const res = useMemo(() => {
    if (!pattern) return { matches: [] };
    try {
      const re = new RegExp(pattern, flags.includes('g') ? flags : flags + 'g');
      const matches = [...text.matchAll(re)].slice(0, 1000);
      return { re, matches };
    } catch (e) { return { err: e.message }; }
  }, [pattern, flags, text]);
  const highlighted = useMemo(() => {
    if (!res.matches?.length) return [text];
    const parts = []; let last = 0;
    res.matches.forEach((m, i) => {
      if (m[0] === '') return;
      parts.push(text.slice(last, m.index), <mark className="hl" key={i}>{m[0]}</mark>);
      last = m.index + m[0].length;
    });
    parts.push(text.slice(last));
    return parts;
  }, [res, text]);
  return (
    <div className="stack">
      <div className="panel">
        <span className="label">Pattern</span>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <span className="mono muted">/</span>
          <input className="field mono" value={pattern} onChange={(e) => setPattern(e.target.value)} />
          <span className="mono muted">/</span>
          <input className="field mono" style={{ width: 80 }} value={flags} onChange={(e) => setFlags(e.target.value.replace(/[^gimsuyd]/g, ''))} aria-label="Flags" />
        </div>
        {res.err && <div className="err" style={{ marginTop: 10 }}>{res.err}</div>}
      </div>
      <div className="grid2">
        <div className="panel"><span className="label">Test string</span><textarea className="field" style={{ minHeight: 220 }} value={text} onChange={(e) => setText(e.target.value)} /></div>
        <div className="panel"><span className="label">{res.matches?.length ?? 0} matches</span><div className="field mono" style={{ minHeight: 220, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 12.5 }}>{highlighted}</div></div>
      </div>
      {res.matches?.length > 0 && (
        <div className="panel"><span className="label">Matches & groups</span>
          <ul className="out-list">{res.matches.slice(0, 100).map((m, i) => <li key={i}><b style={{ width: 40 }}>{i + 1}</b><span>{m[0]}{m.length > 1 && <span className="muted">  →  {m.slice(1).map((g, j) => `$${j + 1}=${g ?? '∅'}`).join('  ')}</span>}</span><span className="muted">@{m.index}</span></li>)}</ul>
        </div>
      )}
      <div className="panel"><span className="label">Replace with (use $1, $&lt;name&gt;)</span>
        <input className="field mono" value={replace} onChange={(e) => setReplace(e.target.value)} />
        {res.re && <textarea className="field" style={{ marginTop: 10, minHeight: 90 }} readOnly value={text.replace(res.re, replace)} />}
      </div>
    </div>
  );
}

function lcsDiff(a, b) {
  const n = a.length, m = b.length;
  if (n * m > 4e6) return null;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { out.push([' ', a[i]]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push(['-', a[i++]]);
    else out.push(['+', b[j++]]);
  }
  while (i < n) out.push(['-', a[i++]]);
  while (j < m) out.push(['+', b[j++]]);
  return out;
}

export function DiffChecker() {
  const [a, setA] = useState('The quick brown fox\njumps over\nthe lazy dog.');
  const [b, setB] = useState('The quick red fox\njumps over\nthe lazy dog!\nThe end.');
  const [ignoreWs, setIgnoreWs] = useState(false);
  const diff = useMemo(() => {
    const norm = (s) => s.split('\n').map((l) => (ignoreWs ? l.trim().replace(/\s+/g, ' ') : l));
    return lcsDiff(norm(a), norm(b));
  }, [a, b, ignoreWs]);
  const adds = diff?.filter((d) => d[0] === '+').length ?? 0, dels = diff?.filter((d) => d[0] === '-').length ?? 0;
  return (
    <div className="stack">
      <div className="grid2">
        <div className="panel"><span className="label">Original</span><textarea className="field" value={a} onChange={(e) => setA(e.target.value)} spellCheck={false} /></div>
        <div className="panel"><span className="label">Changed</span><textarea className="field" value={b} onChange={(e) => setB(e.target.value)} spellCheck={false} /></div>
      </div>
      <div className="row"><span className="ok">+{adds} added</span><span className="err">−{dels} removed</span><label className="check"><input type="checkbox" checked={ignoreWs} onChange={(e) => setIgnoreWs(e.target.checked)} />Ignore whitespace</label></div>
      <div className="panel" style={{ padding: 8 }}>
        {!diff ? <div className="err">These texts are too large to diff in the browser.</div>
          : diff.map(([t, l], i) => <div key={i} className={`diff-line ${t === '+' ? 'add' : t === '-' ? 'del' : ''}`}>{t} {l}</div>)}
      </div>
    </div>
  );
}

export function HashGenerator() {
  const [text, setText] = usePendingText('Dropkit by Krudex', false);
  const [file, setFile] = useState(null);
  useEffect(() => { const p = takePending('files'); if (p?.files[0]) setFile(p.files[0]); }, []);
  const [key, setKey] = useState('');
  const [hashes, setHashes] = useState({});
  useEffect(() => {
    let off = false;
    (async () => {
      const data = file ? await file.arrayBuffer() : new TextEncoder().encode(text);
      const out = {};
      for (const alg of ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']) {
        let buf;
        if (key) {
          const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: alg }, false, ['sign']);
          buf = await crypto.subtle.sign('HMAC', k, data);
        } else buf = await crypto.subtle.digest(alg, data);
        out[(key ? 'HMAC-' : '') + alg] = [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
      }
      if (!off) setHashes(out);
    })();
    return () => { off = true; };
  }, [text, file, key]);
  return (
    <div className="stack">
      {file ? (
        <div className="file-row"><span className="name">{file.name}</span><button className="btn btn-sm btn-secondary" onClick={() => setFile(null)}>Use text instead</button></div>
      ) : (
        <div className="panel"><span className="label">Text</span><textarea className="field" style={{ minHeight: 120 }} value={text} onChange={(e) => setText(e.target.value)} /></div>
      )}
      {!file && <DropZone onFiles={(f) => setFile(f[0])} hint="Or hash a file" />}
      <div className="panel"><span className="label">HMAC secret key (optional)</span><input className="field mono" value={key} onChange={(e) => setKey(e.target.value)} /></div>
      <div className="panel"><ul className="out-list">{Object.entries(hashes).map(([k, v]) => <li key={k}><b style={{ minWidth: 120, fontFamily: 'var(--font-sans)' }}>{k}</b><span>{v}</span><CopyBtn text={v} label="" small /></li>)}</ul></div>
    </div>
  );
}
