// Builds src/data/guide/<category>.json: the "how to use", options, worked example and questions shown under every tool.
// Declarative tools describe themselves: options come from their definition, and the example is their real output for the
// built-in sample. Hand-built tools are described in scripts/content/custom.mjs.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

// Numbers and dates in examples follow the locale: pin it, so every machine builds the same text.
if (process.env.DROPKIT_CONTENT !== '1') {
  const r = spawnSync(process.execPath, ['--no-warnings', ...process.argv.slice(1)], { stdio: 'inherit', env: { ...process.env, DROPKIT_CONTENT: '1', LC_ALL: 'en_US.UTF-8', LANG: 'en_US.UTF-8', TZ: 'UTC' } });
  process.exit(r.status ?? 1);
}

const root = new URL('../', import.meta.url);
const json = (p) => JSON.parse(readFileSync(new URL(p, root)));
const { CUSTOM } = await import('./content/custom.mjs');
const { FAQ, FORMULA, TITLES } = await import('./content/extra.mjs');
const { ARTICLES } = await import('./content/articles.mjs');
const TOOLS = json('src/data/tools.json');
const MANIFEST = json('src/tools/manifest.json');
const DEFS = {};
for (const g of new Set(Object.values(MANIFEST))) DEFS[g] = (await import(new URL(`src/tools/defs/${g}.js`, root))).defs;

/* ---------- options ---------- */
const optsOf = (d) => d.fields ?? d.params ?? d.opts ?? [];
const pair = (o) => (Array.isArray(o) ? o : [o, o]);
const init = (opts) => Object.fromEntries(opts.map((o) => [o.k, o.def !== undefined ? o.def : o.type === 'check' ? false : o.type === 'select' ? pair(o.options[0])[0] : o.type === 'range' ? o.min : '']));
const text = (x) => (x == null || typeof x === 'object' ? '' : String(x));
const list = (a, word = 'and') => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} ${word} ${a.at(-1)}`);
const optLine = (o) => {
  const label = text(o.label).trim(); if (!label) return null;
  if (o.type === 'select') { const names = o.options.map((x) => text(pair(x)[1])).filter(Boolean); return names.length ? `${label}: ${names.slice(0, 8).join(', ')}${names.length > 8 ? ` and ${names.length - 8} more` : ''}` : label; }
  if (o.type === 'range') return `${label}: ${o.min} to ${o.max}${o.suffix ?? ''}`;
  return label;
};

/* ---------- worked example ---------- */
const clip = (s, n) => { const t = String(s).replace(/\t/g, '  ').trimEnd(); return t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, '')} …` : t; };
const REFERENCE = new Set(['http-status', 'http-headers-reference', 'git-commands', 'regex-library', 'mime-lookup', 'ascii-table']);

/** Runs fn as if at another time, and notes whether it asks for random numbers: results that depend on either are no example. */
async function elsewhere(fn) {
  const D = Date, rnd = Math.random, shift = 400 * 864e5 + 12345678; let random = false;
  globalThis.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + shift); } static now() { return D.now() + shift; } };
  Math.random = () => { random = true; return rnd(); };
  for (const k of ['getRandomValues', 'randomUUID']) { const real = crypto[k]; crypto[k] = (...a) => { random = true; return real.apply(crypto, a); }; }
  try { const r = await fn(); return random ? null : r; } finally { globalThis.Date = D; Math.random = rnd; delete crypto.getRandomValues; delete crypto.randomUUID; }
}
const limit = (p) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('slow')), 1500); })]).finally(() => clearTimeout(t)); };

