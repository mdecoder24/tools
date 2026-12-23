// Formatters, minifiers and small language helpers.

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr', '!doctype']);
const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'data', 'dfn', 'em', 'i', 'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'label']);
const RAW = new Set(['script', 'style', 'pre', 'textarea']);

export function formatMarkup(src, { indent = '  ', xml = false } = {}) {
  const tokens = src.match(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<\/?[a-zA-Z](?:"[^"]*"|'[^']*'|[^'">])*>|[^<]+|</g) ?? [];
  const out = []; let depth = 0; let line = '';
  const flush = () => { if (line.trim()) out.push(indent.repeat(depth) + line.trim()); line = ''; };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const m = t.match(/^<(\/?)([a-zA-Z!][\w:.-]*)/);
    const name = m?.[2]?.toLowerCase();
    if (!m || t.startsWith('<!--') || t.startsWith('<?') || t.startsWith('<![CDATA[')) {
      if (!m && !t.trim()) continue;
      if (m === null && !t.startsWith('<?') && !t.startsWith('<!')) { line += t.replace(/\s+/g, ' '); continue; } // keep the single spaces that separate inline elements
      flush(); out.push(indent.repeat(depth) + t.trim()); continue;
    }
    if (!xml && INLINE.has(name)) { line += t; continue; }
    if (!xml && RAW.has(name) && !m[1]) {
      flush();
      let j = i + 1, body = '';
      while (j < tokens.length && !new RegExp(`^</${name}`, 'i').test(tokens[j])) body += tokens[j++];
      const close = tokens[j] ?? '';
      if (name === 'pre' || name === 'textarea') out.push(indent.repeat(depth) + t + body + close);
      else {
        out.push(indent.repeat(depth) + t);
        body.split('\n').map((l) => l.trim()).filter(Boolean).forEach((l) => out.push(indent.repeat(depth + 1) + l));
        out.push(indent.repeat(depth) + close);
      }
      i = j; continue;
    }
    flush();
    const selfClose = /\/>$/.test(t) || (!xml && VOID.has(name));
    if (m[1]) { depth = Math.max(0, depth - 1); out.push(indent.repeat(depth) + t); }
    else if (selfClose) out.push(indent.repeat(depth) + t);
    else {
      // Keep <tag>short text</tag> on one line.
      const next = tokens[i + 1], after = tokens[i + 2];
      if (next && !next.startsWith('<') && after && new RegExp(`^</${m[2]}\\s*>`, 'i').test(after) && next.trim().length < 80) {
        out.push(indent.repeat(depth) + t + next.trim() + after); i += 2; continue;
      }
      out.push(indent.repeat(depth) + t); depth++;
    }
  }
  flush();
  return out.join('\n');
}

const visible = (n) => INLINE.has(n.toLowerCase()) || /^(img|input|button|select|textarea|svg|canvas|video|audio)$/i.test(n);
export function minifyHtml(s, { comments = true } = {}) {
  const keep = [];
  s = s.replace(/<(pre|textarea|script|style)\b[\s\S]*?<\/\1>/gi, (m) => { keep.push(m); return `\u0000${keep.length - 1}\u0000`; });
  if (comments) s = s.replace(/<!--(?!\[if)[\s\S]*?-->/g, '');
  // Whitespace between inline elements is visible (<b>a</b> <i>b</i>), so only drop it next to block-level tags.
  s = s.replace(/\s+/g, ' ').replace(/(<\/?([a-zA-Z!][\w-]*)[^>]*>) (?=<\/?([a-zA-Z!][\w-]*))/g, (m, tag, a, b) => (visible(a) && visible(b) ? m : tag)).trim();
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i].replace(/^(<(script|style)[^>]*>)([\s\S]*)(<\/\2>)$/i, (m, a, n, body, c) => a + (n.toLowerCase() === 'style' ? minifyCss(body) : body.trim()) + c));
}

