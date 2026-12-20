// PdfOps-engine definitions. def = { files: 1 | 2 | 'many', params, run(files, p) => result, live, button }.
import { PDFDocument, StandardFonts, rgb, degrees, PDFName, PDFDict, PDFArray, PDFRawStream, PDFRef, PDFString, PDFHexString } from 'pdf-lib';
import { baseName, fmtBytes, toBlob, escHtml } from '../../lib/util.js';
import { hex2rgb } from '../../lib/imgfx.js';

const pdfx = () => import('../../lib/pdfx.js');
const PDF_MIME = 'application/pdf';
const blobOf = (bytes) => new Blob([bytes], { type: PDF_MIME });

async function load(file, opts = {}) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  try { return await PDFDocument.load(bytes, { updateMetadata: false, ...opts }); }
  catch (e) {
    if (/encrypt/i.test(e.message)) throw new Error(`${file.name} is password-protected. Use Unlock PDF first.`);
    throw new Error(`${file.name} could not be read as a PDF.`);
  }
}
/** Saves a document and returns a result with a download button and size stats. */
async function out(doc, name, file, extra = {}) {
  doc.setProducer('Dropkit by Krudex'); doc.setModificationDate(new Date());
  const bytes = await doc.save({ useObjectStreams: true });
  const stats = [['Pages', doc.getPageCount()], ['Size', fmtBytes(bytes.length)]];
  if (file) stats.push(['Original', fmtBytes(file.size)]);
  return { stats, downloads: [[blobOf(bytes), name, `Download ${name}`]], noteKind: 'ok', note: extra.note ?? 'Done. Your file is ready.', ...extra, ...(extra.stats ? { stats: extra.stats } : {}) };
}
const fname = (file, suffix) => `${baseName(file.name)}${suffix}.pdf`;

/** Parses "1-3, 5, 8-", "odd", "even", "last" into 0-based indices (in the order given). */
export function parsePages(str, n, { allowEmpty = false } = {}) {
  const s = String(str ?? '').trim().toLowerCase();
  if (!s) { if (allowEmpty) return []; return [...Array(n).keys()]; }
  if (s === 'all') return [...Array(n).keys()];
  if (s === 'odd') return [...Array(n).keys()].filter((i) => i % 2 === 0);
  if (s === 'even') return [...Array(n).keys()].filter((i) => i % 2 === 1);
  const res = [];
  for (const part of s.split(/[,;\s]+/).filter(Boolean)) {
    const m = part.replace(/last/g, String(n)).match(/^(\d+)?\s*(-)?\s*(\d+)?$/);
    if (!m || (!m[1] && !m[3])) throw new Error(`“${part}” is not a page or range (examples: 3, 2-5, 8-, last).`);
    const a = m[1] ? +m[1] : 1, b = m[2] ? (m[3] ? +m[3] : n) : a;
    if (a < 1 || b > n) throw new Error(`Page ${a < 1 ? a : b} does not exist. This PDF has ${n} pages.`);
    if (a <= b) for (let i = a; i <= b; i++) res.push(i - 1); else for (let i = a; i >= b; i--) res.push(i - 1);
  }
  return res;
}
const pagesOpt = (label = 'Pages', def = '', placeholder = 'All pages · e.g. 1-3, 5, 8-') => ({ k: 'pages', type: 'text', label, def, placeholder });

async function pick(file, indices, name, note) {
  const src = await load(file), doc = await PDFDocument.create();
  (await doc.copyPages(src, indices)).forEach((pg) => doc.addPage(pg));
  copyInfo(src, doc);
  return out(doc, name, file, { note });
}
function copyInfo(src, doc) { try { const t = src.getTitle(); if (t) doc.setTitle(t); const a = src.getAuthor(); if (a) doc.setAuthor(a); } catch { /* none */ } }

/* ---------- stamping (rotation aware) ---------- */
const POS = [['tl', 'Top left'], ['tc', 'Top center'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['bc', 'Bottom center'], ['br', 'Bottom right']];
const posOpt = (def = 'bc') => ({ k: 'pos', type: 'select', label: 'Position', options: POS, def, dropdown: true });
/** Visual (as displayed) size of a page, taking /Rotate into account. */
function visSize(page) { const { width, height } = page.getSize(); const r = ((page.getRotation().angle % 360) + 360) % 360; return r % 180 ? [height, width, r] : [width, height, r]; }
/** Converts visual coordinates (origin bottom-left of the displayed page) to page space + text rotation. */
function toPage(page, X, Y) {
  const { width: W, height: H } = page.getSize(); const r = ((page.getRotation().angle % 360) + 360) % 360; const mb = page.getMediaBox();
  let x = X, y = Y;
  if (r === 90) { x = W - Y; y = X; } else if (r === 180) { x = W - X; y = H - Y; } else if (r === 270) { x = Y; y = H - X; }
  return { x: x + mb.x, y: y + mb.y, rotate: degrees(r) };
}
/** Keeps only characters the standard font can encode. */
function safeText(font, s) {
  const set = new Set(font.getCharacterSet());
  return [...String(s)].map((ch) => { if (set.has(ch.codePointAt(0))) return ch; const b = ch.normalize('NFKD').replace(/[̀-ͯ]/g, ''); return b && [...b].every((c) => set.has(c.codePointAt(0))) ? b : ch === '–' || ch === '—' ? '-' : /\s/.test(ch) ? ' ' : '?'; }).join('');
}
function drawAt(page, text, pos, { font, size, color, margin, opacity = 1 }) {
  const [VW, VH] = visSize(page); const t = safeText(font, text); const w = font.widthOfTextAtSize(t, size);
  const X = pos[1] === 'l' ? margin : pos[1] === 'r' ? VW - margin - w : (VW - w) / 2;
  const Y = pos[0] === 't' ? VH - margin - size * 0.8 : margin;
  const { x, y, rotate } = toPage(page, X, Y);
  page.drawText(t, { x, y, size, font, color, rotate, opacity });
}
const FONTS = [['Helvetica', 'Helvetica'], ['HelveticaBold', 'Helvetica Bold'], ['TimesRoman', 'Times'], ['TimesRomanBold', 'Times Bold'], ['Courier', 'Courier']];
const fontOpt = { k: 'font', type: 'select', label: 'Font', options: FONTS, dropdown: true };
const colorOf = (hex) => { const [r, g, b] = hex2rgb(hex || '#000000'); return rgb(r / 255, g / 255, b / 255); };
const fmtTpl = (tpl, v) => tpl.replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? v[k] : m));
function fmtDate(d, f) {
  const p = (n) => String(n).padStart(2, '0');
  switch (f) {
    case 'iso': return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    case 'us': return `${p(d.getMonth() + 1)}/${p(d.getDate())}/${d.getFullYear()}`;
    case 'eu': return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
    case 'long': return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    case 'longtime': return `${d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })} ${p(d.getHours())}:${p(d.getMinutes())}`;
    default: return d.toLocaleDateString();
  }
}
const DATE_FMT = [['iso', '2026-12-10'], ['us', '12/10/2026'], ['eu', '10/12/2026'], ['long', 'December 10, 2026'], ['longtime', 'December 10, 2026 14:30']];

/* ---------- rendering ---------- */
async function render(file, p, mime, ext) {
  const { openPdf, renderPage } = await pdfx();
  const doc = await openPdf(file, p.password || undefined);
  const idx = parsePages(p.pages, doc.numPages);
  if (idx.length > 300) throw new Error('Choose 300 pages or fewer at a time.');
  const scale = (+p.dpi || 150) / 72; const images = [];
  for (const i of idx) {
    const c = await renderPage(doc, i + 1, scale, mime === 'image/png' && p.transparent ? null : '#ffffff');
    const blob = await toBlob(c, mime, (p.q ?? 90) / 100);
    if (mime === 'image/webp' && blob.type !== 'image/webp') throw new Error('This browser cannot encode WebP. Use PDF to PNG or PDF to JPG instead.');
    images.push({ name: `${baseName(file.name)}-page-${String(i + 1).padStart(String(doc.numPages).length, '0')}.${ext}`, blob, caption: `${c.width}×${c.height}` });
  }
  doc.destroy();
  return { images, zipName: `${baseName(file.name)}-${ext}.zip`, stats: [['Pages rendered', images.length], ['Resolution', `${p.dpi} DPI`], ['Total size', fmtBytes(images.reduce((a, x) => a + x.blob.size, 0))]] };
}
const dpiOpt = { k: 'dpi', type: 'select', label: 'Resolution', options: [['72', '72 DPI (screen)'], ['150', '150 DPI'], ['200', '200 DPI'], ['300', '300 DPI (print)'], ['600', '600 DPI']], def: '150', dropdown: true };
const pwOpt = { k: 'password', type: 'password', label: 'Password (if protected)', placeholder: 'Leave blank if none' };
const renderDef = (mime, ext, extra = []) => ({ params: [dpiOpt, pagesOpt(), ...extra, pwOpt], button: 'Convert', run: ([f], p) => render(f, p, mime, ext) });