function shape(res, slug) {
  if (!res || res.error) return null;
  const out = {};
  const kv = [...(res.big ? [res.big] : []), ...(res.stats ?? []), ...(res.rows ?? []).filter(Boolean)].map(([k, v]) => [text(k), clip(text(v), 160)]).filter(([k, v]) => k && v && v !== '—');
  if (kv.length) out.rows = kv.slice(0, 8);
  if (typeof res.text === 'string' && res.text.trim()) out.text = clip(res.text, 420);
  else if (res.list?.length && res.list.every((x) => typeof x === 'string')) out.text = clip(res.list.slice(0, 8).join('\n'), 420);
  if (res.table?.head && !out.text) {
    const rows = res.table.rows.map((r) => r.map(text)); const max = REFERENCE.has(slug) ? 130 : 6;
    const keep = res.table.head.map((_, i) => rows.some((r) => r[i])); // columns made of buttons or swatches carry no text
    const cut = (r) => r.filter((_, i) => keep[i]);
    if (keep.some(Boolean) && rows.length) out.table = { head: cut(res.table.head.map(text)), rows: rows.slice(0, max).map(cut), more: Math.max(0, rows.length - max) };
  }
  return Object.keys(out).length ? out : null;
}

async function example(slug, d) {
  if (slug === 'http-client' || !(d.calc || d.fn) || (d.in && !['none', 'two'].includes(d.in))) return null;
  const opts = optsOf(d), v = init(opts);
  if (opts.some((o) => /\b20\d\d-\d\d-\d\d/.test(String(o.def ?? '')))) return null; // a default date is out of date tomorrow
  if (!d.calc && d.in !== 'none' && !d.sample) return null;
  const input = d.in === 'two' ? [d.sample, d.sampleB ?? ''] : d.in === 'none' ? null : d.sample;
  const run = () => limit(Promise.resolve().then(() => (d.calc ? d.calc({ ...v }) : d.fn(input, { ...v }, { seed: 0 }))));
  try {
    const a = shape(await run(), slug), b = await elsewhere(async () => shape(await run(), slug));
    if (!a || JSON.stringify(a) !== JSON.stringify(b)) return null;
    const shown = opts.filter((o) => (!o.show || o.show(v)) && text(o.label) && o.type !== 'color' && String(v[o.k] ?? '') !== '' && o.type !== 'check');
    const given = (d.calc || d.in === 'none' ? shown : []).slice(0, 7).map((o) => [text(o.label), `${o.type === 'select' ? text(pair(o.options.find((x) => pair(x)[0] === v[o.k]) ?? v[o.k])[1]) : clip(v[o.k], 160)}${o.suffix ? (/^\s|%/.test(o.suffix) ? o.suffix : ` ${o.suffix}`) : ''}`]);
    const ex = { out: a };
    if (given.length) ex.given = given;
    if (Array.isArray(input)) ex.in = input.map((x) => clip(x, 300)); else if (input) ex.in = [clip(input, 420)];
    return ex;
  } catch { return null; }
}

/* ---------- copy ---------- */
const KINDS = [[/pdf/, 'PDF'], [/csv/, 'CSV'], [/gif/, 'GIF'], [/zip/, 'ZIP'], [/svg/, 'SVG'], [/woff|ttf|otf/, 'font'], [/docx/, 'Word (DOCX)'], [/pptx/, 'PowerPoint (PPTX)']];
function accepts(d, group) {
  if (group === 'pdf' && !d.accept) return 'PDF files';
  if (['image', 'socialimg', 'imginfo', 'designimg'].includes(group)) return d.accept && /svg/.test(d.accept) && !/image\/\*/.test(d.accept) ? 'SVG files' : 'images such as JPG, PNG and WebP';
  const a = (d.accept ?? '').toLowerCase();
  if (!a) return 'any type of file';
  if (/video/.test(a) && /audio/.test(a)) return 'audio and video files that your browser can play';
  if (/video/.test(a)) return 'video files such as MP4, WebM and MOV';
  if (/audio/.test(a)) return 'audio files such as MP3, WAV, M4A, OGG and FLAC';
  if (/image\/\*/.test(a)) return 'images such as JPG, PNG and WebP';
  const k = KINDS.filter(([re]) => re.test(a)).map(([, n]) => n);
  return k.length ? `${list(k)} files` : `${a.split(',').filter((x) => x.startsWith('.')).join(', ')} files`;
}