function cssTokens(s) {
  return s.match(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[{};]|[^{};"'/]+|\//g) ?? [];
}
export function formatCss(s, indent = '  ') {
  let out = '', depth = 0, cur = '';
  const push = (line) => { if (line.trim()) out += indent.repeat(depth) + line.trim() + '\n'; };
  for (const t of cssTokens(s)) {
    if (t === '{') { push(cur.replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ') + ' {'); cur = ''; depth++; }
    else if (t === '}') { push(fixDecl(cur)); cur = ''; depth = Math.max(0, depth - 1); push('}'); if (!depth) out += '\n'; }
    else if (t === ';') { push(fixDecl(cur) + ';'); cur = ''; }
    else if (t.startsWith('/*')) { push(cur); cur = ''; push(t); }
    else cur += t;
  }
  push(cur);
  return out.trim() + '\n';
}
const fixDecl = (d) => d.replace(/\s+/g, ' ').replace(/^\s*([\w-]+)\s*:\s*/, '$1: ');
export function minifyCss(s) {
  const keep = []; const hold = (m) => { keep.push(m); return `\u0000${keep.length - 1}\u0000`; }; // strings and maths stay as written: calc(1px+2px) is invalid
  let r = cssTokens(s).filter((t) => !t.startsWith('/*')).map((t) => (/^["']/.test(t) ? hold(t) : t.replace(/\s+/g, ' '))).join('');
  r = r.replace(/\b(?:calc|min|max|clamp|url|var|env)\((?:[^()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))*\)/gi, (m) => hold(m.replace(/\s*,\s*/g, ',')));
  r = r.replace(/\s*([{};,])\s*/g, '$1').replace(/([^{};]+)\{/g, (m, sel) => `${sel.startsWith('@') ? sel : sel.replace(/\((?:[^()]|\([^()]*\))*\)|\s*([>~+])\s*/g, (x, c) => c ?? x)}{`)
    .replace(/([{};][\w-]+)\s*:\s*(?=[^{}]*[;}])/g, '$1:').replace(/^([\w-]+)\s*:\s*(?=[^{}]*(?:;|$))/, '$1:').replace(/;+}/g, '}').replace(/\s*!\s*important/g, '!important').trim();
  for (let i = 0; i < 4 && r.includes('\u0000'); i++) r = r.replace(/\u0000(\d+)\u0000/g, (_, k) => keep[k]);
  return r;
}

export function minifyJsonish(s) { return JSON.stringify(JSON.parse(s)); }

/* ---------- JSONPath (subset: $, ., .., [*], [n], [a,b], [start:end], ['key'], [?(@.k op v)]) ---------- */
export function jsonPath(root, path) {
  if (!path.startsWith('$')) throw new Error('Path must start with $');
  const tokens = [];
  const re = /\.\.([\w$*-]+)?|\.([\w$*-]+)|\[(.+?)\](?=\.|\[|$)/g;
  let rest = path.slice(1), m, pos = 0;
  while ((m = re.exec(rest))) {
    if (m.index !== pos) throw new Error(`Unexpected “${rest.slice(pos, m.index)}”`);
    pos = re.lastIndex;
    if (m[0].startsWith('..')) tokens.push({ deep: true, key: m[1] ?? '*' });
    else if (m[2] != null) tokens.push({ key: m[2] });
    else tokens.push({ bracket: m[3].trim() });
  }
  if (pos !== rest.length) throw new Error(`Unexpected “${rest.slice(pos)}”`);
  let cur = [{ v: root, p: '$' }];
  const children = (n) => (Array.isArray(n.v) ? n.v.map((v, i) => ({ v, p: `${n.p}[${i}]` })) : n.v && typeof n.v === 'object' ? Object.entries(n.v).map(([k, v]) => ({ v, p: `${n.p}.${k}` })) : []);
  const descend = (n) => { const r = [n]; for (const c of children(n)) r.push(...descend(c)); return r; };
  const byKey = (n, k) => (k === '*' ? children(n) : n.v != null && typeof n.v === 'object' && k in n.v ? [{ v: n.v[k], p: `${n.p}.${k}` }] : []);
  for (const t of tokens) {
    let next = [];
    if (t.deep) cur.forEach((n) => descend(n).forEach((d) => next.push(...byKey(d, t.key))));
    else if (t.key != null) cur.forEach((n) => next.push(...byKey(n, t.key)));
    else {
      const b = t.bracket;
      for (const n of cur) {
        if (b === '*') next.push(...children(n));
        else if (/^\?\(/.test(b)) {
          const f = b.match(/^\?\(\s*@\.?([\w.$-]*)\s*(==|!=|>=|<=|>|<|=~)?\s*(.*?)\s*\)$/);
          if (!f) throw new Error(`Unsupported filter ${b}`);
          const [, key, op, raw] = f;
          let val = raw; try { val = JSON.parse(raw.replace(/^'(.*)'$/, '"$1"')); } catch { /* keep raw */ }
          for (const c of children(n)) {
            const x = key ? key.split('.').reduce((o, k) => o?.[k], c.v) : c.v;
            const ok = !op ? x !== undefined && x !== null && x !== false : op === '==' ? x === val : op === '!=' ? x !== val : op === '>' ? x > val : op === '<' ? x < val : op === '>=' ? x >= val : op === '<=' ? x <= val : new RegExp(String(val).replace(/^\/|\/\w*$/g, '')).test(x);
            if (ok) next.push(c);
          }
        } else if (/^-?\d*:-?\d*$/.test(b) && Array.isArray(n.v)) {
          const [s, e] = b.split(':').map((x) => (x === '' ? undefined : +x));
          const len = n.v.length, st = s == null ? 0 : s < 0 ? len + s : s, en = e == null ? len : e < 0 ? len + e : e;
          for (let i = Math.max(0, st); i < Math.min(len, en); i++) next.push({ v: n.v[i], p: `${n.p}[${i}]` });
        } else {
          for (const part of b.split(',').map((x) => x.trim())) {
            if (/^-?\d+$/.test(part) && Array.isArray(n.v)) { const i = +part < 0 ? n.v.length + +part : +part; if (i in n.v) next.push({ v: n.v[i], p: `${n.p}[${i}]` }); }
            else next.push(...byKey(n, part.replace(/^['"]|['"]$/g, '')));
          }
        }
      }
    }
    cur = next;
  }
  return cur;
}

/* ---------- JSON → TypeScript ---------- */
export function jsonToTs(value, rootName = 'Root', { optionalNull = true, useType = false } = {}) {
  const decls = []; const names = new Set();
  const pascal = (s) => (s.replace(/[^A-Za-z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : '')).replace(/^./, (c) => c.toUpperCase()) || 'Item').replace(/^\d/, '_$&');
  const uniq = (n) => { let x = n, i = 2; while (names.has(x)) x = n + i++; names.add(x); return x; };
  const singular = (s) => s.replace(/ies$/, 'y').replace(/([^s])s$/, '$1');
  function typeOf(v, name) {
    if (v === null) return 'null';
    if (Array.isArray(v)) {
      if (!v.length) return 'unknown[]';
      const objs = v.filter((x) => x && typeof x === 'object' && !Array.isArray(x));
      const types = new Set(v.filter((x) => !(x && typeof x === 'object' && !Array.isArray(x))).map((x) => typeOf(x, name)));
      if (objs.length) {
        const merged = {}; const counts = {};
        objs.forEach((o) => Object.entries(o).forEach(([k, val]) => { counts[k] = (counts[k] || 0) + 1; if (!(k in merged) || merged[k] === null) merged[k] = val; }));
        types.add(objFor(merged, singular(name), Object.fromEntries(Object.keys(merged).map((k) => [k, counts[k] < objs.length]))));
      }
      const t = [...types].join(' | ');
      return types.size > 1 ? `(${t})[]` : `${t}[]`;
    }
    if (typeof v === 'object') return objFor(v, name, {});
    return typeof v;
  }
  function objFor(o, name, optional) {
    const n = uniq(pascal(name));
    const body = Object.entries(o).map(([k, v]) => {
      const key = /^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k);
      const opt = optional[k] || (optionalNull && v === null);
      return `  ${key}${opt ? '?' : ''}: ${typeOf(v, k)};`;
    });
    decls.push(useType ? `export type ${n} = {\n${body.join('\n')}\n};` : `export interface ${n} {\n${body.join('\n')}\n}`);
    return n;
  }
  const t = typeOf(value, rootName);
  if (!(value && typeof value === 'object' && !Array.isArray(value))) decls.push(`export type ${pascal(rootName)} = ${t};`);
  return decls.reverse().join('\n\n');
}

/* ---------- cron ---------- */
const CRON_NAMES = { month: ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], dow: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] };
const MACROS = { '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *' };
function cronField(f, min, max, names) {
  const set = new Set();
  for (let part of f.toLowerCase().split(',')) {
    if (names) names.forEach((n, i) => { part = part.replace(new RegExp(`\\b${n}\\b`, 'g'), String(i + (min === 1 ? 1 : 0))); });
    const [r, stepS] = part.split('/'); const step = stepS ? +stepS : 1;
    let [a, b] = r === '*' ? [min, max] : r.split('-').map(Number);
    if (b === undefined) b = stepS ? max : a;
    if (r === '' || stepS === '' || [a, b, step].some((x) => !Number.isInteger(x)) || a > b || a < min || b > max + (names === CRON_NAMES.dow ? 1 : 0) || step < 1) throw new Error(`Invalid field “${f}” (allowed ${min}-${max})`);
    for (let i = a; i <= b; i += step) set.add(names === CRON_NAMES.dow && i === 7 ? 0 : i);
  }
  return set;
}
export function parseCron(expr) {
  const e = MACROS[expr.trim().toLowerCase()] ?? expr.trim();
  const p = e.split(/\s+/);
  if (p.length !== 5) throw new Error('A cron expression needs 5 fields: minute hour day-of-month month day-of-week');
  return { min: cronField(p[0], 0, 59), hour: cronField(p[1], 0, 23), dom: cronField(p[2], 1, 31), month: cronField(p[3], 1, 12, CRON_NAMES.month), dow: cronField(p[4], 0, 6, CRON_NAMES.dow), domStar: p[2].startsWith('*'), dowStar: p[4].startsWith('*'), fields: p };
}
export function cronNext(c, from = new Date(), count = 10) {
  const out = []; const d = new Date(from); d.setSeconds(0, 0); d.setMinutes(d.getMinutes() + 1);
  const limit = Date.now() + 5 * 366 * 864e5;
  while (out.length < count && +d < limit) {
    if (!c.month.has(d.getMonth() + 1)) { d.setMonth(d.getMonth() + 1, 1); d.setHours(0, 0, 0, 0); continue; }
    const domOk = c.dom.has(d.getDate()), dowOk = c.dow.has(d.getDay());
    const dayOk = c.domStar || c.dowStar ? domOk && dowOk : domOk || dowOk;
    if (!dayOk) { d.setDate(d.getDate() + 1); d.setHours(0, 0, 0, 0); continue; }
    if (!c.hour.has(d.getHours())) { d.setHours(d.getHours() + 1, 0, 0, 0); continue; }
    if (!c.min.has(d.getMinutes())) { d.setMinutes(d.getMinutes() + 1, 0, 0); continue; }
    out.push(new Date(d)); d.setMinutes(d.getMinutes() + 1);
  }
  return out;
}
export function explainCron(expr) {
  const [mi, h, dom, mo, dow] = (MACROS[expr.trim().toLowerCase()] ?? expr.trim()).split(/\s+/);
  const part = (v, unit, names) => {
    if (v === '*') return `every ${unit}`;
    if (/^\*\/\d+$/.test(v)) return `every ${v.slice(2)} ${unit}s`;
    const nm = (x) => (names && /^\d+$/.test(x) ? names[+x % names.length] : x);
    return `${unit} ${v.split(',').map((x) => x.split('-').map(nm).join(' to ')).join(', ')}`;
  };
  let time;
  if (/^\d+$/.test(mi) && /^\d+$/.test(h)) time = `At ${h.padStart(2, '0')}:${mi.padStart(2, '0')}`;
  else {
    const m = part(mi, 'minute'), hr = part(h, 'hour'); const lead = m.startsWith('every') ? m[0].toUpperCase() + m.slice(1) : `At ${m} past`;
    time = h === '*' ? (m.startsWith('every') ? lead : `${lead} every hour`) : m.startsWith('every') ? `${lead}, ${hr.startsWith('every') ? hr : `during ${hr}`}` : `${lead} ${hr}`;
  }
  const days = [];
  if (dom !== '*') days.push(`on ${part(dom, 'day').replace(/^day (?=\d)/, 'day ')}${dom.startsWith('*') ? '' : ' of the month'}`);
  if (dow !== '*') days.push(`on ${part(dow, 'weekday', ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'])}`.replace('weekday ', ''));
  if (mo !== '*') days.push(`in ${part(mo, 'month', ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']).replace('month ', '')}`);
  return `${time}${days.length ? ', ' + days.join(dom !== '*' && dow !== '*' ? ' or ' : ', ') : ''}.`;
}

/* ---------- shell-ish tokenizer + cURL ---------- */
export function shellSplit(s) {
  const out = []; let cur = '', q = null, any = false, ansi = false;
  s = s.replace(/\\\r?\n/g, ' ');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === q) { q = null; ansi = false; } else if (ansi && c === '\\') { const m = s.slice(i).match(/^\\(?:u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|([\s\S]))/); if (m) { cur += m[3] ? ({ n: '\n', t: '\t', r: '\r' })[m[3]] ?? m[3] : String.fromCharCode(parseInt(m[1] ?? m[2], 16)); i += m[0].length - 1; } } else if (c === '\\' && q === '"' && /["\\$`]/.test(s[i + 1])) cur += s[++i]; else cur += c; }
    else if (c === "'" || c === '"') { q = c; any = true; }
    else if (c === '\\') { cur += s[++i] ?? ''; any = true; }
    else if (/\s/.test(c)) { if (cur || any) out.push(cur); cur = ''; any = false; }
    else if (c === '$' && s[i + 1] === "'") { q = "'"; ansi = true; i++; any = true; } // $'…' as in Chrome’s “Copy as cURL”
    else cur += c;
  }
  if (cur || any) out.push(cur);
  return out;
}
export function parseCurl(cmd) {
  const a = shellSplit(cmd.trim().replace(/^\$\s+/, '')).flatMap((t) => { const m = t.match(/^-([XHdFuAbeo])([\s\S]+)$/); return m ? [`-${m[1]}`, m[2]] : [t]; }); // -XPOST → -X POST
  let get = false;
  if (a[0] !== 'curl') throw new Error('The command should start with “curl”.');
  const r = { method: null, url: '', headers: {}, data: null, form: [], user: null, compressed: false, insecure: false };
  for (let i = 1; i < a.length; i++) {
    const t = a[i], nx = () => a[++i];
    if (t === '-X' || t === '--request') r.method = nx().toUpperCase();
    else if (t === '-H' || t === '--header') { const h = nx(); const k = h.indexOf(':'); if (k > 0) r.headers[h.slice(0, k).trim()] = h.slice(k + 1).trim(); }
    else if (/^(-d|--data|--data-raw|--data-binary|--data-ascii)$/.test(t)) r.data = r.data ? `${r.data}&${nx()}` : nx();
    else if (t === '--data-urlencode') { const v = nx(); const eq = v.indexOf('='); const enc = eq >= 0 ? `${v.slice(0, eq)}=${encodeURIComponent(v.slice(eq + 1))}` : encodeURIComponent(v); r.data = r.data ? `${r.data}&${enc}` : enc; }
    else if (t === '--json') { r.data = nx(); r.headers['Content-Type'] ??= 'application/json'; r.headers.Accept ??= 'application/json'; }
    else if (t === '-F' || t === '--form') r.form.push(nx());
    else if (t === '-u' || t === '--user') r.user = nx();
    else if (t === '-A' || t === '--user-agent') r.headers['User-Agent'] = nx();
    else if (t === '-b' || t === '--cookie') r.headers.Cookie = nx();
    else if (t === '-e' || t === '--referer') r.headers.Referer = nx();
    else if (t === '--compressed') r.compressed = true;
    else if (t === '-G' || t === '--get') get = true;
    else if (t === '-k' || t === '--insecure') r.insecure = true;
    else if (t === '-I' || t === '--head') r.method = 'HEAD';
    else if (t === '--url') r.url = nx();
    else if (/^-(o|-output|w|m|-max-time|-connect-timeout|x|-proxy)$/.test(t)) nx();
    else if (!t.startsWith('-')) r.url = t;
  }
  if (!r.url) throw new Error('No URL found in the command.');
  if (get && r.data) { r.url += (r.url.includes('?') ? '&' : '?') + r.data; r.data = null; }
  if (r.data && !Object.keys(r.headers).some((h) => h.toLowerCase() === 'content-type')) r.headers['Content-Type'] = 'application/x-www-form-urlencoded';
  r.method ??= r.data || r.form.length ? 'POST' : 'GET';
  if (r.user) r.headers.Authorization = `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(r.user)))}`;
  return r;
}
const q = (s) => JSON.stringify(s);
const formParts = (r) => r.form.map((f) => { const i = f.indexOf('='); const k = f.slice(0, i), v = f.slice(i + 1); return { k, v: v.replace(/^@/, '').replace(/;(type|filename)=.*$/, ''), file: v.startsWith('@') }; });
const phpStr = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`; // single quotes: PHP expands $ inside double quotes
/** JSON value → Python literal. Only real booleans and nulls change, never the words inside strings. */
const pyLit = (v, pad = '') => {
  if (v === null) return 'None'; if (v === true) return 'True'; if (v === false) return 'False'; if (typeof v !== 'object') return JSON.stringify(v);
  const arr = Array.isArray(v), items = arr ? v.map((x) => pyLit(x, pad + '    ')) : Object.entries(v).map(([k, x]) => `${q(k)}: ${pyLit(x, pad + '    ')}`);
  return items.length ? `${arr ? '[' : '{'}\n${items.map((x) => `${pad}    ${x}`).join(',\n')}\n${pad}${arr ? ']' : '}'}` : arr ? '[]' : '{}';
};
export function genRequest(r, lang) {
  const hdr = Object.entries(r.headers);
  const isJson = (() => { try { return r.data && JSON.parse(r.data) && /json/i.test(r.headers['Content-Type'] ?? ''); } catch { return false; } })();
  switch (lang) {
    case 'fetch': {
      const opts = [`  method: ${q(r.method)}`];
      if (hdr.length) opts.push(`  headers: {\n${hdr.map(([k, v]) => `    ${q(k)}: ${q(v)}`).join(',\n')}\n  }`);
      if (r.data) opts.push(`  body: ${isJson ? `JSON.stringify(${JSON.stringify(JSON.parse(r.data), null, 2).replace(/\n/g, '\n  ')})` : q(r.data)}`);
      if (r.form.length) opts.push('  body: form');
      const pre = r.form.length ? `const form = new FormData();\n${r.form.map((f) => { const [k, ...v] = f.split('='); const val = v.join('='); return val.startsWith('@') ? `form.append(${q(k)}, fileInput.files[0]); // ${val.slice(1)}` : `form.append(${q(k)}, ${q(val)});`; }).join('\n')}\n\n` : '';
      return `${pre}const res = await fetch(${q(r.url)}, {\n${opts.join(',\n')}\n});\nconst data = await res.${/json/i.test(r.headers.Accept ?? '') || isJson ? 'json' : 'text'}();\nconsole.log(data);`;
    }
    case 'axios': {
      const cfg = [`  method: ${q(r.method.toLowerCase())}`, `  url: ${q(r.url)}`];
      if (hdr.length) cfg.push(`  headers: {\n${hdr.map(([k, v]) => `    ${q(k)}: ${q(v)}`).join(',\n')}\n  }`);
      if (r.form.length) cfg.push('  data: form');
      if (r.data) cfg.push(`  data: ${isJson ? JSON.stringify(JSON.parse(r.data), null, 2).replace(/\n/g, '\n  ') : q(r.data)}`);
      return `import axios from 'axios';\n\n${r.form.length ? `const form = new FormData();\n${formParts(r).map((f) => (f.file ? `form.append(${q(f.k)}, fileInput.files[0]); // ${f.v}` : `form.append(${q(f.k)}, ${q(f.v)});`)).join('\n')}\n\n` : ''}const { data } = await axios({\n${cfg.join(',\n')}\n});\nconsole.log(data);`;
    }
    case 'python': {
      const lines = ['import requests', ''];
      if (hdr.length) lines.push(`headers = {\n${hdr.map(([k, v]) => `    ${q(k)}: ${q(v)},`).join('\n')}\n}`);
      if (isJson) lines.push(`payload = ${pyLit(JSON.parse(r.data))}`);
      else if (r.data) lines.push(`data = ${q(r.data)}`);
      const fp = formParts(r); if (fp.length) lines.push(`files = {\n${fp.map((f) => `    ${q(f.k)}: ${f.file ? `open(${q(f.v)}, "rb")` : `(None, ${q(f.v)})`},`).join('\n')}\n}`);
      const args = [q(r.url)]; if (hdr.length) args.push('headers=headers'); if (isJson) args.push('json=payload'); else if (r.data) args.push('data=data'); if (fp.length) args.push('files=files'); if (r.insecure) args.push('verify=False');
      lines.push('', `response = requests.${r.method.toLowerCase()}(${args.join(', ')})`, 'print(response.status_code)', 'print(response.text)');
      return lines.join('\n');
    }
    case 'go': {
      return `package main\n\nimport (\n\t"fmt"\n\t"io"\n\t"net/http"${r.data ? '\n\t"strings"' : ''}\n)\n\nfunc main() {\n\t${r.data ? `body := strings.NewReader(${'`' + r.data.replace(/`/g, '` + "`" + `') + '`'})\n\treq, err := http.NewRequest(${q(r.method)}, ${q(r.url)}, body)` : `req, err := http.NewRequest(${q(r.method)}, ${q(r.url)}, nil)`}\n\tif err != nil {\n\t\tpanic(err)\n\t}\n${hdr.map(([k, v]) => `\treq.Header.Set(${q(k)}, ${q(v)})`).join('\n')}\n\n\tresp, err := http.DefaultClient.Do(req)\n\tif err != nil {\n\t\tpanic(err)\n\t}\n\tdefer resp.Body.Close()\n\tout, _ := io.ReadAll(resp.Body)\n\tfmt.Println(resp.Status)\n\tfmt.Println(string(out))\n}`;
    }
    case 'php': {
      return `<?php\n$ch = curl_init(${phpStr(r.url)});\ncurl_setopt($ch, CURLOPT_RETURNTRANSFER, true);\ncurl_setopt($ch, CURLOPT_CUSTOMREQUEST, ${phpStr(r.method)});\n${hdr.length ? `curl_setopt($ch, CURLOPT_HTTPHEADER, [\n${hdr.map(([k, v]) => `    ${phpStr(`${k}: ${v}`)},`).join('\n')}\n]);\n` : ''}${r.data ? `curl_setopt($ch, CURLOPT_POSTFIELDS, ${phpStr(r.data)});\n` : ''}${r.form.length ? `curl_setopt($ch, CURLOPT_POSTFIELDS, [\n${formParts(r).map((f) => `    ${phpStr(f.k)} => ${f.file ? `new CURLFile(${phpStr(f.v)})` : phpStr(f.v)},`).join('\n')}\n]);\n` : ''}$response = curl_exec($ch);\ncurl_close($ch);\necho $response;`;
    }
    case 'httpie': {
      const parts = ['http', r.form.length ? '-f' : '', r.method === 'GET' && !r.data ? '' : r.method, r.url].filter(Boolean);
      hdr.forEach(([k, v]) => parts.push(`${k}:${v}`)); formParts(r).forEach((f) => parts.push(`${f.k}${f.file ? '@' : '='}${f.v}`));
      let cmd = parts.map((p) => (/[\s'"&|;<>()$`\\]/.test(p) ? `'${p.replace(/'/g, "'\\''")}'` : p)).join(' ');
      if (r.data) cmd = `echo '${r.data.replace(/'/g, "'\\''")}' | ${cmd}`;
      return cmd;
    }
    case 'curl': {
      const parts = [`curl`]; if (r.method !== 'GET') parts.push(`-X ${r.method}`); parts.push(`'${r.url.replace(/'/g, '%27')}'`); r.form.forEach((f) => parts.push(`-F '${f.replace(/'/g, "'\\''")}'`));
      hdr.forEach(([k, v]) => parts.push(`-H '${`${k}: ${v}`.replace(/'/g, "'\\''")}'`));
      if (r.data) parts.push(`--data-raw '${r.data.replace(/'/g, "'\\''")}'`);
      return parts.join(' \\\n  ');
    }
    default: return '';
  }
}

/* ---------- semver ---------- */
const SV = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/;
export function parseSemver(s) {
  const m = String(s).trim().match(SV);
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ? m[4].split('.') : [], build: m[5] ?? '', raw: s.trim().replace(/^v/, '') };
}
export function cmpSemver(a, b) {
  for (const k of ['major', 'minor', 'patch']) if (a[k] !== b[k]) return a[k] > b[k] ? 1 : -1;
  if (!a.pre.length || !b.pre.length) return a.pre.length ? -1 : b.pre.length ? 1 : 0;
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const x = a.pre[i], y = b.pre[i];
    if (x === undefined) return -1; if (y === undefined) return 1;
    const nx = /^\d+$/.test(x), ny = /^\d+$/.test(y);
    if (nx && ny && +x !== +y) return +x > +y ? 1 : -1;
    if (nx !== ny) return nx ? -1 : 1;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}
const svStr = (v) => `${v.major}.${v.minor}.${v.patch}${v.pre.length ? '-' + v.pre.join('.') : ''}`;
export function bumpSemver(v, kind, preid = 'beta') {
  const n = { ...v, pre: [...v.pre] };
  if (kind === 'major') { if (!(n.minor === 0 && n.patch === 0 && n.pre.length)) n.major++; n.minor = 0; n.patch = 0; n.pre = []; }
  else if (kind === 'minor') { if (!(n.patch === 0 && n.pre.length)) n.minor++; n.patch = 0; n.pre = []; }
  else if (kind === 'patch') { if (!n.pre.length) n.patch++; n.pre = []; }
  else if (kind === 'prerelease') { if (n.pre.length && n.pre[0] === preid) { const last = n.pre.length - 1; n.pre[last] = /^\d+$/.test(n.pre[last]) ? String(+n.pre[last] + 1) : n.pre[last]; } else { n.patch++; n.pre = [preid, '0']; } }
  return svStr(n);
}
function desugar(range) {
  const comps = [];
  for (const raw of range.trim().split(/\s+/).filter(Boolean)) {
    const m = raw.match(/^(\^|~|>=|<=|>|<|=)?v?(\d+|x|\*)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?(-[0-9A-Za-z.-]+)?$/);
    if (!m) throw new Error(`Can’t parse range part “${raw}”`);
    const [, op = '', M, mi, p, pre = ''] = m;
    const X = (x) => x === undefined || x === 'x' || x === '*';
    if (X(M)) { comps.push(['>=', '0.0.0']); continue; }
    if (op === '^') {
      const a = +M, b = X(mi) ? 0 : +mi, c = X(p) ? 0 : +p;
      comps.push(['>=', `${a}.${b}.${c}${pre}`]);
      comps.push(['<', a > 0 || X(mi) ? `${a + 1}.0.0-0` : b > 0 || X(p) ? `0.${b + 1}.0-0` : `0.0.${c + 1}-0`]);
    } else if (op === '~') {
      comps.push(['>=', `${M}.${X(mi) ? 0 : mi}.${X(p) ? 0 : p}${pre}`]);
      comps.push(['<', X(mi) ? `${+M + 1}.0.0-0` : `${M}.${+mi + 1}.0-0`]);
    } else if (X(mi) || X(p)) {
      const lo = `${M}.${X(mi) ? 0 : mi}.0`, hi = X(mi) ? `${+M + 1}.0.0-0` : `${M}.${+mi + 1}.0-0`;
      if (op === '' || op === '=') { comps.push(['>=', lo]); comps.push(['<', hi]); }
      else if (op === '>') comps.push(['>=', hi]); else if (op === '>=') comps.push(['>=', lo]);
      else if (op === '<') comps.push(['<', lo]); else comps.push(['<', hi]);
    } else comps.push([op || '=', `${M}.${mi}.${p}${pre}`]);
  }
  return comps;
}
export function satisfies(version, range) {
  const v = parseSemver(version);
  if (!v) throw new Error('Invalid version');
  return range.split('||').some((alt) => {
    const hy = alt.match(/^\s*(\S+)\s+-\s+(\S+)\s*$/);
    const comps = hy ? [['>=', hy[1]], ['<=', hy[2]]] : desugar(alt);
    const ok = comps.every(([op, s]) => {
      const t = parseSemver(s);
      if (!t) throw new Error(`Invalid version in range: ${s}`);
      const c = cmpSemver(v, t);
      return op === '>=' ? c >= 0 : op === '>' ? c > 0 : op === '<' ? c < 0 : op === '<=' ? c <= 0 : c === 0;
    });
    if (!ok || !v.pre.length) return ok;
    // npm rule: a prerelease only matches if the range names a prerelease of the same x.y.z.
    return comps.some(([, s]) => { const t = parseSemver(s); return t.pre.length && t.pre.join('.') !== '0' && t.major === v.major && t.minor === v.minor && t.patch === v.patch; });
  });
}

/* ---------- IP ---------- */
export const ipToInt = (ip) => {
  const p = ip.trim().split('.');
  if (p.length !== 4 || p.some((x) => !/^\d{1,3}$/.test(x) || +x > 255)) throw new Error(`“${ip}” is not a valid IPv4 address`);
  return ((+p[0] << 24) | (+p[1] << 16) | (+p[2] << 8) | +p[3]) >>> 0;
};
export const intToIp = (n) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.');
export const maskOf = (bits) => (bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0);
export function parseCidr(s) {
  const [ip, b] = s.trim().split('/');
  const bits = b === undefined ? 32 : /^\d+$/.test(b.trim()) ? +b : NaN;
  if (!(bits >= 0 && bits <= 32)) throw new Error('The prefix length after / must be 0 to 32.');
  const mask = maskOf(bits), addr = ipToInt(ip), net = (addr & mask) >>> 0;
  return { addr, bits, mask, net, bcast: (net | ~mask) >>> 0, size: 2 ** (32 - bits) };
}
export function rangeToCidrs(a, b) {
  const out = []; let s = a;
  while (s <= b) {
    let bits = 32;
    while (bits > 0) { const m = maskOf(bits - 1); if ((s & m) >>> 0 !== s || ((s | ~m) >>> 0) > b) break; bits--; }
    out.push(`${intToIp(s)}/${bits}`);
    const next = s + 2 ** (32 - bits); if (next > 0xffffffff) break; s = next;
  }
  return out;
}
export function expandIPv6(s) {
  let ip = s.trim().replace(/^\[|\]$/g, '').split('/')[0].split('%')[0];
  const v4 = ip.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) { const n = ipToInt(v4[1]); ip = ip.replace(v4[1], `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`); }
  const halves = ip.split('::');
  if (halves.length > 2) throw new Error('Only one “::” is allowed');
  const h = halves.map((x) => (x ? x.split(':') : []));
  const fill = halves.length === 2 ? 8 - h[0].length - h[1].length : 0;
  const groups = halves.length === 2 ? [...h[0], ...Array(fill).fill('0'), ...h[1]] : h[0];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/i.test(g))) throw new Error('Not a valid IPv6 address');
  return groups.map((g) => g.toLowerCase().padStart(4, '0'));
}
export function compressIPv6(groups) {
  const g = groups.map((x) => x.replace(/^0+(?=.)/, ''));
  let best = [-1, 0], cur = [-1, 0];
  g.forEach((x, i) => { if (x === '0') { if (cur[0] < 0) cur = [i, 0]; cur[1]++; if (cur[1] > best[1]) best = [...cur]; } else cur = [-1, 0]; });
  if (best[1] < 2) return g.join(':');
  return `${g.slice(0, best[0]).join(':')}::${g.slice(best[0] + best[1]).join(':')}`;
}