/* ---------- low-level inspection ---------- */
const nm = (v) => (v instanceof PDFName ? v.decodeText?.() ?? v.toString().slice(1) : v == null ? '' : String(v));
const str = (v) => (v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : v == null ? '' : String(v));
const look = (doc, v) => (v instanceof PDFRef ? doc.context.lookup(v) : v);
const dictOf = (o) => (o instanceof PDFDict ? o : o instanceof PDFRawStream || o?.dict ? o.dict : null);
function objects(doc) { return doc.context.enumerateIndirectObjects(); }
function fontsOf(doc) {
  const fonts = []; const files = new Map();
  for (const [ref, o] of objects(doc)) {
    const d = dictOf(o); if (!d) continue;
    if (nm(d.get(PDFName.of('Type'))) === 'Font' && nm(d.get(PDFName.of('Subtype'))) !== 'Type0') {
      const fdesc = look(doc, d.get(PDFName.of('FontDescriptor')));
      const ff = fdesc instanceof PDFDict ? ['FontFile', 'FontFile2', 'FontFile3'].find((k) => fdesc.get(PDFName.of(k))) : null;
      fonts.push({ ref: ref.toString(), base: nm(d.get(PDFName.of('BaseFont'))), sub: nm(d.get(PDFName.of('Subtype'))), enc: nm(look(doc, d.get(PDFName.of('Encoding')))) || '—', embedded: !!ff || nm(d.get(PDFName.of('Subtype'))) === 'Type3', file: ff });
      if (ff) files.set(fdesc.get(PDFName.of(ff)).toString(), d);
    }
  }
  return { fonts, files };
}
function imagesOf(doc) {
  const res = [];
  for (const [ref, o] of objects(doc)) {
    if (!(o instanceof PDFRawStream)) continue; const d = o.dict;
    if (nm(d.get(PDFName.of('Subtype'))) !== 'Image') continue;
    let cs = look(doc, d.get(PDFName.of('ColorSpace'))); let csName = cs instanceof PDFArray ? nm(cs.get(0)) : nm(cs);
    if (csName === 'ICCBased' && cs instanceof PDFArray) { const icc = look(doc, cs.get(1)); const n = icc?.dict?.get(PDFName.of('N'))?.asNumber?.(); csName = `ICCBased (${n === 4 ? 'CMYK' : n === 1 ? 'Gray' : 'RGB'})`; }
    if (d.get(PDFName.of('ImageMask'))?.toString() === 'true') csName = 'Stencil mask';
    const filt = look(doc, d.get(PDFName.of('Filter')));
    res.push({ ref: ref.toString(), w: d.get(PDFName.of('Width'))?.asNumber?.() ?? 0, h: d.get(PDFName.of('Height'))?.asNumber?.() ?? 0, cs: csName || '—', bpc: d.get(PDFName.of('BitsPerComponent'))?.asNumber?.() ?? '—', filter: filt instanceof PDFArray ? filt.asArray().map(nm).join(', ') : nm(filt) || 'none', size: o.contents.length });
  }
  return res;
}
function annotsOf(doc) {
  const counts = {}; let links = 0;
  doc.getPages().forEach((pg) => {
    const a = look(doc, pg.node.get(PDFName.of('Annots'))); if (!(a instanceof PDFArray)) return;
    for (const r of a.asArray()) { const d = look(doc, r); if (!(d instanceof PDFDict)) continue; const t = nm(d.get(PDFName.of('Subtype'))) || 'Unknown'; counts[t] = (counts[t] ?? 0) + 1; if (t === 'Link') links++; }
  });
  return { counts, links };
}
function headerVersion(bytes) { const head = new TextDecoder('latin1').decode(bytes.slice(0, 1024)); return { v: head.match(/%PDF-(\d\.\d)/)?.[1] ?? '?', lin: /\/Linearized/.test(head) }; }
const paperName = (w, h) => {
  const mm = (v) => Math.round((v * 25.4) / 72); const [a, b] = [mm(Math.min(w, h)), mm(Math.max(w, h))];
  const P = { A0: [841, 1189], A1: [594, 841], A2: [420, 594], A3: [297, 420], A4: [210, 297], A5: [148, 210], A6: [105, 148], B4: [250, 353], B5: [176, 250], Letter: [216, 279], Legal: [216, 356], Tabloid: [279, 432], Executive: [184, 267], 'Slide 16:9': [254, 143] };
  for (const [k, [x, y]] of Object.entries(P)) if (Math.abs(a - Math.min(x, y)) <= 2 && Math.abs(b - Math.max(x, y)) <= 2) return k;
  return 'Custom';
};
const ptmm = (v) => `${(v * 25.4 / 72).toFixed(1)}`;
const rawEncrypted = (bytes) => /\/Encrypt\s*\d+\s+\d+\s+R|\/Encrypt\s*<</.test(new TextDecoder('latin1').decode(bytes.length > 4e6 ? bytes.slice(-2e6) : bytes));
async function loadAny(file, { allowEncrypted = false } = {}) {
  const bytes = new Uint8Array(await file.arrayBuffer()); let doc;
  try { doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }); } catch { if (rawEncrypted(bytes)) throw new Error(`${file.name} is password-protected. Use Unlock PDF first.`); throw new Error(`${file.name} could not be read as a PDF.`); }
  if (doc.isEncrypted && !allowEncrypted) throw new Error(`${file.name} is password-protected. Use Unlock PDF first.`);
  return { doc, bytes };
}

/* ---------- imposition ---------- */
const PAPER = { a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008], a3: [841.89, 1190.55], a5: [419.53, 595.28] };
const paperOpt = (def = 'a4', extra = []) => ({ k: 'paper', type: 'select', label: 'Sheet size', options: [...extra, ['a4', 'A4'], ['letter', 'Letter'], ['legal', 'Legal'], ['a3', 'A3'], ['a5', 'A5']], def, dropdown: true });
/** Draws an embedded page (with its source rotation) fitted into a box. */
function place(page, emb, rot, bx, by, bw, bh, { fit = 'fit', border } = {}) {
  const r = ((rot % 360) + 360) % 360; const vw = r % 180 ? emb.height : emb.width, vh = r % 180 ? emb.width : emb.height;
  const s = fit === 'stretch' ? null : Math.min(bw / vw, bh / vh);
  const sx = s ?? (r % 180 ? bh / emb.width : bw / emb.width), sy = s ?? (r % 180 ? bw / emb.height : bh / emb.height);
  const dw = (r % 180 ? emb.height * sy : emb.width * sx), dh = (r % 180 ? emb.width * sx : emb.height * sy);
  const x = bx + (bw - dw) / 2, y = by + (bh - dh) / 2;
  const opts = { xScale: sx, yScale: sy };
  if (r === 0) page.drawPage(emb, { ...opts, x, y });
  else if (r === 90) page.drawPage(emb, { ...opts, x, y: y + dh, rotate: degrees(-90) });
  else if (r === 180) page.drawPage(emb, { ...opts, x: x + dw, y: y + dh, rotate: degrees(180) });
  else page.drawPage(emb, { ...opts, x: x + dw, y, rotate: degrees(90) });
  if (border) page.drawRectangle({ x, y, width: dw, height: dh, borderColor: rgb(0.6, 0.6, 0.65), borderWidth: 0.5 });
}
async function embedAll(doc, src) { const pages = src.getPages(); const embs = await doc.embedPages(pages); return pages.map((pg, i) => ({ emb: embs[i], rot: pg.getRotation().angle, vis: visSize(pg) })); }
const MM = 72 / 25.4;

/* ---------- qpdf ---------- */
async function qpdfRun(file, args, name, note) {
  const { runQpdf } = await pdfx();
  const bytes = await runQpdf(new Uint8Array(await file.arrayBuffer()), args);
  return { stats: [['Size', fmtBytes(bytes.length)], ['Original', fmtBytes(file.size)]], downloads: [[blobOf(bytes), name, `Download ${name}`]], note, noteKind: 'ok' };
}
const PERMS = [{ k: 'print', type: 'check', label: 'Allow printing', def: true }, { k: 'copy', type: 'check', label: 'Allow copying text', def: true }, { k: 'modify', type: 'check', label: 'Allow editing', def: false }, { k: 'annotate', type: 'check', label: 'Allow comments & forms', def: true }];
const permArgs = (p) => [`--print=${p.print ? 'full' : 'none'}`, `--extract=${p.copy ? 'y' : 'n'}`, `--modify=${p.modify ? 'all' : p.annotate ? 'annotate' : 'none'}`, `--annotate=${p.annotate ? 'y' : 'n'}`];
const randPw = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'[b % 57]).join('');