function engineGuide(slug, group, d) {
  const opts = optsOf(d), v = init(opts), lines = opts.map(optLine).filter(Boolean);
  const names = opts.filter((o) => (!o.show || o.show(v)) && text(o.label)).map((o) => `“${text(o.label).replace(/\s*\(.*\)$/, '')}”`);
  const some = names.slice(0, 4), press = d.button ? `Press ${d.button}` : null;
  const g = { opts: lines };
  if (d.calc) {
    g.steps = [`Fill in ${names.length > 4 ? `${some.join(', ')} and the other fields` : list(some)}.`, 'Read the result. It updates as you type.', 'Change any value to compare, or copy the result.'];
    return { ...g, kind: 'calc' };
  }
  const isImg = !!d.apply, isPdf = !!d.run;
  const files = isImg ? !d.optionalImage && !(d.button && d.needsImage) : isPdf || ['file', 'files'].includes(d.in);
  const optional = isImg && !files;
  const many = isImg ? !d.single : isPdf ? d.files === 'many' : d.in === 'files';
  if (files) {
    g.accept = accepts(d, group); g.many = many || !!d.combine;
    g.steps = [d.combine ? 'Drop your images on the page and put them in order.' : isPdf && d.files === 2 ? 'Drop the two PDF files on the page.' : many ? 'Drop one or more files on the page, or press Choose files.' : 'Drop a file on the page or press Choose file.'];
    if (d.regions) g.steps.push('Drag on the image to mark the area.');
    if (some.length) g.steps.push(`Set ${names.length > 4 ? `${some.join(', ')} and the other options` : list(some)}.`);
    const live = d.live !== false && !isPdf && !isImg;
    g.steps.push(isImg ? `Check the preview, then download the ${many ? 'result. Several images are saved as one ZIP file' : 'image'}.` : live || d.live ? 'The result appears right away. Copy or save what you need.' : `${press ?? 'Press Run'}, then save the result.`);
    return { ...g, kind: 'file' };
  }
  if (optional) {
    g.steps = ['Set the options. Add your own photo if you want one.', ...(some.length ? [`Adjust ${list(some)}.`] : []), 'Check the preview, then download the image.'];
    return { ...g, kind: 'make' };
  }
  if (d.in === 'none') {
    g.steps = [some.length ? `Set ${names.length > 4 ? `${some.join(', ')} and the other options` : list(some)}.` : 'Open the page. The result is already there.', d.live === false ? `${press ?? 'Press Run'}.` : d.regen || d.button ? `Press ${d.button ?? 'Regenerate'} for a new result.` : 'The result updates as you change the options.', 'Copy or save what you need.'];
    return { ...g, kind: 'make' };
  }
  g.steps = [d.in === 'two' ? 'Paste the first version on one side and the second on the other.' : 'Type or paste your input, or open a file. A sample is there to try.', ...(some.length ? [`Set ${names.length > 4 ? `${some.join(', ')} and the other options` : list(some)}.`] : []), d.live === false ? `${press ?? 'Press Run'}, then copy or save the result.` : 'Copy the result. It updates as you type.'];
  return { ...g, kind: 'text' };
}

/* ---------- title and description for search results ---------- */
const BRAND = ' | Dropkit';
function title(t, kind) {
  const name = TITLES[t.slug] ?? t.name;
  const online = t.slug === 'http-client';
  const tails = kind === 'file' && !online ? [': Free Online, No Upload', ': Free, No Upload', ': Free Online', ''] : [': Free Online, No Sign-Up', ': Free Online Tool', ': Free Online', ''];
  for (const tail of tails) { const s = `${name}${name.includes(': ') ? tail.replace(': ', ' – ') : tail}${BRAND}`; if (s.length <= 62) return s; }
  return `${name}${BRAND}`;
}
function describe(t, g) {
  const end = t.slug === 'http-client' ? ['Free, in your browser, no sign-up.'] : g.kind === 'file'
    ? ['Free and private: files are processed in your browser and never uploaded. No sign-up, no watermark.', 'Free and private: files stay on your device. No sign-up.', 'Free, no upload.']
    : ['Free online tool that runs in your browser. No sign-up, and nothing you enter is uploaded.', 'Free, private and instant, with no sign-up.', 'Free, no sign-up.'];
  const head = t.desc.replace(/[.…\s]+$/, '');
  const lead = head.toLowerCase().includes(t.name.toLowerCase().split(' ')[0]) ? head : `${t.name}: ${head[0].toLowerCase() === head[0] || /^([A-Z][A-Z0-9]|\w+ \d)/.test(head) ? head : head[0].toLowerCase() + head.slice(1)}`;
  for (const e of end) if (`${lead}. ${e}`.length <= 158) return `${lead}. ${e}`;
  return `${head}. ${end.at(-1)}`;
}

