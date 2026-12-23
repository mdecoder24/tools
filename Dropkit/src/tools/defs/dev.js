// Transform-engine definitions for developer tools.
import { escHtml, bytesToHex, b64url, b64ToBytes, bytesToB64, toCSV, csvObjects, isPlainNum, randInt, parseJSON, bigNumberNote, friendlyError } from '../../lib/util.js';
import { MORSE } from '../../lib/text.js';
import { HTTP_STATUS, HEADERS, MIME, GIT, GITIGNORE } from '../../lib/refdata.js';
import { mockRows, PRESETS, GENERATORS } from '../../lib/mock.js';
import {
  formatMarkup, minifyHtml, formatCss, minifyCss, jsonPath, jsonToTs, parseCron, cronNext, explainCron, parseCurl, genRequest,
  parseSemver, cmpSemver, bumpSemver, satisfies, ipToInt, intToIp, parseCidr, maskOf, rangeToCidrs, expandIPv6, compressIPv6,
} from '../../lib/code.js';

const enc = new TextEncoder();
const dec = (b) => new TextDecoder('utf-8', { fatal: true }).decode(b);
const JSON_SAMPLE = '{"store":{"name":"Krudex","open":true,"book":[{"title":"Dune","price":9.99,"tags":["sci-fi"]},{"title":"Emma","price":5.5,"author":null}]}}';
const indentOpt = { k: 'indent', type: 'select', label: 'Indent', options: [['2', '2 spaces'], ['4', '4 spaces'], ['\t', 'Tab']] };
const ind = (o) => (o.indent === '\t' ? '\t' : ' '.repeat(+o.indent || 2));
const bytesOf = (s, sep) => s.replace(/0x/gi, '').split(sep ?? /[\s,:]+/).filter(Boolean);
const twoWay = (encode, decodeFn, sample, labels = ['Encode', 'Decode']) => ({
  sample,
  opts: [{ k: 'dir', type: 'select', label: 'Direction', options: [['enc', labels[0]], ['dec', labels[1]]] }],
  fn: (s, o) => ({ text: o.dir === 'enc' ? encode(s, o) : decodeFn(s, o) }),
});
/** Browser parsererror element → short message (drops Chrome's "This page contains…" boilerplate). */
const xmlError = (err) => `Not well-formed: ${(err.querySelector('div')?.textContent ?? err.textContent)
  .replace(/This page contains the following errors:|Below is a rendering of the page up to the first error\.?/g, '').replace(/^\s*error\s+/i, '').replace(/\s+/g, ' ').trim()}`;
const reqForm = [
  { k: 'method', type: 'select', label: 'Method', options: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], tabs: 5 },
  { k: 'url', label: 'URL', def: 'https://api.example.com/v1/items', mono: true },
  { k: 'headers', type: 'textarea', label: 'Headers (one per line, Key: Value)', def: 'Accept: application/json\nAuthorization: Bearer YOUR_TOKEN', rows: 3 },
  { k: 'body', type: 'textarea', label: 'Body', def: '{"name": "Widget", "qty": 2}', rows: 4, show: (v) => v.method !== 'GET' },
];
const reqFrom = (o) => {
  const headers = {};
  o.headers.split('\n').forEach((l) => { const i = l.indexOf(':'); if (i > 0) headers[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
  const r = { method: o.method, url: o.url, headers, data: o.method !== 'GET' && o.body ? o.body : null, form: [] };
  if (r.data && !Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) { try { JSON.parse(r.data); headers['Content-Type'] = 'application/json'; } catch { headers['Content-Type'] = 'text/plain'; } }
  return r;
};
const genDef = (lang) => ({ in: 'none', opts: reqForm, fn: (_, o) => ({ text: genRequest(reqFrom(o), lang) }) });

/* ---------- JWT ---------- */
function decodeJwt(t) {
  const parts = t.trim().split('.');
  if (parts.length < 2) throw new Error('A JWT has three dot-separated parts.');
  const j = (p) => { try { return JSON.parse(dec(b64ToBytes(p))); } catch { throw new Error('That isn’t a readable JWT. Check that you copied the whole token.'); } };
  return { header: j(parts[0]), payload: j(parts[1]), sig: parts[2] ?? '', parts };
}
const fmtTime = (s) => (typeof s === 'number' && Math.abs(s) < 8e12 ? `${new Date(s * 1000).toISOString()} (${s})` : s);
function jwtRows(d) {
  const now = Date.now() / 1000, p = d.payload;
  const rows = [['Algorithm', d.header.alg], ['Type', d.header.typ]];
  if (p.iss) rows.push(['Issuer (iss)', p.iss]); if (p.sub) rows.push(['Subject (sub)', p.sub]); if (p.aud) rows.push(['Audience (aud)', [].concat(p.aud).join(', ')]);
  if (p.iat) rows.push(['Issued at (iat)', fmtTime(p.iat)]); if (p.nbf) rows.push(['Not before (nbf)', fmtTime(p.nbf)]);
  if (p.exp) rows.push(['Expires (exp)', fmtTime(p.exp)], ['Status', p.exp < now ? `Expired ${Math.round((now - p.exp) / 60)} min ago` : `Valid for ${Math.round((p.exp - now) / 60)} more min`]);
  else rows.push(['Status', 'No expiry claim']);
  return rows;
}
const HS = { HS256: 'SHA-256', HS384: 'SHA-384', HS512: 'SHA-512' };
async function hmacSign(alg, secret, data) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: HS[alg] }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}
const pem = (label, buf) => `-----BEGIN ${label}-----\n${bytesToB64(buf).match(/.{1,64}/g).join('\n')}\n-----END ${label}-----`;
const ASYM = {
  RS256: { gen: { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, sign: { name: 'RSASSA-PKCS1-v1_5' } },
  PS256: { gen: { name: 'RSA-PSS', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, sign: { name: 'RSA-PSS', saltLength: 32 } },
  ES256: { gen: { name: 'ECDSA', namedCurve: 'P-256' }, sign: { name: 'ECDSA', hash: 'SHA-256' } },
  EdDSA: { gen: { name: 'Ed25519' }, sign: { name: 'Ed25519' } },
};

/* ---------- user agent ---------- */
function parseUA(ua) {
  const m = (re) => ua.match(re);
  let browser = 'Unknown', engine = 'Unknown', os = 'Unknown', device = 'Desktop';
  const b = [[/Edg(?:e|A|iOS)?\/([\d.]+)/, 'Edge'], [/OPR\/([\d.]+)/, 'Opera'], [/SamsungBrowser\/([\d.]+)/, 'Samsung Internet'], [/Firefox\/([\d.]+)/, 'Firefox'], [/FxiOS\/([\d.]+)/, 'Firefox'], [/CriOS\/([\d.]+)/, 'Chrome'], [/Chrome\/([\d.]+)/, 'Chrome'], [/Version\/([\d.]+).*Safari/, 'Safari'], [/MSIE ([\d.]+)|Trident.*rv:([\d.]+)/, 'Internet Explorer']];
  for (const [re, n] of b) { const x = m(re); if (x) { browser = `${n} ${x[1] ?? x[2]}`; break; } }
  if (/bot|crawl|spider|slurp/i.test(ua)) { device = 'Bot'; const x = m(/(\w*bot\w*)\/?([\d.]*)/i); if (x) browser = x[0]; }
  engine = /Gecko\/\d/.test(ua) && /Firefox/.test(ua) ? 'Gecko' : /AppleWebKit/.test(ua) ? (/Chrome|Edg|OPR/.test(ua) ? 'Blink' : 'WebKit') : /Trident/.test(ua) ? 'Trident' : engine;
  const o = [[/Windows NT 10/, 'Windows 10/11'], [/Windows NT 6.3/, 'Windows 8.1'], [/Windows NT 6.1/, 'Windows 7'], [/iPhone OS ([\d_]+)/, 'iOS'], [/iPad.*OS ([\d_]+)/, 'iPadOS'], [/Android ([\d.]+)/, 'Android'], [/Mac OS X ([\d_]+)/, 'macOS'], [/CrOS/, 'ChromeOS'], [/Linux/, 'Linux']];
  for (const [re, n] of o) { const x = m(re); if (x) { os = x[1] ? `${n} ${x[1].replace(/_/g, '.')}` : n; break; } }
  if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) device = 'Tablet';
  else if (/Mobi|iPhone|Android/.test(ua)) device = 'Mobile';
  const model = m(/Android [\d.]+; ([^;)]+)/)?.[1] ?? (/iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : '');
  return [['Browser', browser], ['Engine', engine], ['Operating system', os], ['Device type', device], ['Device model', model || '—']];
}

/* ---------- base32 ---------- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Encode(bytes, pad = true) {
  let bits = 0, val = 0, out = '';
  for (const b of bytes) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits) out += B32[(val << (5 - bits)) & 31];
  if (pad) while (out.length % 8) out += '=';
  return out;
}
export function base32Decode(s) {
  const clean = s.toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0, val = 0; const out = [];
  for (const c of clean) { const i = B32.indexOf(c); if (i < 0) throw new Error(`“${c}” is not a Base32 character`); val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return new Uint8Array(out);
}

/* ---------- SQL ---------- */
const sqlVal = (v, dialect) => {
  if (v === null || v === undefined || v === '') return 'NULL';
  if (typeof v === 'boolean') return dialect === 'sqlserver' || dialect === 'mysql' ? (v ? '1' : '0') : v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number' || isPlainNum(v)) return String(v);
  if (typeof v === 'object') return `'${JSON.stringify(v).replace(/'/g, "''")}'`;
  return `'${String(v).replace(/'/g, "''")}'`;
};
const qi = (n, d) => (d === 'mysql' ? `\`${n.replace(/`/g, '``')}\`` : d === 'sqlserver' ? `[${n.replace(/]/g, ']]')}]` : `"${n.replace(/"/g, '""')}"`);
function inserts(rows, cols, o) {
  const t = qi(o.table || 'my_table', o.dialect);
  const colList = cols.map((c) => qi(c, o.dialect)).join(', ');
  const out = [];
  if (o.create) {
    const type = (c) => { const vals = rows.map((r) => r[c]).filter((v) => v !== '' && v != null); if (vals.length && vals.every((v) => /^-?\d+$/.test(String(v)) && isPlainNum(String(v)))) return vals.some((v) => Math.abs(+v) > 2147483647) ? 'BIGINT' : 'INTEGER'; if (vals.length && vals.every((v) => isPlainNum(String(v)))) return o.dialect === 'mysql' ? 'DOUBLE' : 'NUMERIC'; if (vals.length && vals.every((v) => typeof v === 'boolean')) return o.dialect === 'sqlserver' ? 'BIT' : 'BOOLEAN'; return o.dialect === 'sqlserver' ? 'NVARCHAR(255)' : 'TEXT'; };
    out.push(`CREATE TABLE ${t} (\n${cols.map((c) => `  ${qi(c, o.dialect)} ${type(c)}`).join(',\n')}\n);\n`);
  }
  const batch = Math.max(1, +o.batch || 1);
  for (let i = 0; i < rows.length; i += batch) {
    const chunk = rows.slice(i, i + batch).map((r) => `(${cols.map((c) => sqlVal(r[c], o.dialect)).join(', ')})`);
    out.push(`INSERT INTO ${t} (${colList}) VALUES\n  ${chunk.join(',\n  ')};`);
  }
  return out.join('\n');
}
const sqlOpts = [{ k: 'table', label: 'Table name', def: 'my_table' }, { k: 'dialect', type: 'select', label: 'Dialect', options: [['postgres', 'PostgreSQL'], ['mysql', 'MySQL'], ['sqlite', 'SQLite'], ['sqlserver', 'SQL Server']] },
  { k: 'batch', type: 'number', label: 'Rows per INSERT', def: 100 }, { k: 'create', type: 'check', label: 'Include CREATE TABLE', def: true }];