/* ---------- text ---------- */
async function allText(file, p = {}) {
  const { openPdf, pageText } = await pdfx(); const doc = await openPdf(file, p.password || undefined);
  const idx = parsePages(p.pages, doc.numPages); const pages = [];
  for (const i of idx) pages.push({ n: i + 1, text: await pageText(doc, i + 1) });
  const total = doc.numPages; doc.destroy(); return { pages, total };
}
const countWords = (s) => (s.match(/[\p{L}\p{N}’'-]+/gu) ?? []).length;

export const defs = {
  /* ===== organize ===== */
  'pdf-extract': { params: [{ ...pagesOpt('Pages to keep', '', 'e.g. 1-3, 5, 8-'), def: '1' }], button: 'Extract pages',
    run: async ([f], p) => { const src = await load(f); const idx = parsePages(p.pages, src.getPageCount()); return pick(f, idx, fname(f, '-extract'), `Extracted ${idx.length} of ${src.getPageCount()} pages.`); } },
  'pdf-delete-pages': { params: [{ k: 'pages', type: 'text', label: 'Pages to delete', placeholder: 'e.g. 2, 4-6, last' }], button: 'Delete pages',
    run: async ([f], p) => { const src = await load(f); const n = src.getPageCount(); const del = new Set(parsePages(p.pages, n, { allowEmpty: true })); if (!del.size) throw new Error('Enter the pages to delete.'); if (del.size >= n) throw new Error('That would delete every page.'); return pick(f, [...Array(n).keys()].filter((i) => !del.has(i)), fname(f, '-edited'), `Removed ${del.size} page${del.size > 1 ? 's' : ''}; ${n - del.size} remain.`); } },
  'pdf-delete-blank': {
    params: [
      { k: 'tol', type: 'select', label: 'Treat as blank', options: [['0.002', 'Only fully blank pages'], ['0.01', 'Nearly blank (scanner specks)'], ['0.03', 'Mostly blank (stray marks)']], def: '0.01' },
      { k: 'pages', type: 'text', label: 'Also remove (optional)', placeholder: 'e.g. 2-4, 9' },
    ],
    button: 'Find and remove blank pages',
    run: async ([f], p) => {
      const src = await load(f); const n = src.getPageCount();
      const { openPdf, renderPage } = await pdfx(); const doc = await openPdf(f);
      const tol = +p.tol || 0.01; const blank = new Set();
      try {
        for (let i = 1; i <= n; i++) {
          const c = await renderPage(doc, i, 0.4); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          let ink = 0; for (let k = 0; k < d.length; k += 4) if (d[k] < 235 || d[k + 1] < 235 || d[k + 2] < 235) ink++;
          if (ink / (d.length / 4) <= tol) blank.add(i - 1);
        }
      } finally { doc.destroy(); }
      for (const i of parsePages(p.pages, n, { allowEmpty: true })) blank.add(i);
      if (!blank.size) return { note: `No blank pages found in ${n} page${n > 1 ? 's' : ''}. Nothing to remove.`, noteKind: 'ok', stats: [['Pages', n], ['Blank', 0]] };
      if (blank.size >= n) throw new Error('Every page looks blank, so nothing would be left.');
      const list = [...blank].sort((a, b) => a - b).map((i) => i + 1).join(', ');
      return pick(f, [...Array(n).keys()].filter((i) => !blank.has(i)), fname(f, '-no-blanks'), `Removed ${blank.size} page${blank.size > 1 ? 's' : ''} (${list}); ${n - blank.size} remain.`);
    } },
  'pdf-duplicate': { params: [pagesOpt('Pages to duplicate', '', 'All pages · e.g. 1, 3-4'), { k: 'times', type: 'number', label: 'Copies of each', def: 1, min: 1, max: 20 }, { k: 'where', type: 'select', label: 'Place copies', options: [['after', 'Right after each page'], ['end', 'At the end']] }], button: 'Duplicate',
    run: async ([f], p) => { const src = await load(f); const n = src.getPageCount(); const sel = new Set(parsePages(p.pages, n)); const t = Math.max(1, Math.min(20, +p.times || 1)); const order = [];
      for (let i = 0; i < n; i++) { order.push(i); if (p.where === 'after' && sel.has(i)) for (let k = 0; k < t; k++) order.push(i); }
      if (p.where === 'end') for (let k = 0; k < t; k++) for (const i of [...sel].sort((a, b) => a - b)) order.push(i);
      return pick(f, order, fname(f, '-duplicated'), `${order.length} pages (was ${n}).`); } },
  'pdf-reverse': { button: 'Reverse order', run: async ([f]) => { const src = await load(f); const n = src.getPageCount(); return pick(f, [...Array(n).keys()].reverse(), fname(f, '-reversed'), `Reversed ${n} pages.`); } },
  'pdf-extract-odd-even': { params: [{ k: 'which', type: 'select', label: 'Keep', options: [['odd', 'Odd pages (1, 3, 5…)'], ['even', 'Even pages (2, 4, 6…)'], ['both', 'Both, as two files']] }, { k: 'rev', type: 'check', label: 'Reverse order (for back-side scans)' }], button: 'Extract',
    run: async ([f], p) => {
      const src = await load(f); const n = src.getPageCount();
      const make = async (k) => { const idx = parsePages(k, n); if (p.rev) idx.reverse(); const d = await PDFDocument.create(); (await d.copyPages(src, idx)).forEach((x) => d.addPage(x)); return { bytes: await d.save(), count: idx.length }; };
      const kinds = p.which === 'both' ? ['odd', 'even'] : [p.which]; const downloads = []; const stats = [];
      for (const k of kinds) { const r = await make(k); if (!r.count) continue; downloads.push([blobOf(r.bytes), fname(f, `-${k}`), `Download ${k} pages (${r.count})`]); stats.push([`${k[0].toUpperCase() + k.slice(1)} pages`, r.count]); }
      if (!downloads.length) throw new Error('This PDF has no pages of that kind.');
      return { downloads, stats, note: 'Done.', noteKind: 'ok' };
    } },
  'pdf-interleave': { files: 2, labels: ['F', 'B'], hint: 'Add the fronts PDF, then the backs PDF', params: [{ k: 'rev', type: 'check', label: 'Backs were scanned in reverse order', def: true }], button: 'Merge scans',
    run: async ([a, b], p) => {
      const A = await load(a), B = await load(b); const doc = await PDFDocument.create();
      const pa = await doc.copyPages(A, A.getPageIndices()); let pb = await doc.copyPages(B, B.getPageIndices()); if (p.rev) pb = pb.reverse();
      for (let i = 0; i < Math.max(pa.length, pb.length); i++) { if (pa[i]) doc.addPage(pa[i]); if (pb[i]) doc.addPage(pb[i]); }
      return out(doc, `${baseName(a.name)}-duplex.pdf`, null, { note: pa.length !== pb.length ? `Note: the files have different page counts (${pa.length} vs ${pb.length}); extra pages were appended.` : `Interleaved ${pa.length + pb.length} pages.` });
    } },

  /* ===== convert to images ===== */
  'pdf-to-images': { params: [{ k: 'fmt', type: 'select', label: 'Format', options: [['image/png', 'PNG'], ['image/jpeg', 'JPEG'], ['image/webp', 'WebP']] }, dpiOpt, { k: 'q', type: 'range', label: 'Quality', min: 30, max: 100, def: 90, suffix: '%', show: (v) => v.fmt !== 'image/png' }, pagesOpt(), pwOpt], button: 'Convert',
    run: ([f], p) => render(f, p, p.fmt, { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[p.fmt]) },
  'pdf-to-jpg': renderDef('image/jpeg', 'jpg', [{ k: 'q', type: 'range', label: 'Quality', min: 30, max: 100, def: 90, suffix: '%' }]),
  'pdf-to-png': renderDef('image/png', 'png', [{ k: 'transparent', type: 'check', label: 'Transparent background' }]),
  'pdf-to-webp': renderDef('image/webp', 'webp', [{ k: 'q', type: 'range', label: 'Quality', min: 30, max: 100, def: 85, suffix: '%' }]),
  'pdf-images': { params: [pagesOpt(), { k: 'min', type: 'number', label: 'Skip images smaller than (px)', def: 16 }, { k: 'fmt', type: 'select', label: 'Save as', options: [['image/png', 'PNG'], ['image/jpeg', 'JPEG']] }, pwOpt], button: 'Extract images',
    run: async ([f], p) => {
      const { openPdf, pageImages } = await pdfx(); const doc = await openPdf(f, p.password || undefined); const images = [];
      for (const i of parsePages(p.pages, doc.numPages)) { const cs = await pageImages(doc, i + 1); let k = 0;
        for (const c of cs) { if (c.width < (+p.min || 0) || c.height < (+p.min || 0)) continue; k++; images.push({ name: `page${i + 1}-img${k}.${p.fmt === 'image/png' ? 'png' : 'jpg'}`, blob: await toBlob(c, p.fmt, 0.92), caption: `${c.width}×${c.height}` }); } }
      doc.destroy();
      if (!images.length) return { note: 'No embedded raster images were found on those pages. (Vector graphics are not images; use PDF to PNG to capture them.)' };
      return { images, zipName: `${baseName(f.name)}-images.zip`, stats: [['Images', images.length]] };
    } },

  /* ===== text ===== */
  'pdf-to-text': { params: [pagesOpt(), { k: 'sep', type: 'check', label: 'Mark page breaks', def: true }, pwOpt], live: true,
    run: async ([f], p) => { const { pages, total } = await allText(f, p); const text = pages.map((x) => (p.sep ? `--- Page ${x.n} ---\n` : '') + x.text).join('\n\n');
      const empty = pages.filter((x) => !x.text.trim()).length;
      return { stats: [['Pages', `${pages.length} / ${total}`], ['Words', countWords(text).toLocaleString()], ['Characters', text.length.toLocaleString()]], note: empty === pages.length ? 'No text layer found. This looks like a scanned PDF (images only).' : empty ? `${empty} page(s) have no text layer (probably scanned).` : null, text, label: 'Extracted text', downloadName: `${baseName(f.name)}.txt` }; } },
  'pdf-word-counter': { params: [pwOpt], live: true,
    run: async ([f], p) => { const { pages } = await allText(f, p); const per = pages.map((x) => [x.n, countWords(x.text), x.text.replace(/\s/g, '').length, x.text.length]);
      const w = per.reduce((a, r) => a + r[1], 0), c = per.reduce((a, r) => a + r[3], 0), cn = per.reduce((a, r) => a + r[2], 0);
      const all = pages.map((x) => x.text).join('\n'); const sent = all.split(/[.!?]+(?:\s|$)/).filter((s) => s.trim().length > 1).length;
      return { stats: [['Words', w.toLocaleString()], ['Characters', c.toLocaleString()], ['No spaces', cn.toLocaleString()], ['Pages', pages.length], ['Sentences', sent.toLocaleString()], ['Reading time', `${Math.max(1, Math.round(w / 230))} min`], ['Speaking time', `${Math.max(1, Math.round(w / 130))} min`], ['Avg words / page', Math.round(w / Math.max(1, pages.length))]],
        table: { title: 'Per page', head: ['Page', 'Words', 'Characters (no spaces)', 'Characters'], rows: per.map((r) => r.map((x) => x.toLocaleString())) } }; } },
  'pdf-to-html': { params: [pagesOpt(), pwOpt], button: 'Convert to HTML',
    run: async ([f], p) => {
      const { openPdf, pageItems } = await pdfx(); const doc = await openPdf(f, p.password || undefined); const body = [];
      for (const i of parsePages(p.pages, doc.numPages)) {
        const { items } = await pageItems(doc, i + 1); const lines = [];
        for (const it of items) { if (!it.str) continue; const y = Math.round(it.transform[5]); const h = Math.abs(it.transform[3]) || it.height || 10; const last = lines[lines.length - 1];
          if (last && Math.abs(last.y - y) < h * 0.5) { last.t += (it.transform[4] - last.x > 1 && !last.t.endsWith(' ') && !it.str.startsWith(' ') ? ' ' : '') + it.str; last.x = it.transform[4] + it.width; last.h = Math.max(last.h, h); }
          else lines.push({ y, x: it.transform[4] + it.width, h, t: it.str }); }
        const hs = lines.map((l) => l.h).sort((a, b) => a - b); const med = hs[Math.floor(hs.length / 2)] || 10;
        body.push(`<section data-page="${i + 1}">`); let para = []; let prevY = null;
        const flush = () => { if (para.length) body.push(`<p>${escHtml(para.join(' ').replace(/-\s+(?=\p{Ll})/gu, ''))}</p>`); para = []; };
        for (const l of lines) { const t = l.t.trim(); if (!t) continue;
          if (l.h > med * 1.25 && t.length < 140) { flush(); body.push(`<h${l.h > med * 1.7 ? 1 : l.h > med * 1.4 ? 2 : 3}>${escHtml(t)}</h${l.h > med * 1.7 ? 1 : l.h > med * 1.4 ? 2 : 3}>`); }
          else { if (prevY != null && prevY - l.y > l.h * 1.8) flush(); if (/^([•●▪◦\-–*]|\d+[.)])\s/.test(t)) { flush(); body.push(`<p class="li">${escHtml(t)}</p>`); } else para.push(t); }
          prevY = l.y; }
        flush(); body.push('</section>');
      }
      doc.destroy();
      const html = `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escHtml(baseName(f.name))}</title>\n<style>body{font:16px/1.6 system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;color:#1a1a1a}section+section{border-top:1px dashed #ccc;margin-top:32px;padding-top:24px}.li{margin:.2em 0 .2em 1em}</style>\n</head>\n<body>\n${body.join('\n')}\n</body>\n</html>\n`;
      return { iframe: html, sandbox: '', height: 460, text: html, label: 'HTML', mime: 'text/html', downloadName: `${baseName(f.name)}.html` };
    } },

  /* ===== metadata & inspection ===== */
  'pdf-inspector': { params: [
      { k: 'title', type: 'text', label: 'New title', placeholder: 'Leave blank to keep' }, { k: 'author', type: 'text', label: 'New author', placeholder: 'Leave blank to keep' },
      { k: 'subject', type: 'text', label: 'New subject', placeholder: 'Leave blank to keep' }, { k: 'keywords', type: 'text', label: 'New keywords (comma separated)', placeholder: 'Leave blank to keep' },
      { k: 'creator', type: 'text', label: 'New creator app', placeholder: 'Leave blank to keep' }, { k: 'lang', type: 'text', label: 'New language (e.g. en-US)', placeholder: 'Leave blank to keep' }],
    button: 'Read / update metadata',
    run: async ([f], p) => {
      const doc = await load(f); const d = (x) => (x ? x.toLocaleString() : null);
      const rows = [['Title', doc.getTitle()], ['Author', doc.getAuthor()], ['Subject', doc.getSubject()], ['Keywords', doc.getKeywords()], ['Creator', doc.getCreator()], ['Producer', doc.getProducer()], ['Created', d(doc.getCreationDate())], ['Modified', d(doc.getModificationDate())], ['Language', str(doc.catalog.get(PDFName.of('Lang')))], ['Pages', doc.getPageCount()]];
      const changed = ['title', 'author', 'subject', 'keywords', 'creator', 'lang'].filter((k) => String(p[k] ?? '').trim());
      if (!changed.length) return { rows, rowsTitle: 'Current metadata', note: 'Fill in any field above and run again to save a copy with new metadata.' };
      if (p.title) doc.setTitle(p.title.trim(), { showInWindowTitleBar: true }); if (p.author) doc.setAuthor(p.author.trim()); if (p.subject) doc.setSubject(p.subject.trim());
      if (p.keywords) doc.setKeywords(p.keywords.split(',').map((s) => s.trim()).filter(Boolean)); if (p.creator) doc.setCreator(p.creator.trim()); if (p.lang) doc.setLanguage(p.lang.trim());
      return { rows, rowsTitle: 'Previous metadata', ...(await out(doc, fname(f, ''), f, { note: `Updated: ${changed.join(', ')}.` })) };
    } },
  'pdf-remove-metadata': { button: 'Remove metadata',
    run: async ([f]) => {
      const doc = await load(f); const before = [['Title', doc.getTitle()], ['Author', doc.getAuthor()], ['Subject', doc.getSubject()], ['Keywords', doc.getKeywords()], ['Creator', doc.getCreator()], ['Producer', doc.getProducer()], ['Created', doc.getCreationDate()?.toLocaleString()], ['Modified', doc.getModificationDate()?.toLocaleString()]];
      const hadXmp = !!doc.catalog.get(PDFName.of('Metadata'));
      const info = doc.context.trailerInfo.Info; if (info) { const id = look(doc, info); if (id instanceof PDFDict) for (const k of id.keys()) id.delete(k); }
      doc.catalog.delete(PDFName.of('Metadata')); doc.catalog.delete(PDFName.of('PieceInfo'));
      for (const pg of doc.getPages()) { pg.node.delete(PDFName.of('PieceInfo')); pg.node.delete(PDFName.of('Metadata')); }
      for (const [, o] of objects(doc)) { const dd = dictOf(o); if (dd && nm(dd.get(PDFName.of('Type'))) === 'Metadata') dd.delete(PDFName.of('Type')); }
      const bytes = await doc.save({ useObjectStreams: true, updateFieldAppearances: false });
      return { rows: before.map(([k, v]) => [k, v || '—']), rowsTitle: 'Removed', note: `Metadata stripped${hadXmp ? ' (including XMP)' : ''}.`, noteKind: 'ok', stats: [['Size', fmtBytes(bytes.length)]], downloads: [[blobOf(bytes), fname(f, '-clean'), 'Download clean PDF']] };
    } },
  'pdf-page-counter': { files: 'many', live: true, hint: 'One or more PDFs',
    run: async (files) => { const rows = []; let total = 0;
      for (const f of files) { try { const { doc } = await loadAny(f); const pages = doc.getPages(); total += pages.length; const sizes = {}; let land = 0;
        for (const pg of pages) { const [w, h] = visSize(pg); const k = paperName(w, h); sizes[k] = (sizes[k] ?? 0) + 1; if (w > h) land++; }
        rows.push([f.name, pages.length, Object.entries(sizes).map(([k, v]) => `${k} ×${v}`).join(', '), land ? `${pages.length - land} portrait, ${land} landscape` : 'All portrait', fmtBytes(f.size)]); }
      catch { rows.push([f.name, 'Unreadable', '', '', fmtBytes(f.size)]); } }
      return { big: ['Total pages', total.toLocaleString()], table: { head: ['File', 'Pages', 'Paper sizes', 'Orientation', 'Size'], rows } }; } },
  'pdf-page-dimensions': { live: true, params: [{ k: 'unit', type: 'select', label: 'Units', options: [['mm', 'mm'], ['in', 'inches'], ['pt', 'points']] }],
    run: async ([f], p) => { const { doc } = await loadAny(f); const u = (v) => (p.unit === 'mm' ? ptmm(v) : p.unit === 'in' ? (v / 72).toFixed(2) : v.toFixed(1));
      const bx = (b) => `${u(b.width)} × ${u(b.height)}`;
      const rows = doc.getPages().map((pg, i) => { const [w, h, r] = visSize(pg); const mb = pg.getMediaBox(), cb = pg.getCropBox(), tb = pg.getTrimBox();
        return [i + 1, `${u(w)} × ${u(h)} ${p.unit}`, paperName(w, h), w > h ? 'Landscape' : w < h ? 'Portrait' : 'Square', `${r}°`, bx(mb), cb.width !== mb.width || cb.height !== mb.height ? bx(cb) : 'same', tb.width !== mb.width || tb.height !== mb.height ? bx(tb) : 'same']; });
      const uniq = new Set(rows.map((r) => r[1]));
      return { stats: [['Pages', rows.length], ['Distinct sizes', uniq.size], ['Most common', rows.length ? `${rows[0][2]}` : '—']], table: { head: ['Page', 'Size', 'Paper', 'Orientation', 'Rotation', 'MediaBox', 'CropBox', 'TrimBox'], rows } }; } },
  'pdf-version': { live: true,
    run: async ([f]) => {
      const bytes0 = new Uint8Array(await f.arrayBuffer());
      if (rawEncrypted(bytes0)) { const t = new TextDecoder('latin1').decode(bytes0); const { v, lin } = headerVersion(bytes0); const V = +(t.match(/\/V\s+(\d)/)?.[1] ?? 0), R = t.match(/\/R\s+(\d)/)?.[1];
        return { big: ['PDF version', v], rows: [['Encryption', `${V >= 5 ? 'AES-256' : V === 4 ? 'AES-128 / RC4-128' : 'RC4'}${R ? ` (rev ${R})` : ''}`], ['Fast web view (linearized)', lin ? 'Yes' : 'No'], ['File size', fmtBytes(f.size)]], note: 'This PDF is encrypted, so other details are hidden. Unlock it to see everything.' }; }
      const { doc, bytes } = await loadAny(f, { allowEncrypted: true }); const { v, lin } = headerVersion(bytes); const catV = nm(doc.catalog.get(PDFName.of('Version')));
      const mark = look(doc, doc.catalog.get(PDFName.of('MarkInfo'))); const tagged = mark instanceof PDFDict && mark.get(PDFName.of('Marked'))?.toString() === 'true';
      const enc = doc.isEncrypted; let encInfo = 'None';
      if (enc) { const e = look(doc, doc.context.trailerInfo.Encrypt); const V = e?.get?.(PDFName.of('V'))?.asNumber?.(), R = e?.get?.(PDFName.of('R'))?.asNumber?.(), len = e?.get?.(PDFName.of('Length'))?.asNumber?.(); encInfo = V >= 5 ? 'AES-256' : V === 4 ? 'AES-128 / RC4-128' : `RC4 ${len ?? 40}-bit`; encInfo += R ? ` (rev ${R})` : ''; }
      const acro = look(doc, doc.catalog.get(PDFName.of('AcroForm'))); const xfa = acro instanceof PDFDict && !!acro.get(PDFName.of('XFA'));
      const pdfa = new TextDecoder('latin1').decode(bytes).match(/pdfaid:part[>="']+\s*(\d)/)?.[1];
      return { big: ['PDF version', catV && catV > v ? `${catV} (header ${v})` : v], rows: [['Encryption', encInfo], ['Fast web view (linearized)', lin ? 'Yes' : 'No'], ['Tagged (accessible structure)', tagged ? 'Yes' : 'No'], ['PDF/A', pdfa ? `PDF/A-${pdfa}` : 'No'], ['Forms', acro instanceof PDFDict ? (xfa ? 'AcroForm + XFA' : 'AcroForm') : 'None'], ['Pages', doc.getPageCount()], ['File size', fmtBytes(f.size)], ['Producer', enc ? '(encrypted)' : doc.getProducer() || '—'], ['Creator', enc ? '(encrypted)' : doc.getCreator() || '—']] };
    } },
  'pdf-fonts': { live: true,
    run: async ([f]) => { const { doc } = await loadAny(f); const { fonts } = fontsOf(doc);
      if (!fonts.length) return { note: 'No fonts found. This PDF has no text, or it is a scanned/image-only document.' };
      const clean = (b) => b.replace(/^[A-Z]{6}\+/, ''); const notEmb = fonts.filter((x) => !x.embedded);
      return { stats: [['Fonts', fonts.length], ['Embedded', fonts.length - notEmb.length], ['Not embedded', notEmb.length], ['Subsets', fonts.filter((x) => /^[A-Z]{6}\+/.test(x.base)).length]],
        note: notEmb.length ? `Not embedded: ${[...new Set(notEmb.map((x) => clean(x.base)))].join(', ')}. These are substituted on computers that lack them.` : 'All fonts are embedded. The document will look the same everywhere.', noteKind: notEmb.length ? '' : 'ok',
        table: { head: ['Font', 'Type', 'Encoding', 'Embedded', 'Subset'], rows: fonts.map((x) => [clean(x.base) || '(unnamed)', x.sub, x.enc, x.embedded ? `Yes${x.file ? ` (${x.file})` : ''}` : 'No', /^[A-Z]{6}\+/.test(x.base) ? 'Yes' : 'No']) } }; } },
  'pdf-attachments': { params: [pwOpt], live: true,
    run: async ([f], p) => { const { openPdf } = await pdfx(); const doc = await openPdf(f, p.password || undefined); const att = (await doc.getAttachments()) ?? {}; const items = Object.values(att);
      const pageFiles = []; for (let i = 1; i <= doc.numPages; i++) { const pg = await doc.getPage(i); for (const a of await pg.getAnnotations()) if (a.annotationType === 17 && a.file) pageFiles.push({ ...a.file, page: i }); }
      doc.destroy(); const all = [...items.map((x) => ({ ...x, page: null })), ...pageFiles];
      if (!all.length) return { note: 'This PDF has no embedded files.' };
      return { stats: [['Attachments', all.length], ['Total size', fmtBytes(all.reduce((a, x) => a + (x.content?.length ?? 0), 0))]],
        table: { head: ['File', 'Size', 'Where', 'Description'], rows: all.map((x) => [x.filename, fmtBytes(x.content?.length ?? 0), x.page ? `Page ${x.page} annotation` : 'Document', x.description ?? '']) },
        downloads: all.map((x) => [new Blob([x.content]), x.filename, `Save ${x.filename}`]) }; } },
  'pdf-color-space': { live: true,
    run: async ([f]) => { const { doc } = await loadAny(f); const imgs = imagesOf(doc); const { counts } = annotsOf(doc);
      const by = {}; imgs.forEach((x) => { by[x.cs] = (by[x.cs] ?? 0) + 1; }); const cmyk = imgs.filter((x) => /CMYK/i.test(x.cs)).length;
      const content = new TextDecoder('latin1').decode(new Uint8Array(await f.arrayBuffer())); const vecCmyk = /\s[kK]\s/.test(content) && /DeviceCMYK/.test(content);
      return { stats: [['Images', imgs.length], ['CMYK images', cmyk], ['Annotations', Object.values(counts).reduce((a, b) => a + b, 0)], ['Spot / separation', imgs.filter((x) => /Separation|DeviceN/.test(x.cs)).length + (/\/Separation/.test(content) ? ' +' : '')]],
        rows: [...Object.entries(by).map(([k, v]) => [`Images in ${k}`, v]), ['DeviceCMYK used in drawing', vecCmyk || /\/DeviceCMYK/.test(content) ? 'Yes' : 'No'], ['Output intent (print profile)', doc.catalog.get(PDFName.of('OutputIntents')) ? 'Present' : 'None'], ...Object.entries(counts).map(([k, v]) => [`Annotation: ${k}`, v])], rowsTitle: 'Summary',
        table: imgs.length ? { title: 'Images', head: ['Object', 'Pixels', 'Color space', 'Bits', 'Compression', 'Size'], rows: imgs.map((x) => [x.ref, `${x.w}×${x.h}`, x.cs, x.bpc, x.filter, fmtBytes(x.size)]) } : null }; } },
  'pdf-structure': { live: true,
    run: async ([f]) => {
      const { doc, bytes } = await loadAny(f); const { v, lin } = headerVersion(bytes); const { fonts } = fontsOf(doc); const imgs = imagesOf(doc); const { counts, links } = annotsOf(doc);
      const names = look(doc, doc.catalog.get(PDFName.of('Names'))); const ef = names instanceof PDFDict ? look(doc, names.get(PDFName.of('EmbeddedFiles'))) : null; const efNames = ef instanceof PDFDict ? look(doc, ef.get(PDFName.of('Names'))) : null;
      const acro = look(doc, doc.catalog.get(PDFName.of('AcroForm'))); let fields = 0; if (!doc.isEncrypted) { try { fields = doc.getForm().getFields().length; } catch { /* none */ } }
      const outlines = look(doc, doc.catalog.get(PDFName.of('Outlines'))); const js = /\/JavaScript|\/JS\s*[(<]/.test(new TextDecoder('latin1').decode(bytes));
      const cs = {}; imgs.forEach((x) => { cs[x.cs] = (cs[x.cs] ?? 0) + 1; });
      return { stats: [['Version', v], ['Pages', doc.getPageCount()], ['Objects', doc.context.largestObjectNumber], ['Fonts', fonts.length], ['Images', imgs.length], ['Annotations', Object.values(counts).reduce((a, b) => a + b, 0)]],
        rows: [['Encrypted', doc.isEncrypted ? 'Yes' : 'No'], ['Linearized', lin ? 'Yes' : 'No'], ['Bookmarks / outline', outlines instanceof PDFDict ? 'Yes' : 'No'], ['Form fields', acro ? fields || 'Yes' : 'None'], ['Embedded files', efNames instanceof PDFArray ? efNames.size() / 2 : 0], ['Links', links], ['JavaScript', js ? 'Present ⚠' : 'None'],
          ['Fonts (embedded / total)', `${fonts.filter((x) => x.embedded).length} / ${fonts.length}`], ['Image color spaces', Object.entries(cs).map(([k, n]) => `${k} ×${n}`).join(', ') || '—'], ['Annotation types', Object.entries(counts).map(([k, n]) => `${k} ×${n}`).join(', ') || '—'], ['Page label / layout', nm(doc.catalog.get(PDFName.of('PageLayout'))) || 'default']], rowsTitle: 'Document structure',
        table: { title: 'Fonts', head: ['Font', 'Type', 'Embedded'], rows: fonts.map((x) => [x.base.replace(/^[A-Z]{6}\+/, ''), x.sub, x.embedded ? 'Yes' : 'No']) } };
    } },
  'pdf-size-analyzer': { live: true,
    run: async ([f]) => {
      const { doc } = await loadAny(f); const { files: fontFiles } = fontsOf(doc); const content = new Set();
      doc.getPages().forEach((pg) => { const c = pg.node.get(PDFName.of('Contents')); if (c instanceof PDFRef) content.add(c.toString()); else if (c instanceof PDFArray) c.asArray().forEach((r) => content.add(r.toString())); });
      const cat = { Images: 0, Fonts: 0, 'Page content': 0, 'Forms & XObjects': 0, Attachments: 0, Metadata: 0, Other: 0 }; const count = { ...Object.fromEntries(Object.keys(cat).map((k) => [k, 0])) }; const big = [];
      for (const [ref, o] of objects(doc)) {
        if (!(o instanceof PDFRawStream)) continue; const d = o.dict; const len = o.contents.length; const r = ref.toString(); const st = nm(d.get(PDFName.of('Subtype'))), ty = nm(d.get(PDFName.of('Type')));
        const k = st === 'Image' ? 'Images' : fontFiles.has(r) || ['Type1C', 'CIDFontType0C', 'OpenType'].includes(st) ? 'Fonts' : content.has(r) ? 'Page content' : st === 'Form' ? 'Forms & XObjects' : ty === 'EmbeddedFile' ? 'Attachments' : ty === 'Metadata' ? 'Metadata' : 'Other';
        cat[k] += len; count[k]++; big.push([r, k, st === 'Image' ? `${d.get(PDFName.of('Width'))}×${d.get(PDFName.of('Height'))}` : '', len]);
      }
      const total = Object.values(cat).reduce((a, b) => a + b, 0) || 1; big.sort((a, b) => b[3] - a[3]);
      const top = Object.entries(cat).sort((a, b) => b[1] - a[1])[0];
      return { stats: [['File size', fmtBytes(f.size)], ['Pages', doc.getPageCount()], ['Avg per page', fmtBytes(f.size / Math.max(1, doc.getPageCount()))], ['Largest share', `${top[0]} ${Math.round((top[1] / total) * 100)}%`]],
        note: top[0] === 'Images' ? 'Images dominate this file. Compress PDF (or lower-resolution images) will help most.' : top[0] === 'Fonts' ? 'Embedded fonts dominate. Re-exporting with font subsetting usually helps.' : null,
        table: { title: 'Breakdown (stream data)', head: ['Category', 'Objects', 'Size', 'Share'], rows: Object.entries(cat).filter(([, v]) => v).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, count[k], fmtBytes(v), `${((v / total) * 100).toFixed(1)}%`]) },
        rows: big.slice(0, 12).map(([r, k, dim, len]) => [`${r} · ${k}${dim ? ` ${dim}` : ''}`, fmtBytes(len)]), rowsTitle: 'Largest objects' };
    } },

  /* ===== stamping ===== */
  'pdf-watermark': { params: [{ k: 'text', type: 'text', label: 'Watermark text', def: 'CONFIDENTIAL' }, fontOpt, { k: 'size', type: 'range', label: 'Size', min: 12, max: 160, def: 64 }, { k: 'opacity', type: 'range', label: 'Opacity', min: 5, max: 100, def: 20, suffix: '%' },
      { k: 'color', type: 'color', label: 'Color', def: '#d11a2a' }, { k: 'layout', type: 'select', label: 'Layout', options: [['diag', 'Diagonal'], ['center', 'Centered'], ['tile', 'Tiled']] }, pagesOpt()], button: 'Add watermark',
    run: async ([f], p) => {
      const doc = await load(f); const font = await doc.embedFont(StandardFonts[p.font]); const t = safeText(font, p.text || 'WATERMARK'); const size = +p.size; const color = colorOf(p.color); const op = p.opacity / 100;
      const pages = doc.getPages(); for (const i of parsePages(p.pages, pages.length)) {
        const pg = pages[i]; const [VW, VH] = visSize(pg); const w = font.widthOfTextAtSize(t, size); const ang = p.layout === 'center' ? 0 : (Math.atan2(VH, VW) * 180) / Math.PI;
        const draw = (cx, cy, a) => { const rad = (a * Math.PI) / 180; const X = cx - (Math.cos(rad) * w) / 2 + (Math.sin(rad) * size * 0.35), Y = cy - (Math.sin(rad) * w) / 2 - (Math.cos(rad) * size * 0.35); const q = toPage(pg, X, Y); pg.drawText(t, { x: q.x, y: q.y, size, font, color, opacity: op, rotate: degrees(q.rotate.angle + a) }); };
        if (p.layout === 'tile') { const step = Math.max(w * 0.8, size * 4); for (let y = -VH; y < VH * 2; y += size * 4) for (let x = -VW; x < VW * 2; x += step + size * 2) { const cx = x + ((y / (size * 4)) % 2) * step / 2; if (cx > -w && cx < VW + w && y > -w && y < VH + w) draw(cx, y, 30); } }
        else draw(VW / 2, VH / 2, ang);
      }
      return out(doc, fname(f, '-watermarked'), f);
    } },
  'pdf-page-numbers': { params: [{ k: 'fmt', type: 'select', label: 'Format', options: [['{n}', '1'], ['Page {n}', 'Page 1'], ['{n} / {total}', '1 / 10'], ['Page {n} of {total}', 'Page 1 of 10'], ['- {n} -', '- 1 -']], dropdown: true }, posOpt('bc'),
      { k: 'start', type: 'number', label: 'Start at', def: 1 }, { k: 'skip', type: 'number', label: 'Skip first N pages', def: 0, min: 0 }, { k: 'size', type: 'range', label: 'Font size', min: 6, max: 28, def: 10 }, fontOpt,
      { k: 'margin', type: 'range', label: 'Distance from edge', min: 10, max: 80, def: 28, suffix: 'pt' }, { k: 'color', type: 'color', label: 'Color', def: '#333333' }, { k: 'mirror', type: 'check', label: 'Mirror left/right on even pages' }], button: 'Add page numbers',
    run: async ([f], p) => {
      const doc = await load(f); const font = await doc.embedFont(StandardFonts[p.font]); const pages = doc.getPages(); const skip = Math.max(0, +p.skip || 0); const total = pages.length - skip;
      pages.forEach((pg, i) => { if (i < skip) return; const n = (+p.start || 1) + i - skip; let pos = p.pos; if (p.mirror && n % 2 === 0) pos = pos.replace(/l$/, 'X').replace(/r$/, 'l').replace(/X$/, 'r');
        drawAt(pg, fmtTpl(p.fmt, { n, total: total + (+p.start || 1) - 1 }), pos, { font, size: +p.size, color: colorOf(p.color), margin: +p.margin }); });
      return out(doc, fname(f, '-numbered'), f, { note: `Numbered ${total} pages.` });
    } },
  'pdf-header-footer': { params: [
      { k: 'hl', type: 'text', label: 'Header left', def: '{file}' }, { k: 'hc', type: 'text', label: 'Header center', def: '' }, { k: 'hr', type: 'text', label: 'Header right', def: '{date}' },
      { k: 'fl', type: 'text', label: 'Footer left', def: '' }, { k: 'fc', type: 'text', label: 'Footer center', def: 'Page {page} of {pages}' }, { k: 'fr', type: 'text', label: 'Footer right', def: '' },
      { k: 'size', type: 'range', label: 'Font size', min: 6, max: 20, def: 9 }, fontOpt, { k: 'margin', type: 'range', label: 'Distance from edge', min: 10, max: 72, def: 24, suffix: 'pt' }, { k: 'color', type: 'color', label: 'Color', def: '#444444' },
      { k: 'line', type: 'check', label: 'Divider lines' }, { k: 'skipFirst', type: 'check', label: 'Skip the first page' }], button: 'Apply', hint: 'Tokens: {file} {page} {pages} {date} {time} {title}',
    run: async ([f], p) => {
      const doc = await load(f); const font = await doc.embedFont(StandardFonts[p.font]); const pages = doc.getPages(); const now = new Date(); const color = colorOf(p.color);
      const vars = { file: f.name, pages: pages.length, date: now.toLocaleDateString(), time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), title: doc.getTitle() || baseName(f.name) };
      pages.forEach((pg, i) => { if (p.skipFirst && !i) return; const v = { ...vars, page: i + 1 };
        for (const [k, pos] of [['hl', 'tl'], ['hc', 'tc'], ['hr', 'tr'], ['fl', 'bl'], ['fc', 'bc'], ['fr', 'br']]) if (p[k]) drawAt(pg, fmtTpl(p[k], v), pos, { font, size: +p.size, color, margin: +p.margin });
        if (p.line) { const [VW, VH] = visSize(pg); for (const Y of [VH - p.margin - p.size * 0.8 - 5, +p.margin + p.size + 4]) { const a = toPage(pg, p.margin, Y), b = toPage(pg, VW - p.margin, Y); pg.drawLine({ start: { x: a.x, y: a.y }, end: { x: b.x, y: b.y }, thickness: 0.5, color: rgb(0.75, 0.75, 0.78) }); } } });
      return out(doc, fname(f, '-header-footer'), f);
    } },
  'pdf-add-date': { params: [{ k: 'date', type: 'date', label: 'Date', def: new Date().toISOString().slice(0, 10) }, { k: 'fmt', type: 'select', label: 'Format', options: DATE_FMT, dropdown: true }, { k: 'prefix', type: 'text', label: 'Prefix', def: 'Date: ' }, posOpt('tr'),
      { k: 'size', type: 'range', label: 'Font size', min: 6, max: 36, def: 11 }, fontOpt, { k: 'color', type: 'color', label: 'Color', def: '#222222' }, { k: 'margin', type: 'range', label: 'Distance from edge', min: 10, max: 80, def: 28, suffix: 'pt' }, { k: 'first', type: 'check', label: 'First page only' }], button: 'Stamp date',
    run: async ([f], p) => {
      const doc = await load(f); const font = await doc.embedFont(StandardFonts[p.font]); const d = p.date ? new Date(`${p.date}T${new Date().toTimeString().slice(0, 8)}`) : new Date(); const text = `${p.prefix ?? ''}${fmtDate(d, p.fmt)}`;
      doc.getPages().forEach((pg, i) => { if (p.first && i) return; drawAt(pg, text, p.pos, { font, size: +p.size, color: colorOf(p.color), margin: +p.margin }); });
      return out(doc, fname(f, '-dated'), f, { note: `Stamped “${text}”.` });
    } },
  'pdf-bates': { files: 'many', hint: 'One or more PDFs · numbering continues across files in order', params: [{ k: 'prefix', type: 'text', label: 'Prefix', def: 'ACME-' }, { k: 'start', type: 'number', label: 'Start number', def: 1, min: 0 }, { k: 'digits', type: 'number', label: 'Digits', def: 6, min: 1, max: 12 }, { k: 'suffix', type: 'text', label: 'Suffix', def: '' },
      posOpt('br'), { k: 'size', type: 'range', label: 'Font size', min: 6, max: 20, def: 9 }, { ...fontOpt, def: 'Courier' }, { k: 'margin', type: 'range', label: 'Distance from edge', min: 8, max: 72, def: 20, suffix: 'pt' }, { k: 'box', type: 'check', label: 'White box behind the number', def: true }], button: 'Apply Bates numbers',
    run: async (files, p) => {
      let n = Math.max(0, +p.start || 0); const downloads = []; const rows = [];
      for (const f of files) { const doc = await load(f); const font = await doc.embedFont(StandardFonts[p.font]); const first = n;
        for (const pg of doc.getPages()) { const label = `${p.prefix}${String(n).padStart(+p.digits || 6, '0')}${p.suffix}`;
          if (p.box) { const [VW, VH] = visSize(pg); const w = font.widthOfTextAtSize(label, +p.size); const X = p.pos[1] === 'l' ? +p.margin : p.pos[1] === 'r' ? VW - p.margin - w : (VW - w) / 2; const Y = p.pos[0] === 't' ? VH - p.margin - p.size * 0.8 : +p.margin; const q = toPage(pg, X - 3, Y - 3); const r = q.rotate.angle; pg.drawRectangle({ x: q.x, y: q.y, width: w + 6, height: +p.size + 5, color: rgb(1, 1, 1), rotate: degrees(r) }); }
          drawAt(pg, label, p.pos, { font, size: +p.size, color: rgb(0, 0, 0), margin: +p.margin }); n++; }
        const bytes = await doc.save({ useObjectStreams: true }); const range = `${p.prefix}${String(first).padStart(p.digits, '0')}${p.suffix} – ${p.prefix}${String(n - 1).padStart(p.digits, '0')}${p.suffix}`;
        rows.push([f.name, doc.getPageCount(), range]); downloads.push([blobOf(bytes), fname(f, '-bates'), `Download ${baseName(f.name)}-bates.pdf`]); }
      return { table: { head: ['File', 'Pages', 'Bates range'], rows }, downloads, note: `Numbered ${n - (+p.start || 0)} pages across ${files.length} file(s). Next number: ${n}.`, noteKind: 'ok' };
    } },
  'pdf-flatten': { params: [{ k: 'annots', type: 'check', label: 'Also flatten comments & stamps (render them into the page)', def: false }], button: 'Flatten',
    run: async ([f], p) => {
      if (p.annots) { // rasterize pages with annotations drawn
        const { openPdf, renderPage } = await pdfx(); const src = await openPdf(f); const doc = await PDFDocument.create();
        for (let i = 1; i <= src.numPages; i++) { const pg = await src.getPage(i); const vp = pg.getViewport({ scale: 1 }); const c = await renderPage(src, i, 2); const img = await doc.embedJpg(await (await toBlob(c, 'image/jpeg', 0.9)).arrayBuffer()); doc.addPage([vp.width, vp.height]).drawImage(img, { x: 0, y: 0, width: vp.width, height: vp.height }); }
        src.destroy(); return out(doc, fname(f, '-flat'), f, { note: 'Every page was rendered to a 144 DPI image with forms and comments baked in. Text is no longer selectable.' });
      }
      const doc = await load(f); let n = 0; try { const form = doc.getForm(); n = form.getFields().length; if (n) { form.updateFieldAppearances(); form.flatten(); } } catch (e) { throw new Error(`Could not flatten this form: ${e.message}`); }
      if (!n) return { note: 'This PDF has no fillable form fields. To bake in comments and stamps, tick the option above.' };
      return out(doc, fname(f, '-flat'), f, { note: `Flattened ${n} form field${n > 1 ? 's' : ''}.` });
    } },

  /* ===== security (qpdf) ===== */
  'pdf-unlock': { params: [{ k: 'password', type: 'password', label: 'Password', placeholder: 'Needed if the PDF asks for one to open' }], button: 'Unlock PDF',
    run: async ([f], p) => { if (!rawEncrypted(new Uint8Array(await f.arrayBuffer()))) return { note: 'This PDF is not encrypted. There is nothing to unlock.' };
      return qpdfRun(f, [...(p.password ? [`--password=${p.password}`] : []), '--decrypt', 'IN', 'OUT'], fname(f, '-unlocked'), 'Unlocked. The new file has no password or restrictions.'); } },
  'pdf-protect': { params: [{ k: 'user', type: 'password', label: 'Password to open' }, { k: 'user2', type: 'password', label: 'Repeat password' }, { k: 'owner', type: 'password', label: 'Owner password (optional)', placeholder: 'Controls permissions; random if blank' }, ...PERMS], button: 'Encrypt PDF',
    run: async ([f], p) => { if (!p.user) throw new Error('Enter a password.'); if (p.user !== p.user2) throw new Error('The passwords do not match.');
      return qpdfRun(f, ['--encrypt', p.user, p.owner || randPw(), '256', ...permArgs(p), '--', 'IN', 'OUT'], fname(f, '-protected'), 'Encrypted with AES-256. Keep the password safe: it cannot be recovered.'); } },
  'pdf-change-password': { params: [{ k: 'old', type: 'password', label: 'Current password' }, { k: 'user', type: 'password', label: 'New password to open', placeholder: 'Blank = no open password' }, { k: 'owner', type: 'password', label: 'New owner password', placeholder: 'Random if blank' }, ...PERMS], button: 'Change password',
    run: async ([f], p) => { const { runQpdf } = await pdfx(); const dec = await runQpdf(new Uint8Array(await f.arrayBuffer()), [...(p.old ? [`--password=${p.old}`] : []), '--decrypt', 'IN', 'OUT']);
      const bytes = await runQpdf(dec, ['--encrypt', p.user || '', p.owner || randPw(), '256', ...permArgs(p), '--', 'IN', 'OUT']);
      return { downloads: [[blobOf(bytes), fname(f, '-repassword'), 'Download PDF']], stats: [['Size', fmtBytes(bytes.length)]], note: p.user ? 'Password changed (AES-256).' : 'Open password removed; permissions applied.', noteKind: 'ok' }; } },
  'pdf-restrict': { params: [{ k: 'owner', type: 'password', label: 'Owner password', placeholder: 'Random if blank (you will not be able to lift restrictions)' }, { ...PERMS[0], def: false }, { ...PERMS[1], def: false }, PERMS[2], { ...PERMS[3], def: false }], button: 'Apply restrictions',
    run: ([f], p) => qpdfRun(f, ['--encrypt', '', p.owner || randPw(), '256', ...permArgs(p), '--', 'IN', 'OUT'], fname(f, '-restricted'), 'Restrictions applied. Anyone can open the file; respectful PDF readers enforce the permissions.') },
  'pdf-compress': { params: [{ k: 'level', type: 'select', label: 'Compression', options: [['lossless', 'Lossless (structure only)'], ['medium', 'Balanced (images 150 DPI)'], ['strong', 'Strong (images 96 DPI)']] }, { k: 'gray', type: 'check', label: 'Convert to grayscale', show: (v) => v.level !== 'lossless' }], button: 'Compress PDF',
    run: async ([f], p) => {
      const { runQpdf, openPdf, renderPage } = await pdfx(); const orig = new Uint8Array(await f.arrayBuffer());
      let bytes = await runQpdf(orig, ['--object-streams=generate', '--compress-streams=y', '--recompress-flate', '--compression-level=9', '--remove-unreferenced-resources=yes', 'IN', 'OUT']);
      let how = 'Rebuilt with object streams and maximum Flate compression. Text and quality are unchanged.';
      if (p.level !== 'lossless') {
        const dpi = p.level === 'strong' ? 96 : 150; const src = await openPdf(orig); const doc = await PDFDocument.create();
        for (let i = 1; i <= src.numPages; i++) { const pg = await src.getPage(i); const vp = pg.getViewport({ scale: 1 }); let c = await renderPage(src, i, dpi / 72);
          if (p.gray) { const x = c.getContext('2d'); const d = x.getImageData(0, 0, c.width, c.height); for (let j = 0; j < d.data.length; j += 4) { const l = 0.299 * d.data[j] + 0.587 * d.data[j + 1] + 0.114 * d.data[j + 2]; d.data[j] = d.data[j + 1] = d.data[j + 2] = l; } x.putImageData(d, 0, 0); }
          const img = await doc.embedJpg(await (await toBlob(c, 'image/jpeg', p.level === 'strong' ? 0.6 : 0.72)).arrayBuffer()); doc.addPage([vp.width, vp.height]).drawImage(img, { x: 0, y: 0, width: vp.width, height: vp.height }); c = null; }
        src.destroy(); const r = await doc.save({ useObjectStreams: true });
        if (r.length < bytes.length) { bytes = r; how = `Pages re-rendered at ${dpi} DPI as JPEG${p.gray ? ' in grayscale' : ''}. Text is no longer selectable; keep the original if you need it.`; }
        else how = 'Image compression would not make this file smaller, so only lossless compression was applied.';
      }
      const saved = 1 - bytes.length / f.size; const final = saved > 0 ? bytes : orig;
      return { big: ['Saved', saved > 0 ? `${(saved * 100).toFixed(1)}%` : '0%'], stats: [['Before', fmtBytes(f.size)], ['After', fmtBytes(final.length)]], note: saved > 0 ? how : 'This PDF is already well compressed; the original is unchanged.', noteKind: saved > 0 ? 'ok' : '', downloads: [[blobOf(final), fname(f, '-compressed'), 'Download compressed PDF']] };
    } },

  /* ===== layout ===== */
  'pdf-n-up': { params: [{ k: 'n', type: 'select', label: 'Pages per sheet', options: [['2', '2'], ['4', '4'], ['6', '6'], ['9', '9'], ['16', '16']] }, paperOpt('a4', [['auto', 'Same as source']]), { k: 'order', type: 'select', label: 'Order', options: [['row', 'Across, then down'], ['col', 'Down, then across']] },
      { k: 'gap', type: 'range', label: 'Spacing', min: 0, max: 36, def: 8, suffix: 'pt' }, { k: 'border', type: 'check', label: 'Draw borders' }], button: 'Create N-up PDF',
    run: async ([f], p) => {
      const src = await load(f); const doc = await PDFDocument.create(); const items = await embedAll(doc, src); const n = +p.n;
      const [cols0, rows0] = { 2: [2, 1], 4: [2, 2], 6: [3, 2], 9: [3, 3], 16: [4, 4] }[n];
      let [W, H] = p.paper === 'auto' ? items[0].vis : PAPER[p.paper]; const landscape = cols0 > rows0; if ((landscape && H > W) || (!landscape && W > H && n !== 9 && n !== 16 && n !== 4)) [W, H] = [H, W];
      const cols = cols0, rows = rows0; const g = +p.gap; const m = 18; const cw = (W - m * 2 - g * (cols - 1)) / cols, ch = (H - m * 2 - g * (rows - 1)) / rows;
      for (let s = 0; s < items.length; s += n) { const sheet = doc.addPage([W, H]);
        for (let k = 0; k < n && s + k < items.length; k++) { const c = p.order === 'col' ? Math.floor(k / rows) : k % cols, r = p.order === 'col' ? k % rows : Math.floor(k / cols); const it = items[s + k];
          place(sheet, it.emb, it.rot, m + c * (cw + g), H - m - (r + 1) * ch - r * g, cw, ch, { border: p.border }); } }
      return out(doc, fname(f, `-${n}up`), f, { note: `${items.length} pages on ${doc.getPageCount()} sheets.` });
    } },
  'pdf-booklet': { params: [paperOpt('auto', [['auto', 'Twice the page width']]), { k: 'creep', type: 'range', label: 'Gutter (space at fold)', min: 0, max: 36, def: 0, suffix: 'pt' }, { k: 'blankEnd', type: 'check', label: 'Put blank padding pages at the end', def: true }], button: 'Make booklet',
    run: async ([f], p) => {
      const src = await load(f); const doc = await PDFDocument.create(); const items = await embedAll(doc, src); const [pw, ph] = items[0].vis;
      const total = Math.ceil(items.length / 4) * 4; const seq = [...items]; while (seq.length < total) p.blankEnd ? seq.push(null) : seq.splice(1, 0, null);
      let W, H; if (p.paper === 'auto') { W = pw * 2; H = ph; } else { [W, H] = PAPER[p.paper]; if (H > W) [W, H] = [H, W]; }
      const g = +p.creep / 2; const half = (sheet, it, left) => { if (it) place(sheet, it.emb, it.rot, left ? 0 : W / 2 + g, 0, W / 2 - g, H); };
      for (let i = 0; i < total / 2; i += 2) {
        const front = doc.addPage([W, H]); half(front, seq[total - 1 - i], true); half(front, seq[i], false);
        const back = doc.addPage([W, H]); half(back, seq[i + 1], true); half(back, seq[total - 2 - i], false);
      }
      return out(doc, fname(f, '-booklet'), f, { note: `${items.length} pages → ${doc.getPageCount() / 2} sheets (${doc.getPageCount()} sides). Print double-sided, flip on the short edge, then fold in half.` });
    } },
  'pdf-resize': { params: [paperOpt('a4'), { k: 'orient', type: 'select', label: 'Orientation', options: [['auto', 'Match each page'], ['portrait', 'Portrait'], ['landscape', 'Landscape']] }, { k: 'fit', type: 'select', label: 'Scaling', options: [['fit', 'Fit (keep proportions)'], ['stretch', 'Stretch to fill']] }, { k: 'margin', type: 'range', label: 'Margin', min: 0, max: 72, def: 0, suffix: 'pt' }], button: 'Resize pages',
    run: async ([f], p) => {
      const src = await load(f); const doc = await PDFDocument.create(); const items = await embedAll(doc, src); const m = +p.margin;
      for (const it of items) { let [W, H] = PAPER[p.paper]; const land = p.orient === 'landscape' || (p.orient === 'auto' && it.vis[0] > it.vis[1]); if (land !== W > H) [W, H] = [H, W];
        place(doc.addPage([W, H]), it.emb, it.rot, m, m, W - m * 2, H - m * 2, { fit: p.fit }); }
      copyInfo(src, doc); return out(doc, fname(f, `-${p.paper}`), f, { note: `Resized ${items.length} pages to ${p.paper.toUpperCase()}.` });
    } },
  'pdf-margins': { params: [{ k: 'top', type: 'number', label: 'Top (mm)', def: 15 }, { k: 'bottom', type: 'number', label: 'Bottom (mm)', def: 15 }, { k: 'left', type: 'number', label: 'Left / inside (mm)', def: 20 }, { k: 'right', type: 'number', label: 'Right / outside (mm)', def: 15 },
      { k: 'mirror', type: 'check', label: 'Mirror for binding (swap on even pages)' }, { k: 'keep', type: 'check', label: 'Keep original page size (shrink content)' }], button: 'Add margins',
    run: async ([f], p) => {
      const src = await load(f); const doc = await PDFDocument.create(); const items = await embedAll(doc, src);
      items.forEach((it, i) => { const [vw, vh] = it.vis; let l = (+p.left || 0) * MM, r = (+p.right || 0) * MM; const t = (+p.top || 0) * MM, b = (+p.bottom || 0) * MM; if (p.mirror && i % 2) [l, r] = [r, l];
        const W = p.keep ? vw : vw + l + r, H = p.keep ? vh : vh + t + b; place(doc.addPage([W, H]), it.emb, it.rot, l, b, W - l - r, H - t - b); });
      copyInfo(src, doc); return out(doc, fname(f, '-margins'), f);
    } },
  'pdf-crop': { params: [{ k: 'mode', type: 'select', label: 'Mode', options: [['auto', 'Auto-detect white space'], ['manual', 'Fixed margins']] }, { k: 'pad', type: 'number', label: 'Padding to keep (mm)', def: 4, show: (v) => v.mode === 'auto' }, { k: 'same', type: 'check', label: 'Same crop on every page', def: true, show: (v) => v.mode === 'auto' },
      { k: 'top', type: 'number', label: 'Top (mm)', def: 10, show: (v) => v.mode === 'manual' }, { k: 'bottom', type: 'number', label: 'Bottom (mm)', def: 10, show: (v) => v.mode === 'manual' }, { k: 'left', type: 'number', label: 'Left (mm)', def: 10, show: (v) => v.mode === 'manual' }, { k: 'right', type: 'number', label: 'Right (mm)', def: 10, show: (v) => v.mode === 'manual' }, pagesOpt()], button: 'Crop PDF',
    run: async ([f], p) => {
      const doc = await load(f); const pages = doc.getPages(); const sel = parsePages(p.pages, pages.length);
      if (p.mode === 'manual') {
        for (const i of sel) { const pg = pages[i]; const mb = pg.getCropBox(); const r = ((pg.getRotation().angle % 360) + 360) % 360; let [t, rt, b, l] = [p.top, p.right, p.bottom, p.left].map((v) => (+v || 0) * MM);
          if (r === 90) [t, rt, b, l] = [l, t, rt, b]; else if (r === 180) [t, rt, b, l] = [b, l, t, rt]; else if (r === 270) [t, rt, b, l] = [rt, b, l, t];
          if (l + rt >= mb.width || t + b >= mb.height) throw new Error(`Margins are larger than page ${i + 1}.`); pg.setCropBox(mb.x + l, mb.y + b, mb.width - l - rt, mb.height - t - b); }
        return out(doc, fname(f, '-cropped'), f);
      }
      const { openPdf } = await pdfx(); const pdf = await openPdf(f); const boxes = {};
      for (const i of sel) { const pg = await pdf.getPage(i + 1); const vp = pg.getViewport({ scale: 1.5 }); const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height); const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
        await pg.render({ canvasContext: x, canvas: c, viewport: vp }).promise; const d = x.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
        for (let y = 0; y < c.height; y++) for (let xx = 0; xx < c.width; xx++) { const q = (y * c.width + xx) * 4; if (d[q] < 245 || d[q + 1] < 245 || d[q + 2] < 245) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
        if (x1 < 0) continue; const a = vp.convertToPdfPoint(x0, y0), b = vp.convertToPdfPoint(x1 + 1, y1 + 1); boxes[i] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; }
      pdf.destroy(); const pad = (+p.pad || 0) * MM; const vals = Object.values(boxes); if (!vals.length) throw new Error('These pages are blank.');
      const union = [Math.min(...vals.map((v) => v[0])), Math.min(...vals.map((v) => v[1])), Math.max(...vals.map((v) => v[2])), Math.max(...vals.map((v) => v[3]))];
      let saved = 0;
      for (const [i, bx] of Object.entries(boxes)) { const pg = pages[i]; const mb = pg.getMediaBox(); const b = p.same ? union : bx; const x0 = Math.max(mb.x, b[0] - pad), y0 = Math.max(mb.y, b[1] - pad), x1 = Math.min(mb.x + mb.width, b[2] + pad), y1 = Math.min(mb.y + mb.height, b[3] + pad);
        saved += 1 - ((x1 - x0) * (y1 - y0)) / (mb.width * mb.height); pg.setCropBox(x0, y0, x1 - x0, y1 - y0); pg.setMediaBox(x0, y0, x1 - x0, y1 - y0); }
      return out(doc, fname(f, '-cropped'), f, { note: `Trimmed white space on ${vals.length} pages (about ${Math.round((saved / vals.length) * 100)}% of the area removed).` });
    } },
};