function questions(t, g) {
  const q = [...(g.faq ?? []), ...(FAQ[t.slug] ?? [])];
  if (t.slug === 'http-client') q.push(['Is my request private?', 'The request goes straight from your browser to the address you enter. It does not pass through a Dropkit server.']);
  else if (g.kind === 'file') {
    if (g.accept && g.accept !== 'PDF files') q.push([`Which files can I use with ${t.name}?`, `It opens ${g.accept}.${g.many ? ' You can add several at once.' : ''}`]);
    q.push(['Are my files uploaded?', 'No. Your browser does the work on your own device, and the files are never sent to a server.']);
  } else if (g.kind !== 'live') q.push(['Is what I enter sent anywhere?', 'No. The tool runs in your browser, and what you enter stays on your device.']);
  q.push([`Is ${t.name} free?`, 'Yes. It is free to use, with no account, and nothing is added to your results.']);
  return q;
}

/* ---------- write ---------- */
const LEARN = {}; // tool → guides that use it
for (const [slug, a] of Object.entries(ARTICLES)) {
  const linked = [...JSON.stringify(a.body).matchAll(/\]\(([a-z0-9-]+)\)/g)].map((m) => m[1]);
  for (const s of [...a.tools, ...linked]) if (!TOOLS.some((t) => t.slug === s)) { console.error(`Guide ${slug} links to an unknown tool: ${s}`); process.exit(1); }
  for (const s of new Set([...a.tools, ...linked])) (LEARN[s] ??= []).push([slug, a.title]);
}
const byCat = {}; const missing = []; let examples = 0;
for (const t of TOOLS) {
  const group = MANIFEST[t.slug]; let g;
  if (CUSTOM[t.slug]) { const c = CUSTOM[t.slug]; g = { ...c, kind: c.accept && !/^text/.test(c.accept) && !/tex/.test(c.accept) ? 'file' : 'text' }; }
  else if (group) { const d = DEFS[group][t.slug]; g = engineGuide(t.slug, group, d); g.example = await example(t.slug, d); } else { missing.push(t.slug); continue; }
  if (g.example) examples++;
  const { steps, accept, opts = [], example: ex } = g;
  (byCat[t.cat] ??= {})[t.slug] = {
    title: title(t, g.kind), desc: describe(t, g), steps, ...(accept ? { accept } : {}), ...(opts.length ? { opts: opts.slice(0, 12) } : {}),
    ...(FORMULA[t.slug] ? { formula: FORMULA[t.slug] } : {}), ...(ex ? { example: ex } : {}), faq: questions(t, g),
    ...(LEARN[t.slug] ? { learn: LEARN[t.slug] } : {}),
  };
}
if (missing.length) { console.error(`No page copy for: ${missing.join(', ')}. Add them to scripts/content/custom.mjs.`); process.exit(1); }
for (const k of [...Object.keys(FAQ), ...Object.keys(FORMULA), ...Object.keys(TITLES), ...Object.keys(CUSTOM)]) if (!TOOLS.some((t) => t.slug === k)) console.warn('Copy for an unknown tool:', k);
mkdirSync(new URL('src/data/guide/', root), { recursive: true });
for (const [cat, o] of Object.entries(byCat)) writeFileSync(new URL(`src/data/guide/${cat}.json`, root), `${JSON.stringify(o)}\n`);
writeFileSync(new URL('src/data/guide/learn.json', root), `${JSON.stringify(ARTICLES)}\n`);
console.log(`content: ${Object.keys(ARTICLES).length} guides, ${TOOLS.length} tool guides, ${examples} with a worked example`);
process.exit(0);