/* ---------- JSON helpers ---------- */
const sortKeys = (x) => (Array.isArray(x) ? x.map(sortKeys) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sortKeys(x[k])])) : x);
function flatten(o, sep = '.', pre = '', out = {}) {
  if (o && typeof o === 'object' && Object.keys(o).length) Object.entries(o).forEach(([k, v]) => flatten(v, sep, pre ? `${pre}${sep}${k}` : k, out));
  else out[pre] = o;
  return out;
}
function unflatten(o, sep = '.') {
  const r = {};
  for (const [path, v] of Object.entries(o)) {
    const keys = path.split(sep); let cur = r; if (keys.some((k) => k === '__proto__' || k === 'constructor' || k === 'prototype')) throw new Error(`“${path}” can’t be used as a key.`);
    keys.forEach((k, i) => { if (i === keys.length - 1) cur[k] = v; else { if (cur[k] === null || typeof cur[k] !== 'object') { if (k in cur) throw new Error(`“${path}” clashes with another key: ${keys.slice(0, i + 1).join(sep)} is already a value.`); cur[k] = /^\d+$/.test(keys[i + 1]) ? [] : {}; } cur = cur[k]; } });
  }
  return r;
}

const REGEXES = [
  ['Email', String.raw`^[\w.+-]+@[\w-]+(\.[\w-]+)+$`], ['URL (http/https)', String.raw`^https?:\/\/[^\s/$.?#].[^\s]*$`], ['Domain name', String.raw`^(?!-)[A-Za-z0-9-]{1,63}(?<!-)(\.[A-Za-z]{2,})+$`],
  ['IPv4 address', String.raw`^((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$`], ['IPv6 address (simple)', String.raw`^([0-9a-fA-F]{0,4}:){2,7}[0-9a-fA-F]{0,4}$`],
  ['Date YYYY-MM-DD', String.raw`^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$`], ['Time HH:MM (24h)', String.raw`^([01]\d|2[0-3]):[0-5]\d$`], ['ISO 8601 date-time', String.raw`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$`],
  ['Hex color', String.raw`^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$`], ['UUID', String.raw`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$`],
  ['Slug', String.raw`^[a-z0-9]+(?:-[a-z0-9]+)*$`], ['Username (3-16)', String.raw`^[a-zA-Z0-9_]{3,16}$`], ['Strong password (8+, upper, lower, digit, symbol)', String.raw`^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^\w\s]).{8,}$`],
  ['US phone', String.raw`^\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}$`], ['E.164 phone', String.raw`^\+[1-9]\d{6,14}$`], ['US ZIP code', String.raw`^\d{5}(-\d{4})?$`], ['UK postcode', String.raw`^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$`],
  ['Credit card (digits only)', String.raw`^\d{13,19}$`], ['Integer', String.raw`^-?\d+$`], ['Decimal number', String.raw`^-?\d+(\.\d+)?$`], ['Semver', String.raw`^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$`],
  ['HTML tag', String.raw`<\/?[a-zA-Z][^>]*>`], ['Whitespace at line ends', String.raw`[ \t]+$`], ['Duplicate words', String.raw`\b(\w+)\s+\1\b`], ['Hashtag', String.raw`#[\p{L}\p{N}_]+`],
  ['MAC address', String.raw`^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$`], ['Base64', String.raw`^[A-Za-z0-9+/]+={0,2}$`], ['JWT', String.raw`^[\w-]+\.[\w-]+\.[\w-]*$`],
];

const CHMOD = ['r', 'w', 'x'];

export const defs = {
  'jwt-decoder': {
    sample: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkFkYSBMb3ZlbGFjZSIsImlhdCI6MTcwMDAwMDAwMCwiZXhwIjo0MTAyNDQ0ODAwfQ.' + 'kq0dGq1bK9C1mH6P0cY4u8dXz8n0eE3jQ0b1ZrF0YxA',
    layout: 'stack', inHeight: 110,
    opts: [{ k: 'secret', label: 'HMAC secret to verify (optional)', def: '' }],
    fn: async (s, o) => {
      const d = decodeJwt(s);
      const rows = jwtRows(d);
      if (o.secret && HS[d.header.alg]) rows.push(['Signature', (await hmacSign(d.header.alg, o.secret, `${d.parts[0]}.${d.parts[1]}`)) === d.sig ? '✓ Valid for this secret' : '✗ Does not match this secret']);
      else if (o.secret) rows.push(['Signature', `Can’t verify ${d.header.alg} with a shared secret`]);
      return { rows, text: `// Header\n${JSON.stringify(d.header, null, 2)}\n\n// Payload\n${JSON.stringify(d.payload, null, 2)}`, label: 'Decoded' };
    },
  },
  'jwt-inspect': null, // filled below
  'jwt-generator': {
    in: 'none', live: false, button: 'Sign token',
    opts: [{ k: 'alg', type: 'select', label: 'Algorithm', options: ['HS256', 'HS384', 'HS512', 'RS256', 'PS256', 'ES256', 'EdDSA'], dropdown: true },
      { k: 'secret', label: 'Secret (HS*)', def: 'change-me', show: (v) => v.alg.startsWith('HS') },
      { k: 'key', type: 'textarea', label: 'Private key PEM (PKCS#8). Leave empty to generate a new key pair.', rows: 4, show: (v) => !v.alg.startsWith('HS') },
      { k: 'payload', type: 'textarea', label: 'Payload (JSON)', def: '{\n  "sub": "user_123",\n  "name": "Ada",\n  "role": "admin"\n}', rows: 6, wide: true },
      { k: 'exp', type: 'number', label: 'Expires in (minutes, 0 = none)', def: 60 }, { k: 'iat', type: 'check', label: 'Add iat', def: true }],
    fn: async (_, o) => {
      const payload = parseJSON(o.payload);
      const now = Math.floor(Date.now() / 1000);
      if (o.iat) payload.iat = now; if (+o.exp > 0) payload.exp = now + o.exp * 60;
      const header = { alg: o.alg, typ: 'JWT' };
      const data = `${b64url(enc.encode(JSON.stringify(header)))}.${b64url(enc.encode(JSON.stringify(payload)))}`;
      if (HS[o.alg] && !o.secret) return { error: 'Enter a secret to sign with.' };
      if (HS[o.alg]) return { big: ['JWT', `${data}.${await hmacSign(o.alg, o.secret, data)}`] };
      const a = ASYM[o.alg]; let priv, pubPem = '';
      if (o.key.trim()) {
        if (/BEGIN (RSA|EC) PRIVATE KEY/.test(o.key)) throw new Error('This is a PKCS#1/SEC1 key. Convert it to PKCS#8 first: openssl pkcs8 -topk8 -nocrypt -in key.pem');
        try {
          const der = b64ToBytes(o.key.replace(/-----[^-]+-----/g, '').replace(/\s/g, ''));
          priv = await crypto.subtle.importKey('pkcs8', der, a.gen, false, ['sign']);
        } catch { throw new Error(`That private key could not be read for ${o.alg}. Paste a PKCS#8 PEM (-----BEGIN PRIVATE KEY-----) of the matching type (${o.alg === 'EdDSA' ? 'Ed25519' : o.alg === 'ES256' ? 'EC P-256' : 'RSA'}), or leave it empty to generate one.`); }
      } else {
        const kp = await crypto.subtle.generateKey(a.gen, true, ['sign', 'verify']);
        priv = kp.privateKey;
        pubPem = pem('PUBLIC KEY', await crypto.subtle.exportKey('spki', kp.publicKey));
        pubPem += '\n\n' + pem('PRIVATE KEY', await crypto.subtle.exportKey('pkcs8', kp.privateKey));
      }
      const sig = await crypto.subtle.sign(a.sign, priv, enc.encode(data));
      return { big: ['JWT', `${data}.${b64url(sig)}`], ...(pubPem ? { text: pubPem, label: 'Generated key pair (keep the private key secret)' } : {}) };
    },
  },
  'mock-data-generator': {
    in: 'none', regen: true,
    opts: [{ k: 'preset', type: 'select', label: 'Dataset', options: [['users', 'Users'], ['orders', 'Orders'], ['products', 'Products'], ['companies', 'Companies']] },
      { k: 'n', type: 'number', label: 'Rows', def: 10 }, { k: 'fmt', type: 'select', label: 'Format', options: [['json', 'JSON'], ['csv', 'CSV'], ['sql', 'SQL'], ['ts', 'TypeScript']] }],
    fn: (_, o) => {
      const rows = mockRows(PRESETS[o.preset], Math.min(10000, Math.max(1, +o.n || 1)));
      const cols = Object.keys(rows[0]);
      if (o.fmt === 'csv') return { text: toCSV([cols, ...rows.map((r) => cols.map((c) => r[c]))]), downloadName: `${o.preset}.csv` };
      if (o.fmt === 'sql') return { text: inserts(rows, cols, { table: o.preset, dialect: 'postgres', batch: 100, create: true }), downloadName: `${o.preset}.sql` };
      if (o.fmt === 'ts') return { text: `${jsonToTs(rows[0], o.preset.replace(/s$/, ''))}\n\nexport const ${o.preset}: ${o.preset[0].toUpperCase() + o.preset.slice(1).replace(/s$/, '')}[] = ${JSON.stringify(rows, null, 2)};`, downloadName: `${o.preset}.ts` };
      return { text: JSON.stringify(rows, null, 2), downloadName: `${o.preset}.json` };
    },
  },
  'mock-json': {
    in: 'none', regen: true,
    opts: [{ k: 'schema', type: 'textarea', label: 'Schema (field:type, comma or newline separated)', def: 'id:id, name:fullName, email:email, age:int, active:boolean, joined:date', wide: true },
      { k: 'n', type: 'number', label: 'Records', def: 5 }],
    fn: (_, o) => ({ text: JSON.stringify(mockRows(o.schema, Math.min(10000, Math.max(1, +o.n || 1))), null, 2), downloadName: 'mock.json', note: `Types: ${Object.keys(GENERATORS).join(', ')}` }),
  },
  'mock-csv': {
    in: 'none', regen: true,
    opts: [{ k: 'schema', type: 'textarea', label: 'Schema (field:type)', def: 'id:id, name:fullName, city:city, product:product, price:price, ordered:date', wide: true },
      { k: 'n', type: 'number', label: 'Rows', def: 20 }],
    fn: (_, o) => { const rows = mockRows(o.schema, Math.min(50000, Math.max(1, +o.n || 1))); const c = Object.keys(rows[0]);
      return { text: toCSV([c, ...rows.map((r) => c.map((k) => r[k]))]), downloadName: 'mock.csv', note: `Types: ${Object.keys(GENERATORS).join(', ')}` }; },
  },
  'url-cleaner': {
    sample: 'https://shop.example.com/item/42?utm_source=newsletter&utm_medium=email&fbclid=IwAR123&color=red&gclid=abc&ref=home&mc_eid=9',
    opts: [{ k: 'all', type: 'check', label: 'Also remove ref, source and similar params' }, { k: 'hash', type: 'check', label: 'Remove #fragment' }],
    fn: (s, o) => {
      const TRACK = /^(utm_\w+|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|mc_eid|mc_cid|igshid|yclid|_ga|_gl|_hsenc|_hsmi|mkt_tok|oly_\w+|vero_\w+|twclid|ttclid|li_fat_id|s_cid|spm|scid)$/i;
      const EXTRA = /^(ref|ref_src|ref_url|source|src|cmpid|campaign|share|si|feature)$/i;
      const out = s.split(/\s+/).filter(Boolean).map((u) => {
        try { const url = new URL(u); [...url.searchParams.keys()].forEach((k) => { if (TRACK.test(k) || (o.all && EXTRA.test(k))) url.searchParams.delete(k); }); if (o.hash) url.hash = ''; return url.toString().replace(/\?$/, ''); }
        catch { return u; }
      });
      return { text: out.join('\n') };
    },
  },
  'utm-cleaner': { sample: 'https://example.com/page?utm_source=x&utm_medium=y&utm_campaign=z&id=7', fn: (s) => ({ text: s.split(/\s+/).filter(Boolean).map((u) => { try { const url = new URL(u); [...url.searchParams.keys()].filter((k) => /^utm_/i.test(k)).forEach((k) => url.searchParams.delete(k)); return url.toString().replace(/\?$/, ''); } catch { return u; } }).join('\n') }) },
  'utm-builder': {
    in: 'none',
    opts: [{ k: 'url', label: 'Website URL', def: 'https://example.com/landing', wide: true }, { k: 'source', label: 'utm_source *', def: 'newsletter' }, { k: 'medium', label: 'utm_medium *', def: 'email' },
      { k: 'campaign', label: 'utm_campaign *', def: 'spring_sale' }, { k: 'term', label: 'utm_term' }, { k: 'content', label: 'utm_content' }, { k: 'id', label: 'utm_id' }],
    fn: (_, o) => { let u; try { u = new URL(o.url); } catch { return { error: 'Enter a full URL including https://' }; }
      for (const k of ['source', 'medium', 'campaign', 'term', 'content', 'id']) if (o[k]) u.searchParams.set(`utm_${k}`, o[k].trim().replace(/\s+/g, '_'));
      return { big: ['Campaign URL', u.toString()] }; },
  },
  'regex-library': {
    in: 'none', opts: [{ k: 'q', label: 'Filter', placeholder: 'email, date, phone…' }, { k: 'test', label: 'Test string (optional)', placeholder: 'ada@example.com' }],
    fn: (_, o) => ({ table: { head: ['Pattern', 'Regex', ...(o.test ? ['Matches test?'] : [])], rows: REGEXES.filter(([n]) => !o.q || n.toLowerCase().includes(o.q.toLowerCase())).map(([n, r]) => [n, r, ...(o.test ? [(() => { try { return new RegExp(r, 'u').test(o.test) ? '✓' : '✗'; } catch { return '?'; } })()] : [])]) } }),
  },
  'html-entities': {
    sample: '<a href="x">Tom & Jerry’s “café”</a> © 2026',
    opts: [{ k: 'mode', type: 'select', label: 'Escape', options: [['basic', 'Only & < > " \''], ['nonascii', 'Also non-ASCII (named/numeric)'], ['all', 'Every character (numeric)']] }],
    fn: (s, o) => {
      if (o.mode === 'basic') return { text: escHtml(s) };
      const NAMED = { '©': 'copy', '®': 'reg', '™': 'trade', ' ': 'nbsp', '€': 'euro', '£': 'pound', '¥': 'yen', '—': 'mdash', '–': 'ndash', '…': 'hellip', '“': 'ldquo', '”': 'rdquo', '‘': 'lsquo', '’': 'rsquo', '°': 'deg', '×': 'times', '÷': 'divide' };
      return { text: [...s].map((c) => { const cp = c.codePointAt(0); if (o.mode === 'all' && /[^\s]/.test(c)) return `&#${cp};`; if ('&<>"\''.includes(c)) return escHtml(c); if (cp > 127) return NAMED[c] ? `&${NAMED[c]};` : `&#x${cp.toString(16).toUpperCase()};`; return c; }).join('') };
    },
  },
  'html-decode': { sample: '&lt;p&gt;Tom &amp; Jerry&#39;s &ldquo;caf&eacute;&rdquo; &#x1F600;&lt;/p&gt;', fn: (s) => { const t = document.createElement('textarea'); t.innerHTML = s; return { text: t.value }; } },
  'nanoid-generator': {
    in: 'none', regen: true,
    opts: [{ k: 'size', type: 'number', label: 'Length', def: 21 }, { k: 'n', type: 'number', label: 'How many', def: 10 },
      { k: 'alpha', type: 'select', label: 'Alphabet', options: [['url', 'URL-safe (A-Za-z0-9_-)'], ['alnum', 'Alphanumeric'], ['lower', 'Lowercase + digits'], ['hex', 'Hex'], ['num', 'Numbers'], ['nolook', 'No look-alikes'], ['custom', 'Custom']], dropdown: true },
      { k: 'custom', label: 'Custom alphabet', def: 'abcdef123456', show: (v) => v.alpha === 'custom' }],
    fn: (_, o) => {
      const A = { url: 'useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict', alnum: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', lower: 'abcdefghijklmnopqrstuvwxyz0123456789', hex: '0123456789abcdef', num: '0123456789', nolook: '346789ABCDEFGHJKLMNPQRTUVWXYabcdefghijkmnpqrtwxyz' }[o.alpha] ?? [...new Set(o.custom)].join('');
      if (A.length < 2) return { error: 'The alphabet needs at least 2 characters.' };
      const len = Math.min(256, Math.max(1, +o.size || 21));
      const list = Array.from({ length: Math.min(1000, Math.max(1, +o.n || 1)) }, () => Array.from({ length: len }, () => A[randInt(A.length)]).join(''));
      return { list, listTitle: `${list.length} IDs · ~${Math.round(len * Math.log2(A.length))} bits each` };
    },
  },
  'sql-formatter': {
    sample: "select u.id, u.name, count(o.id) as orders from users u left join orders o on o.user_id = u.id where u.active = true and o.created_at > '2025-01-01' group by u.id, u.name having count(o.id) > 3 order by orders desc limit 10;",
    opts: [{ k: 'lang', type: 'select', label: 'Dialect', options: [['sql', 'Standard SQL'], ['postgresql', 'PostgreSQL'], ['mysql', 'MySQL'], ['sqlite', 'SQLite'], ['tsql', 'SQL Server'], ['bigquery', 'BigQuery'], ['snowflake', 'Snowflake'], ['plsql', 'Oracle PL/SQL']], dropdown: true },
      { k: 'case', type: 'select', label: 'Keywords', options: [['upper', 'UPPER'], ['lower', 'lower'], ['preserve', 'Keep']] }, indentOpt],
    fn: async (s, o) => { const { format } = await import('sql-formatter'); return { text: format(s, { language: o.lang, keywordCase: o.case, tabWidth: o.indent === '\t' ? 2 : +o.indent, useTabs: o.indent === '\t' }) }; },
  },
  'sql-minifier': {
    sample: "-- top users\nSELECT id,\n       name\nFROM users /* active only */\nWHERE active = TRUE\n  AND name <> 'a  b';",
    fn: (s) => {
      const parts = s.match(/'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/|[^'"/-]+|[/-]/g) ?? [];
      const body = parts.map((p) => (p.startsWith('--') || p.startsWith('/*') ? ' ' : p)); const keep = [];
      const r = body.map((p) => (/^['"]/.test(p) ? `\u0000${keep.push(p) - 1}\u0000` : p)).join('').replace(/\s+/g, ' ').replace(/\s*([(),;=<>])\s*/g, '$1').trim();
      return { text: r.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i]) }; // quoted text is never touched
    },
  },
  'yaml-formatter': {
    sample: 'name:   Krudex\nfeatures: [fast,  private]\nnested:\n    a: 1\n    b: {c: true}',
    opts: [{ k: 'out', type: 'select', label: 'Output', options: [['yaml', 'Formatted YAML'], ['json', 'JSON']] }, indentOpt],
    fn: async (s, o) => { const yaml = await import('js-yaml'); let docs; try { docs = yaml.loadAll(s); } catch (e) { return { error: `YAML error: ${e.message}` }; }
      const v = docs.length === 1 ? docs[0] : docs;
      return { text: o.out === 'json' ? JSON.stringify(v, null, ind(o)) : docs.map((d) => yaml.dump(d, { indent: o.indent === '\t' ? 2 : +o.indent, lineWidth: 100 })).join('---\n'), note: '✓ Valid YAML', noteKind: 'ok' }; },
  },
  'yaml-json': {
    sample: 'server:\n  port: 8080\n  hosts:\n    - a.example.com\n    - b.example.com\ndebug: false',
    opts: [{ k: 'dir', type: 'select', label: 'Direction', options: [['y2j', 'YAML → JSON'], ['j2y', 'JSON → YAML']] }],
    fn: async (s, o) => { const yaml = await import('js-yaml');
      try { return { text: o.dir === 'y2j' ? JSON.stringify(yaml.load(s), null, 2) : yaml.dump(parseJSON(s), { lineWidth: 100 }) }; } catch (e) { return { error: e.message }; } },
  },
  'xml-formatter': {
    sample: '<?xml version="1.0"?><catalog><book id="1"><title>Dune</title><price currency="USD">9.99</price></book><book id="2"><title>Emma</title><!-- classic --></book></catalog>',
    opts: [{ k: 'mode', type: 'select', label: 'Mode', options: [['pretty', 'Pretty-print'], ['min', 'Minify']] }, indentOpt],
    fn: (s, o) => {
      const doc = new DOMParser().parseFromString(s, 'application/xml'); const err = doc.querySelector('parsererror');
      if (err) return { error: xmlError(err) };
      return { text: o.mode === 'min' ? s.replace(/>\s+</g, '><').replace(/<!--[\s\S]*?-->/g, '').trim() : formatMarkup(s, { indent: ind(o), xml: true }) };
    },
  },
  'xml-validator': {
    sample: '<root><item>One</item><item>Two</root>', layout: 'stack',
    fn: (s) => { const doc = new DOMParser().parseFromString(s, 'application/xml'); const err = doc.querySelector('parsererror');
      if (err) return { error: xmlError(err) };
      let n = 0; const walk = (e) => { n++; [...e.children].forEach(walk); }; walk(doc.documentElement);
      return { note: '✓ Well-formed XML', noteKind: 'ok', rows: [['Root element', doc.documentElement.nodeName], ['Elements', n], ['Namespace', doc.documentElement.namespaceURI ?? 'none']] }; },
  },
  'cron-helper': {
    sample: '*/15 9-17 * * mon-fri', layout: 'stack', inHeight: 60, inLabel: 'Cron expression (or @daily, @hourly…)',
    opts: [{ k: 'n', type: 'number', label: 'Next runs to show', def: 10 }],
    fn: (s, o) => { const c = parseCron(s.trim()); const next = cronNext(c, new Date(), Math.min(100, +o.n || 10));
      return { big: ['Meaning', explainCron(s.trim())], table: { head: ['#', 'Next run (local time)', 'In'], rows: next.map((d, i) => [i + 1, d.toLocaleString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }), relIn(d)]) },
        rows: [['Minute', c.fields[0]], ['Hour', c.fields[1]], ['Day of month', c.fields[2]], ['Month', c.fields[3]], ['Day of week', c.fields[4]]] }; },
  },
  'http-status': {
    in: 'none', opts: [{ k: 'q', label: 'Search code or text', placeholder: '404, redirect, rate…' }],
    fn: (_, o) => ({ table: { head: ['Code', 'Name', 'Meaning'], rows: HTTP_STATUS.filter((r) => !o.q || r.join(' ').toLowerCase().includes(o.q.toLowerCase())) } }),
  },
  'http-headers-reference': {
    in: 'none', opts: [{ k: 'q', label: 'Search', placeholder: 'cache, cors, cookie…' }, { k: 'dir', type: 'select', label: 'Direction', options: [['all', 'All'], ['Request', 'Request'], ['Response', 'Response']] }],
    fn: (_, o) => ({ table: { head: ['Header', 'Used in', 'What it does'], rows: HEADERS.filter((r) => (o.dir === 'all' || r[1] === o.dir || r[1] === 'Both') && (!o.q || r.join(' ').toLowerCase().includes(o.q.toLowerCase()))) } }),
  },
  'mime-lookup': {
    in: 'none', opts: [{ k: 'q', label: 'Extension or MIME type', def: 'webp' }],
    fn: (_, o) => { const s = o.q.trim().toLowerCase().replace(/^\./, ''); const rows = Object.entries(MIME).filter(([e, m]) => !s || e === s || m.includes(s) || e.includes(s)).map(([e, m]) => [`.${e}`, m]);
      return { table: { head: ['Extension', 'MIME type'], rows }, note: rows.length ? null : 'No match: unknown types are usually served as application/octet-stream.' }; },
  },
  'user-agent': { sample: navigatorUA(), layout: 'stack', inHeight: 80, fn: (s) => ({ rows: parseUA(s) }) },
  'browser-info': {
    in: 'none',
    fn: () => {
      const n = navigator, s = screen, f = (b) => (b ? 'Yes' : 'No');
      const canvas = document.createElement('canvas'); const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
      return { rows: [['User agent', n.userAgent], ['Browser', parseUA(n.userAgent)[0][1]], ['OS', parseUA(n.userAgent)[2][1]], ['Language', `${n.language} (${(n.languages ?? []).join(', ')})`],
        ['Time zone', Intl.DateTimeFormat().resolvedOptions().timeZone], ['Screen', `${s.width}×${s.height} @ ${devicePixelRatio}x`], ['Window', `${innerWidth}×${innerHeight}`], ['Color depth', `${s.colorDepth}-bit`],
        ['Color scheme', matchMedia('(prefers-color-scheme: dark)').matches ? 'Dark' : 'Light'], ['Reduced motion', f(matchMedia('(prefers-reduced-motion: reduce)').matches)], ['Touch points', n.maxTouchPoints],
        ['CPU threads', n.hardwareConcurrency ?? '—'], ['Device memory', n.deviceMemory ? `${n.deviceMemory} GB+` : '—'], ['Online', f(n.onLine)], ['Cookies enabled', f(n.cookieEnabled)],
        ['GPU', dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl ? 'WebGL available' : 'No WebGL'], ['WebGPU', f('gpu' in n)], ['WebAssembly', f(typeof WebAssembly === 'object')],
        ['Service workers', f('serviceWorker' in n)], ['Clipboard API', f(!!n.clipboard)], ['Web Share', f(!!n.share)], ['Bluetooth', f('bluetooth' in n)], ['WebUSB', f('usb' in n)], ['MediaRecorder', f(typeof MediaRecorder !== 'undefined')],
        ['Secure context', f(isSecureContext)], ['Connection', n.connection ? `${n.connection.effectiveType}, ~${n.connection.downlink} Mb/s` : '—']] };
    },
  },
  'hex-encoder': {
    sample: 'Hello, 世界', opts: [{ k: 'sep', type: 'select', label: 'Separator', options: [[' ', 'Space'], ['', 'None'], [':', 'Colon'], ['0x', '0x prefix']] }, { k: 'upper', type: 'check', label: 'Uppercase' }],
    fn: (s, o) => { let h = [...enc.encode(s)].map((b) => b.toString(16).padStart(2, '0')); if (o.upper) h = h.map((x) => x.toUpperCase()); return { text: o.sep === '0x' ? h.map((x) => '0x' + x).join(' ') : h.join(o.sep) }; },
  },
  'hex-decoder': {
    sample: '48 65 6c 6c 6f 2c 20 e4 b8 96 e7 95 8c',
    fn: (s) => { let h = s.replace(/0x/gi, '').replace(/[^0-9a-f]/gi, ''); if (h.length % 2) return { error: 'Odd number of hex digits.' };
      const b = new Uint8Array(h.match(/../g)?.map((x) => parseInt(x, 16)) ?? []); try { return { text: dec(b) }; } catch { return { text: new TextDecoder('latin1').decode(b), label: 'Not valid UTF-8, shown as Latin-1' }; } },
  },
  'binary-converter': twoWay((s) => [...enc.encode(s)].map((b) => b.toString(2).padStart(8, '0')).join(' '), (s) => { const b = bytesOf(s.replace(/[^01\s]/g, ' ')).map((x) => parseInt(x, 2)); return dec(new Uint8Array(b)); }, 'Hi!', ['Text → binary', 'Binary → text']),
  'ascii-converter': twoWay((s) => [...enc.encode(s)].join(' '), (s) => dec(new Uint8Array(bytesOf(s).map(Number))), 'ABC xyz', ['Text → codes', 'Codes → text']),
  'octal-converter': twoWay((s) => [...enc.encode(s)].map((b) => b.toString(8).padStart(3, '0')).join(' '), (s) => dec(new Uint8Array(bytesOf(s).map((x) => parseInt(x, 8)))), 'Hello', ['Text → octal', 'Octal → text']),
  'unicode-converter': {
    sample: 'Café ☕ 😀',
    opts: [{ k: 'dir', type: 'select', label: 'Direction', options: [['enc', 'Text → escapes'], ['dec', 'Escapes → text']] }, { k: 'style', type: 'select', label: 'Style', options: [['js', '\\uXXXX (JS/JSON)'], ['es6', '\\u{X} (ES6)'], ['py', '\\U0001F600 (Python)'], ['html', '&#xX; (HTML)'], ['css', '\\X (CSS)']], show: (v) => v.dir === 'enc' }, { k: 'ascii', type: 'check', label: 'Keep ASCII as-is', def: true, show: (v) => v.dir === 'enc' }],
    fn: (s, o) => {
      if (o.dir === 'dec') return { text: s.replace(/\\u\{([0-9a-f]+)\}|\\U([0-9a-f]{8})|\\u([0-9a-f]{4})|&#x([0-9a-f]+);|&#(\d+);|\\x([0-9a-f]{2})/gi, (m, a, b, c, d, e, f) => String.fromCodePoint(parseInt(a ?? b ?? c ?? d ?? f, a || b || c || d || f ? 16 : 10) || +e)) };
      return { text: [...s].map((ch) => { const cp = ch.codePointAt(0); if (o.ascii && cp < 128) return ch; const h = cp.toString(16).toUpperCase();
        if (o.style === 'es6') return `\\u{${h}}`; if (o.style === 'py') return cp > 0xffff ? `\\U${h.padStart(8, '0')}` : `\\u${h.padStart(4, '0')}`; if (o.style === 'html') return `&#x${h};`; if (o.style === 'css') return `\\${h} `;
        return ch.split('').map((u) => `\\u${u.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(''); }).join('') };
    },
  },
  'code-point-converter': twoWay((s) => [...s].map((c) => `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(' '), (s) => (s.match(/U\+?([0-9a-f]{1,6})/gi) ?? []).map((x) => String.fromCodePoint(parseInt(x.replace(/U\+?/i, ''), 16))).join(''), 'A€😀', ['Text → U+', 'U+ → text']),
  'base32-encoder': twoWay((s, o) => base32Encode(enc.encode(s), !o.nopad), (s) => dec(base32Decode(s)), 'Hello!', ['Encode', 'Decode']),
  rot13: {
    sample: 'Why did the chicken cross the road?', opts: [{ k: 'n', type: 'number', label: 'Shift (13 = ROT13)', def: 13 }, { k: 'digits', type: 'check', label: 'Rotate digits (ROT5)' }],
    fn: (s, o) => { const n = ((+o.n % 26) + 26) % 26; return { text: s.replace(/[a-z]/gi, (c) => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode(((c.charCodeAt(0) - b + n) % 26) + b); }).replace(/\d/g, (d) => (o.digits ? String((+d + 5) % 10) : d)) }; },
  },
  'morse-code': {
    sample: 'SOS Hello world',
    opts: [{ k: 'dir', type: 'select', label: 'Direction', options: [['auto', 'Auto-detect'], ['enc', 'Text → Morse'], ['dec', 'Morse → text']] }],
    fn: (s, o) => {
      const isMorse = o.dir === 'dec' || (o.dir === 'auto' && /^[.\-/\s_·−]+$/.test(s.trim()));
      if (isMorse) { const R = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k])); return { text: s.trim().replace(/·/g, '.').replace(/[−_]/g, '-').split(/\s*\/\s*|\s{3,}/).map((w) => w.split(/\s+/).map((c) => R[c] ?? '?').join('')).join(' ') }; }
      return { text: s.toUpperCase().split(/\s+/).map((w) => [...w].map((c) => MORSE[c] ?? '').filter(Boolean).join(' ')).join(' / ') };
    },
  },
  'unicode-inspector': {
    sample: 'Aé€😀​', layout: 'stack', inHeight: 80,
    fn: (s) => ({ table: { head: ['Char', 'Code point', 'UTF-8', 'UTF-16', 'Category'], rows: [...s].slice(0, 2000).map((c) => {
      const cp = c.codePointAt(0);
      const cat = [[/\p{Lu}/u, 'Uppercase letter'], [/\p{Ll}/u, 'Lowercase letter'], [/\p{L}/u, 'Letter'], [/\p{Nd}/u, 'Digit'], [/\p{N}/u, 'Number'], [/\p{P}/u, 'Punctuation'], [/\p{Sc}/u, 'Currency symbol'], [/\p{Extended_Pictographic}/u, 'Emoji'], [/\p{S}/u, 'Symbol'], [/\p{Zs}/u, 'Space'], [/\p{Cf}/u, 'Format (invisible)'], [/\p{Cc}/u, 'Control'], [/\p{M}/u, 'Combining mark']].find(([r]) => r.test(c))?.[1] ?? 'Other';
      return [/\p{C}|\s/u.test(c) ? '⍰' : c, `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`, [...enc.encode(c)].map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' '), c.split('').map((u) => u.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')).join(' '), cat];
    }) } }),
  },
  'json-minifier': { sample: JSON.stringify(JSON.parse(JSON_SAMPLE), null, 2), fn: (s) => { const out = JSON.stringify(parseJSON(s)); return { text: out, note: bigNumberNote(s), label: `Minified · saved ${Math.max(0, s.length - out.length).toLocaleString()} chars (${Math.round((1 - out.length / s.length) * 100)}%)` }; } },
  'json-sort-keys': { sample: '{"b":1,"a":{"z":true,"c":[{"y":1,"x":2}]}}', opts: [indentOpt], fn: (s, o) => ({ text: JSON.stringify(sortKeys(parseJSON(s)), null, ind(o)) }) },
  'json-flatten': { sample: JSON_SAMPLE, opts: [{ k: 'sep', label: 'Separator', def: '.' }], fn: (s, o) => ({ text: JSON.stringify(flatten(parseJSON(s), o.sep || '.'), null, 2) }) },
  'json-unflatten': { sample: '{"user.name":"Ada","user.tags.0":"admin","user.tags.1":"dev","active":true}', opts: [{ k: 'sep', label: 'Separator', def: '.' }], fn: (s, o) => ({ text: JSON.stringify(unflatten(parseJSON(s), o.sep || '.'), null, 2) }) },
  'json-escape': { sample: 'Line one\n"quoted" \\ tab\tend', opts: [{ k: 'quotes', type: 'check', label: 'Wrap in quotes', def: true }], fn: (s, o) => { const j = JSON.stringify(s); return { text: o.quotes ? j : j.slice(1, -1) }; } },
  'json-unescape': { sample: '"Line one\\n\\"quoted\\" \\u00e9"', fn: (s) => { const t = s.trim(); try { return { text: JSON.parse(/^".*"$/s.test(t) ? t : `"${t.replace(/\r?\n/g, '\\n').replace(/(?<!\\)((?:\\\\)*)"/g, '$1\\"')}"`) }; } catch { return { error: 'That isn’t a valid escaped string. Look for a backslash that isn’t followed by n, t, r, b, f, u, /, \\ or a quote.' }; } } },
  'json-path': {
    sample: JSON_SAMPLE, layout: 'stack', inHeight: 160,
    opts: [{ k: 'path', label: 'JSONPath', def: '$.store.book[?(@.price < 9)].title', mono: true, wide: true }],
    fn: (s, o) => { const r = jsonPath(parseJSON(s), o.path.trim()); return { text: JSON.stringify(r.map((x) => x.v), null, 2), label: `${r.length} matches`, table: { head: ['Path', 'Value'], rows: r.map((x) => [x.p, JSON.stringify(x.v).slice(0, 200)]) } }; },
  },
  'json-to-typescript': { sample: JSON_SAMPLE, opts: [{ k: 'name', label: 'Root name', def: 'Root' }, { k: 'type', type: 'check', label: 'Use type instead of interface' }, { k: 'opt', type: 'check', label: 'null → optional', def: true }],
    fn: (s, o) => ({ text: jsonToTs(parseJSON(s), o.name || 'Root', { useType: o.type, optionalNull: o.opt }) }) },
  'url-parser': {
    sample: 'https://user:pass@shop.example.com:8443/en/items/42?color=red&size=M&tag=a&tag=b#reviews', layout: 'stack', inHeight: 70,
    fn: (s) => { const t = s.trim(); const u = new URL(/^[a-z][\w+.-]*:/i.test(t) && !/^[\w.-]+:\d+(\/|$)/.test(t) ? t : `https://${t}`); const safe = (x) => { try { return decodeURIComponent(x); } catch { return x; } }; return { rows: [['Protocol', u.protocol], ['Username', u.username || '—'], ['Password', u.password ? '•'.repeat(u.password.length) : '—'], ['Host', u.host], ['Hostname', u.hostname], ['Port', u.port || (({ 'https:': '(default 443)', 'http:': '(default 80)', 'ftp:': '(default 21)', 'ws:': '(default 80)', 'wss:': '(default 443)' })[u.protocol] ?? '—')], ['Path', u.pathname], ['Query', u.search || '—'], ['Fragment', u.hash || '—'], ['Origin', u.origin]],
      table: { title: 'Query parameters', head: ['Key', 'Value'], rows: [...u.searchParams] }, list: u.pathname.split('/').filter(Boolean).map(safe), listTitle: 'Path segments' }; },
  },
  'query-string-parser': {
    sample: '?q=hello%20world&page=2&filters[]=red&filters[]=blue&empty=&flag', layout: 'stack', inHeight: 70,
    fn: (s) => { const q = s.trim().includes('?') ? s.trim().slice(s.indexOf('?') + 1) : s.trim(); const p = new URLSearchParams(q.split('#')[0]);
      const obj = {}; for (const [k, v] of p) { if (k in obj) obj[k] = [].concat(obj[k], v); else obj[k] = v; }
      return { table: { head: ['Key', 'Value'], rows: [...p] }, text: JSON.stringify(obj, null, 2), label: 'As JSON' }; },
  },
  'query-string-builder': {
    sample: 'q=hello world\npage=2\ntags=a,b\nredirect=https://example.com/?x=1', inLabel: 'One key=value per line',
    opts: [{ k: 'base', label: 'Base URL (optional)', def: 'https://example.com/search' }, { k: 'space', type: 'select', label: 'Spaces as', options: [['%20', '%20'], ['+', '+']] }],
    fn: (s, o) => { const parts = s.split('\n').filter((l) => l.trim()).map((l) => { const i = l.indexOf('='); const k = i < 0 ? l : l.slice(0, i), v = i < 0 ? '' : l.slice(i + 1); const e = (x) => encodeURIComponent(x.trim()).replace(/%20/g, o.space); return `${e(k)}=${e(v)}`; });
      const qs = parts.join('&'); return { text: o.base ? `${o.base}${o.base.includes('?') ? '&' : '?'}${qs}` : qs }; },
  },
  'http-client': {
    in: 'none', live: false, button: 'Send request',
    opts: [...reqForm.map((o) => (o.k === 'url' ? { ...o, def: 'https://jsonplaceholder.typicode.com/todos/1' } : o.k === 'headers' ? { ...o, def: 'Accept: application/json' } : o)), { k: 'creds', type: 'check', label: 'Send cookies (credentials)' }],
    fn: async (_, o) => {
      const r = reqFrom(o); const t0 = performance.now();
      let res; try { res = await fetch(r.url, { method: r.method, headers: r.headers, body: r.data ?? undefined, credentials: o.creds ? 'include' : 'omit' }); }
      catch (e) { return { error: `Request failed: ${e.message}. Most often the server doesn’t allow cross-origin (CORS) requests from browsers.` }; }
      const ms = Math.round(performance.now() - t0); const body = await res.text();
      let pretty = body; try { pretty = JSON.stringify(JSON.parse(body), null, 2); } catch { /* not JSON */ }
      return { stats: [['Status', `${res.status} ${res.statusText}`], ['Time', `${ms} ms`], ['Size', `${body.length.toLocaleString()} chars`]], table: { title: 'Response headers (CORS-exposed only)', head: ['Header', 'Value'], rows: [...res.headers] }, text: pretty, label: 'Response body' };
    },
  },
  'curl-converter': {
    sample: `curl -X POST 'https://api.example.com/v1/items' \\\n  -H 'Content-Type: application/json' \\\n  -H 'Authorization: Bearer TOKEN' \\\n  -d '{"name":"Widget","qty":2}'`,
    opts: [{ k: 'lang', type: 'select', label: 'Convert to', options: [['fetch', 'JavaScript fetch'], ['axios', 'Axios'], ['python', 'Python requests'], ['go', 'Go'], ['php', 'PHP'], ['httpie', 'HTTPie']], dropdown: true }],
    fn: (s, o) => ({ text: genRequest(parseCurl(s), o.lang) }),
  },
  'curl-generator': genDef('curl'), 'fetch-generator': genDef('fetch'), 'axios-generator': genDef('axios'), 'httpie-generator': genDef('httpie'),
  'git-commands': {
    in: 'none', opts: [{ k: 'q', label: 'Search', placeholder: 'undo, branch, stash…' }],
    fn: (_, o) => ({ table: { head: ['Topic', 'Command', 'What it does'], rows: GIT.filter((r) => !o.q || r.join(' ').toLowerCase().includes(o.q.toLowerCase())) } }),
  },
  'ascii-table': {
    in: 'none', opts: [{ k: 'q', label: 'Filter', placeholder: 'A, 65, 0x41, space…' }],
    fn: (_, o) => { const NAMES = ['NUL', 'SOH', 'STX', 'ETX', 'EOT', 'ENQ', 'ACK', 'BEL', 'BS', 'TAB', 'LF', 'VT', 'FF', 'CR', 'SO', 'SI', 'DLE', 'DC1', 'DC2', 'DC3', 'DC4', 'NAK', 'SYN', 'ETB', 'CAN', 'EM', 'SUB', 'ESC', 'FS', 'GS', 'RS', 'US'];
      const rows = Array.from({ length: 128 }, (_, i) => [i, `0x${i.toString(16).toUpperCase().padStart(2, '0')}`, i.toString(8).padStart(3, '0'), i.toString(2).padStart(8, '0'), i < 32 ? NAMES[i] : i === 32 ? 'Space' : i === 127 ? 'DEL' : String.fromCharCode(i), i < 32 || i === 127 ? '' : escHtml(String.fromCharCode(i)) !== String.fromCharCode(i) ? escHtml(String.fromCharCode(i)) : '']);
      const q = (o.q ?? '').trim().toLowerCase();
      return { table: { head: ['Dec', 'Hex', 'Oct', 'Binary', 'Char', 'HTML'], rows: rows.filter((r) => !q || r.some((c) => String(c).toLowerCase() === q) || String(r[4]).toLowerCase().includes(q)) } }; },
  },
  'gitignore-generator': {
    in: 'none',
    opts: Object.keys(GITIGNORE).map((k) => ({ k, type: 'check', label: k, def: ['Node', 'macOS', 'VSCode', 'Logs'].includes(k) })),
    fn: (_, o) => ({ text: Object.keys(GITIGNORE).filter((k) => o[k]).map((k) => `# ${k}\n${GITIGNORE[k]}`).join('\n\n') + '\n', downloadName: '.gitignore' }),
  },
  'conventional-commit': {
    in: 'none',
    opts: [{ k: 'type', type: 'select', label: 'Type', options: [['feat', 'feat: new feature'], ['fix', 'fix: bug fix'], ['docs', 'docs'], ['style', 'style'], ['refactor', 'refactor'], ['perf', 'perf'], ['test', 'test'], ['build', 'build'], ['ci', 'ci'], ['chore', 'chore'], ['revert', 'revert']], dropdown: true },
      { k: 'scope', label: 'Scope (optional)', def: 'auth' }, { k: 'subject', label: 'Short description', def: 'add password reset flow', wide: true },
      { k: 'body', type: 'textarea', label: 'Body (optional)', rows: 3, wide: true }, { k: 'breaking', type: 'check', label: 'Breaking change' },
      { k: 'bdesc', label: 'Breaking change description', show: (v) => v.breaking }, { k: 'issue', label: 'Closes issue (e.g. #123)' }],
    fn: (_, o) => {
      const subj = o.subject.trim().replace(/\.$/, ''); const warn = [];
      if (subj.length > 72) warn.push('Header is long: aim for 72 characters or fewer.');
      if (/^[A-Z]/.test(subj)) warn.push('Conventionally the description starts lowercase.');
      const head = `${o.type}${o.scope ? `(${o.scope.trim()})` : ''}${o.breaking ? '!' : ''}: ${subj}`;
      const footer = [o.breaking && o.bdesc ? `BREAKING CHANGE: ${o.bdesc}` : '', o.issue ? `Closes ${o.issue}` : ''].filter(Boolean).join('\n');
      return { text: [head, o.body?.trim(), footer].filter(Boolean).join('\n\n'), note: warn.join(' ') || null, label: 'Commit message' };
    },
  },
  'git-branch-name': {
    in: 'none',
    opts: [{ k: 'type', type: 'select', label: 'Prefix', options: ['feature', 'fix', 'hotfix', 'chore', 'docs', 'release', 'none'], dropdown: true }, { k: 'ticket', label: 'Ticket (optional)', def: 'PROJ-142' },
      { k: 'desc', label: 'Description', def: 'Add “Reset password” e-mail flow!', wide: true }, { k: 'max', type: 'number', label: 'Max length', def: 60 }, { k: 'sep', type: 'select', label: 'Separator', options: [['/', 'feature/…'], ['-', 'feature-…']] }],
    fn: (_, o) => { const slug = o.desc.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      let name = [o.type !== 'none' ? o.type + o.sep : '', o.ticket ? o.ticket.trim().toUpperCase().replace(/\s+/g, '-') + '-' : '', slug].join('');
      name = name.slice(0, Math.max(10, +o.max || 60)).replace(/-+$/, '');
      return { big: ['Branch name', name], rows: [['Create it', `git switch -c ${name}`], ['Push it', `git push -u origin ${name}`]] }; },
  },
  'semver-calculator': {
    in: 'none',
    opts: [{ k: 'v', label: 'Version', def: '1.4.2-beta.1', mono: true }, { k: 'other', label: 'Compare with', def: '1.4.2', mono: true }, { k: 'range', label: 'npm range to check', def: '^1.3.0 || >=2.0.0-rc.1', mono: true }, { k: 'pre', label: 'Pre-release id', def: 'beta' }],
    fn: (_, o) => {
      const v = parseSemver(o.v); if (!v) return { error: `“${o.v}” is not a valid semantic version.` };
      const w = parseSemver(o.other); const rows = [];
      if (w) { const c = cmpSemver(v, w); rows.push(['Comparison', `${o.v} ${c > 0 ? '>' : c < 0 ? '<' : '='} ${o.other}`]); }
      if (o.range) { try { rows.push([`Satisfies “${o.range}”`, satisfies(o.v, o.range) ? '✓ Yes' : '✗ No']); } catch (e) { rows.push(['Range', e.message]); } }
      ['major', 'minor', 'patch', 'prerelease'].forEach((k) => rows.push([`Next ${k}`, bumpSemver(v, k, o.pre || 'beta')]));
      return { rows };
    },
  },
  'semver-parser': {
    sample: 'v2.11.0-rc.3+build.2026.12', layout: 'stack', inHeight: 60,
    fn: (s) => { const v = parseSemver(s); if (!v) return { error: 'Not a valid semantic version (MAJOR.MINOR.PATCH[-pre][+build]).' };
      return { rows: [['Major', v.major], ['Minor', v.minor], ['Patch', v.patch], ['Pre-release', v.pre.join('.') || '—'], ['Build metadata', v.build || '—'], ['Stable?', v.pre.length || v.major === 0 ? 'No' : 'Yes']] }; },
  },
  'github-url-parser': {
    sample: 'https://github.com/vercel/next.js/blob/canary/packages/next/package.json', layout: 'stack', inHeight: 60,
    fn: (s) => {
      let t = s.trim().replace(/^git@github\.com:/, 'https://github.com/').replace(/\.git$/, '');
      const u = new URL(t.startsWith('http') ? t : `https://${t}`);
      const [owner, repo, kind, branch, ...path] = u.pathname.split('/').filter(Boolean);
      if (!owner || !repo) return { error: 'Expected a github.com/owner/repo URL.' };
      const p = path.join('/'), br = branch ?? 'HEAD';
      return { rows: [['Owner', owner], ['Repository', repo], ['Type', kind ?? 'repo'], ['Branch / ref', branch ?? '(default)'], ['Path', p || '—'],
        ['HTTPS clone', `https://github.com/${owner}/${repo}.git`], ['SSH clone', `git@github.com:${owner}/${repo}.git`], ['ZIP download', `https://github.com/${owner}/${repo}/archive/refs/heads/${branch ?? 'main'}.zip`],
        p ? ['Raw file', `https://raw.githubusercontent.com/${owner}/${repo}/${br}/${p}`] : null, ['API', `https://api.github.com/repos/${owner}/${repo}`]] };
    },
  },
  'csv-to-sql': { sample: 'id,name,email,score\n1,Ada,ada@example.com,98.5\n2,O\'Brien,ob@example.com,\n3,Lin,lin@example.com,77', opts: sqlOpts,
    fn: (s, o) => { const { head, objects } = csvObjects(s); return { text: inserts(objects, head, o), downloadName: `${o.table || 'data'}.sql` }; } },
  'json-to-sql': { sample: '[{"id":1,"name":"Ada","active":true},{"id":2,"name":"Lin","active":false,"meta":{"x":1}}]', opts: sqlOpts,
    fn: (s, o) => { const arr = [].concat(parseJSON(s)); const cols = [...new Set(arr.flatMap((r) => Object.keys(r)))]; return { text: inserts(arr, cols, o), downloadName: `${o.table || 'data'}.sql` }; } },
  'sql-insert-generator': { sample: 'id\tname\tcity\n1\tAda\tLondon\n2\tLin\tOslo', inLabel: 'CSV/TSV with a header row (or a JSON array)', opts: sqlOpts,
    fn: (s, o) => { if (/^\s*\[/.test(s)) { const a = parseJSON(s); return { text: inserts(a, [...new Set(a.flatMap(Object.keys))], o) }; } const { head, objects } = csvObjects(s); return { text: inserts(objects, head, o) }; } },
  'sql-in-clause': {
    sample: 'apple\nbanana\ncherry\n42', opts: [{ k: 'quote', type: 'select', label: 'Values', options: [['auto', 'Auto'], ['str', 'Always quote'], ['num', 'Never quote']] }, { k: 'col', label: 'Column (optional)', def: 'name' }, { k: 'dedupe', type: 'check', label: 'Remove duplicates', def: true }],
    fn: (s, o) => { let v = s.split(/[\n,\t]+/).map((x) => x.trim()).filter(Boolean); if (o.dedupe) v = [...new Set(v)];
      const vals = v.map((x) => (o.quote === 'num' || (o.quote === 'auto' && isPlainNum(x)) ? x : `'${x.replace(/'/g, "''")}'`));
      return { text: `${o.col ? o.col + ' ' : ''}IN (${vals.join(', ')})`, label: `${vals.length} values` }; },
  },
  'html-formatter': { sample: '<div class="card"><h2>Title</h2><p>Some <b>bold</b> text.</p><ul><li>One</li><li>Two</li></ul><img src="a.png"><script>let x = 1;</script></div>', opts: [indentOpt], fn: (s, o) => ({ text: formatMarkup(s, { indent: ind(o) }) }) },
  'html-minifier': { sample: '<!-- header -->\n<div class="card">\n  <h2>  Title </h2>\n  <p>Text</p>\n  <style>\n    .card { color: red; }\n  </style>\n</div>', opts: [{ k: 'comments', type: 'check', label: 'Remove comments', def: true }],
    fn: (s, o) => { const t = minifyHtml(s, o); return { text: t, label: `Minified · ${Math.round((1 - t.length / s.length) * 100)}% smaller` }; } },
  'css-formatter': { sample: '@media (max-width:600px){.a,.b{color:red;margin:0 auto}}.btn:hover{background:#fff;/* hover */content:"a;b"}', opts: [indentOpt], fn: (s, o) => ({ text: formatCss(s, ind(o)) }) },
  'css-minifier': { sample: '/* Buttons */\n.btn {\n  color: #ffffff;\n  padding: 8px 12px;\n  content: "a  b";\n}\n\n@media (max-width: 600px) {\n  .btn { display: block; }\n}', fn: (s) => { const t = minifyCss(s); return { text: t, label: `Minified · ${Math.round((1 - t.length / s.length) * 100)}% smaller` }; } },
  'html-playground': {
    in: 'none', layout: 'stack',
    opts: [{ k: 'html', type: 'textarea', label: 'HTML', def: '<h1>Hello!</h1>\n<button id="b">Click me</button>\n<p id="out"></p>', rows: 7, wide: true },
      { k: 'css', type: 'textarea', label: 'CSS', def: 'body { font-family: system-ui; padding: 20px }\nh1 { color: #3554f5 }', rows: 5 },
      { k: 'js', type: 'textarea', label: 'JavaScript', def: "document.getElementById('b').onclick = () => {\n  out.textContent = 'Clicked at ' + new Date().toLocaleTimeString();\n};", rows: 5 }],
    fn: (_, o) => ({ iframe: sandboxDoc(o.html, o.css, o.js), height: 380, note: 'Runs in a locked-down sandbox with no network access to this site.' }),
  },
  'css-playground': {
    in: 'none',
    opts: [{ k: 'css', type: 'textarea', label: 'CSS', def: '.box {\n  width: 160px; height: 160px;\n  background: linear-gradient(135deg, #a9b5ef, #f2c0d6);\n  border-radius: 24px;\n  display: grid; place-items: center;\n  font: 700 20px system-ui;\n  transition: transform .3s;\n}\n.box:hover { transform: rotate(8deg) scale(1.05); }', rows: 10 },
      { k: 'html', type: 'textarea', label: 'HTML', def: '<div class="box">Hover me</div>', rows: 10 }],
    fn: (_, o) => ({ iframe: sandboxDoc(o.html, `body{display:grid;place-items:center;min-height:90vh;margin:0}${o.css}`, ''), sandbox: '', height: 360 }),
  },
  'javascript-playground': {
    in: 'text', inLabel: 'JavaScript', live: false, button: 'Run', layout: 'stack', inHeight: 240,
    sample: "const nums = [3, 1, 4, 1, 5, 9];\nconsole.log('sorted', [...nums].sort((a, b) => a - b));\nconsole.log({ sum: nums.reduce((a, b) => a + b) });\nconsole.table(nums.map((n) => ({ n, sq: n * n })));",
    fn: (s) => runSandboxedJs(s),
  },
  'regex-escape': { sample: 'Price: $9.99 (approx.) [sale]*', fn: (s) => ({ text: s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&') }) },
  'regex-splitter': {
    sample: 'apples, oranges;bananas |  kiwis', opts: [{ k: 're', label: 'Split on (regex)', def: '\\s*[,;|]\\s*', mono: true }, { k: 'flags', label: 'Flags', def: '' }, { k: 'empty', type: 'check', label: 'Drop empty parts', def: true }],
    fn: (s, o) => { let re; try { re = new RegExp(o.re, o.flags); } catch (e) { return { error: friendlyError(e) }; } let p = s.split(re); if (o.empty) p = p.filter((x) => x !== '' && x !== undefined); return { list: p.map(String), listTitle: `${p.length} parts` }; },
  },
  'regex-match-extractor': {
    sample: 'Order #1042 shipped 2026-03-01; order #1077 shipped 2026-04-12.',
    opts: [{ k: 're', label: 'Regex', def: '#(\\d+) shipped (\\d{4}-\\d{2}-\\d{2})', mono: true }, { k: 'flags', label: 'Flags', def: 'g' }, { k: 'group', type: 'number', label: 'Capture group (0 = whole match)', def: 0 }, { k: 'unique', type: 'check', label: 'Unique only' }],
    fn: (s, o) => { let re; try { re = new RegExp(o.re, o.flags.includes('g') ? o.flags : o.flags + 'g'); } catch (e) { return { error: friendlyError(e) }; }
      const m = [...s.matchAll(re)]; let list = m.map((x) => x[+o.group || 0] ?? ''); if (o.unique) list = [...new Set(list)];
      return { list, listTitle: `${list.length} matches`, table: m[0]?.length > 1 ? { head: ['Match', ...m[0].slice(1).map((_, i) => `$${i + 1}`)], rows: m.map((x) => [...x]) } : undefined }; },
  },
  'subnet-calculator': {
    sample: '192.168.10.37/22', layout: 'stack', inHeight: 50, inLabel: 'IPv4 CIDR (address/prefix) or address + mask',
    fn: (s) => {
      let t = s.trim(); const parts = t.split(/\s+/);
      if (parts.length === 2) { const m = ipToInt(parts[1]); const bits = 32 - Math.log2(((~m) >>> 0) + 1); if (!Number.isInteger(bits)) return { error: 'That mask is not contiguous.' }; t = `${parts[0]}/${bits}`; }
      const c = parseCidr(t); const hosts = c.bits >= 31 ? c.size : c.size - 2;
      const cls = (c.addr >>> 28) < 8 ? 'A' : (c.addr >>> 28) < 12 ? 'B' : (c.addr >>> 28) < 14 ? 'C' : (c.addr >>> 28) < 15 ? 'D (multicast)' : 'E';
      const priv = [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16]].find(([n, b]) => ((c.addr & maskOf(b)) >>> 0) === ipToInt(n));
      return { rows: [['Network', `${intToIp(c.net)}/${c.bits}`], ['Netmask', intToIp(c.mask)], ['Wildcard', intToIp(~c.mask >>> 0)], ['Broadcast', c.bits >= 31 ? '—' : intToIp(c.bcast)],
        ['First host', intToIp(c.bits >= 31 ? c.net : c.net + 1)], ['Last host', intToIp(c.bits >= 31 ? c.bcast : c.bcast - 1)], ['Usable hosts', hosts.toLocaleString()], ['Total addresses', c.size.toLocaleString()],
        ['Class', cls], ['Scope', priv ? `Private/reserved (${priv[0]}/${priv[1]})` : 'Public'], ['Binary mask', c.mask.toString(2).padStart(32, '0').match(/.{8}/g).join('.')], ['Hex', `0x${c.addr.toString(16).padStart(8, '0')}`]] };
    },
  },
  'cidr-splitter': {
    sample: '10.0.0.0/16', layout: 'stack', inHeight: 50,
    opts: [{ k: 'mode', type: 'select', label: 'Split by', options: [['prefix', 'New prefix length'], ['count', 'Number of subnets']] }, { k: 'val', type: 'number', label: 'Value', def: 20 }],
    fn: (s, o) => { const c = parseCidr(s); if (o.val === '' || !Number.isInteger(+o.val)) return { error: 'Enter a whole number to split by.' }; const nb = o.mode === 'prefix' ? +o.val : c.bits + Math.ceil(Math.log2(Math.max(1, +o.val)));
      if (nb < c.bits || nb > 32) return { error: `New prefix must be between /${c.bits} and /32.` }; const n = 2 ** (nb - c.bits); if (n > 4096) return { error: `That makes ${n.toLocaleString()} subnets; pick a shorter prefix (max 4096 shown).` };
      const sz = 2 ** (32 - nb);
      return { table: { head: ['#', 'Subnet', 'First host', 'Last host', 'Broadcast', 'Hosts'], rows: Array.from({ length: n }, (_, i) => { const net = c.net + i * sz; return [i + 1, `${intToIp(net)}/${nb}`, intToIp(nb >= 31 ? net : net + 1), intToIp(nb >= 31 ? net + sz - 1 : net + sz - 2), intToIp(net + sz - 1), nb >= 31 ? sz : sz - 2]; }) } }; },
  },
  'ip-range-to-cidr': {
    in: 'none', opts: [{ k: 'a', label: 'Start IP', def: '192.168.1.10', mono: true }, { k: 'b', label: 'End IP', def: '192.168.1.77', mono: true }],
    fn: (_, o) => { const a = ipToInt(o.a), b = ipToInt(o.b); if (a > b) return { error: 'Start must not be after end.' }; const l = rangeToCidrs(a, b); return { list: l, listTitle: `${l.length} CIDR blocks covering ${(b - a + 1).toLocaleString()} addresses` }; },
  },
  'ipv6-calculator': {
    sample: '2001:db8:0:0:8a2e:0:370:7334/64', layout: 'stack', inHeight: 50,
    fn: (s) => {
      const prefix = s.includes('/') ? +s.split('/')[1] : 128; if (!Number.isInteger(prefix) || prefix < 0 || prefix > 128) throw new Error('The prefix length after / must be 0 to 128.'); const g = expandIPv6(s);
      const n = BigInt('0x' + g.join('')); const mask = prefix === 0 ? 0n : ((1n << 128n) - 1n) ^ ((1n << BigInt(128 - prefix)) - 1n);
      const net = n & mask, last = net | (((1n << 128n) - 1n) ^ mask);
      const toG = (x) => x.toString(16).padStart(32, '0').match(/.{4}/g);
      const type = /^fe[89ab]/.test(g[0]) ? 'Link-local' : /^f[cd]/.test(g[0]) ? 'Unique local (private)' : /^ff/.test(g[0]) ? 'Multicast' : g.join('') === '0'.repeat(31) + '1' ? 'Loopback' : /^2001:0db8/.test(g.slice(0, 2).join(':')) ? 'Documentation' : /^[23]/.test(g[0]) ? 'Global unicast' : 'Other';
      return { rows: [['Expanded', g.join(':')], ['Compressed', compressIPv6(g)], ['Prefix', `/${prefix}`], ['Network', `${compressIPv6(toG(net))}/${prefix}`], ['First address', compressIPv6(toG(net))], ['Last address', compressIPv6(toG(last))],
        ['Addresses', prefix >= 64 ? (2n ** BigInt(128 - prefix)).toLocaleString() : `2^${128 - prefix}`], ['Type', type], ['Reverse DNS', `${[...g.join('')].reverse().join('.')}.ip6.arpa`]] };
    },
  },
  'ip-converter': {
    sample: '192.168.1.1', layout: 'stack', inHeight: 50, inLabel: 'IPv4 address, integer or hex',
    fn: (s) => { const t = s.trim(); if (/^\d+$/.test(t) && +t > 4294967295) return { error: 'The largest IPv4 integer is 4294967295.' }; const n = /^\d+$/.test(t) ? +t >>> 0 : /^0x[0-9a-f]+$/i.test(t) ? parseInt(t, 16) >>> 0 : ipToInt(t);
      return { rows: [['Dotted decimal', intToIp(n)], ['Integer', n], ['Hex', `0x${n.toString(16).toUpperCase().padStart(8, '0')}`], ['Binary', n.toString(2).padStart(32, '0').match(/.{8}/g).join('.')], ['Octal octets', intToIp(n).split('.').map((x) => (+x).toString(8).padStart(4, '0')).join('.')],
        ['IPv4-mapped IPv6', `::ffff:${intToIp(n)}`], ['IPv6 (hex)', `::ffff:${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`], ['Reverse DNS', `${intToIp(n).split('.').reverse().join('.')}.in-addr.arpa`]] }; },
  },
  'chmod-calculator': {
    in: 'none',
    opts: [...['Owner', 'Group', 'Others'].flatMap((who, i) => CHMOD.map((p, j) => ({ k: `p${i}${j}`, type: 'check', label: `${who} ${['read', 'write', 'execute'][j]}`, def: [[1, 1, 1], [1, 0, 1], [1, 0, 1]][i][j] === 1 }))),
      { k: 'oct', label: 'Or type octal / symbolic (overrides)', placeholder: '644 or rwxr-x---', mono: true }],
    fn: (_, o) => {
      let bits = [0, 1, 2].map((i) => [0, 1, 2].map((j) => !!o[`p${i}${j}`]));
      const t = (o.oct || '').trim(); let sp = 0;
      if (/^[0-7]{3,4}$/.test(t)) sp = t.length === 4 ? +t[0] : 0;
      if (/^[0-7]{3,4}$/.test(t)) bits = t.slice(-3).split('').map((d) => [4, 2, 1].map((b) => !!(+d & b)));
      else if (/^[r-][w-][xsStT-][r-][w-][xsS-][r-][w-][xtT-]$/.test(t)) { sp = (/s/i.test(t[2]) ? 4 : 0) + (/s/i.test(t[5]) ? 2 : 0) + (/t/i.test(t[8]) ? 1 : 0); bits = [0, 3, 6].map((k) => [0, 1, 2].map((j) => t[k + j] !== '-' && t[k + j] !== 'S' && t[k + j] !== 'T')); }
      else if (t) return { error: 'Use 3-digit octal like 755 or symbolic like rwxr-xr-x.' };
      const oct = (sp || '') + bits.map((b) => b[0] * 4 + b[1] * 2 + b[2] * 1).join(''); const sym = bits.map((b, i) => { const on = sp & (4 >> i), ch = i === 2 ? 't' : 's'; return b.map((x, j) => (j === 2 && on ? (x ? ch : ch.toUpperCase()) : x ? CHMOD[j] : '-')).join(''); }).join('');
      const umask = bits.map((b) => 7 - (b[0] * 4 + b[1] * 2 + b[2])).join('');
      return { big: ['chmod', oct], rows: [['Symbolic', sym], ['Command', `chmod ${oct} file`], ['ls -l shows', `-${sym}`], ['Equivalent umask (files from 777)', umask], sp ? ['Special bits', [sp & 4 && 'setuid', sp & 2 && 'setgid', sp & 1 && 'sticky'].filter(Boolean).join(', ')] : null, ['Owner', bits[0].map((x, j) => (x ? ['read', 'write', 'execute'][j] : '')).filter(Boolean).join(', ') || 'none']] };
    },
  },
};

defs['jwt-inspect'] = { ...defs['jwt-decoder'], opts: [], fn: (s) => { const d = decodeJwt(s); const rows = jwtRows(d); const warn = []; if (d.header.alg === 'none') warn.push('alg “none”: the token is unsigned. Never accept it.'); if (!d.payload.exp) warn.push('No exp claim: the token never expires.'); if (d.payload.exp && d.payload.iat && d.payload.exp - d.payload.iat > 86400 * 30) warn.push('Lifetime is longer than 30 days.');
  return { rows, note: warn.length ? `⚠ ${warn.join(' ')}` : '✓ No obvious problems. Signature is not verified here.', noteKind: warn.length ? null : 'ok', text: JSON.stringify(d.payload, null, 2), label: 'Claims' }; } };

function navigatorUA() { try { return navigator.userAgent; } catch { return ''; } }
function relIn(d) { const s = Math.round((d - Date.now()) / 1000); if (s < 3600) return `${Math.round(s / 60)} min`; if (s < 86400) return `${(s / 3600).toFixed(1)} h`; return `${(s / 86400).toFixed(1)} days`; }
function sandboxDoc(html, css, js) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; font-src data:"><style>${css}</style></head><body>${html}<script>${js.replace(/<\/script/gi, '<\\/script')}<\/script></body></html>`;
}
function runSandboxedJs(code) {
  return new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.sandbox = 'allow-scripts'; iframe.style.display = 'none';
    const id = Math.random().toString(36).slice(2);
    const logs = [];
    const done = () => { window.removeEventListener('message', onMsg); iframe.remove(); resolve({ text: logs.join('\n') || '(no output)', label: 'Console' }); };
    const onMsg = (e) => { if (e.source !== iframe.contentWindow || e.data?.id !== id) return; if (e.data.done) { clearTimeout(timer); done(); } else logs.push(e.data.line); };
    const timer = setTimeout(() => { logs.push('⏱ Stopped after 5 seconds.'); done(); }, 5000);
    window.addEventListener('message', onMsg);
    iframe.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'"><script>
      const id=${JSON.stringify(id)}; const send=(line)=>parent.postMessage({id,line},'*');
      const fmt=(v)=>{try{return typeof v==='string'?v:v instanceof Error?v.stack||String(v):JSON.stringify(v,(k,x)=>typeof x==='bigint'?x+'n':x===undefined?'undefined':typeof x==='function'?'ƒ '+(x.name||'anonymous'):x,2)}catch{return String(v)}};
      for(const k of ['log','info','warn','error','debug']) console[k]=(...a)=>send((k==='log'||k==='info'||k==='debug'?'':k.toUpperCase()+': ')+a.map(fmt).join(' '));
      console.table=(d)=>send(fmt(d));
      window.onerror=(m,s,l,c,e)=>{send('Uncaught '+(e?e.stack||e:m));};
      window.addEventListener('error',()=>setTimeout(()=>parent.postMessage({id,done:true},'*'),0));
    <\/script><script>
      (async()=>{try{${'\n'}${code.replace(/<\/script/gi, '<\\/script')}${'\n'}}catch(e){send('Uncaught '+(e.stack||e))}finally{setTimeout(()=>parent.postMessage({id,done:true},'*'),0)}})();
    <\/script>`;
    document.body.appendChild(iframe);
  });
}
export { bytesToHex };
