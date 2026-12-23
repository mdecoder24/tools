// Transform-engine definitions that create PDFs from text, Markdown, HTML, Word and PowerPoint.
import { createElement as h } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { baseName, fmtBytes, escHtml, canvasOf } from '../../lib/util.js';
import { mdToHtml, sanitize } from '../../lib/text.js';

const PAPER = { a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008], a5: [419.53, 595.28], a3: [841.89, 1190.55] };
const paperOpt = { k: 'paper', type: 'select', label: 'Paper', options: [['a4', 'A4'], ['letter', 'Letter'], ['legal', 'Legal'], ['a5', 'A5'], ['a3', 'A3']], dropdown: true };
const common = [paperOpt, { k: 'landscape', type: 'check', label: 'Landscape' }, { k: 'size', type: 'range', label: 'Font size', min: 7, max: 20, def: 11, suffix: 'pt' }, { k: 'margin', type: 'range', label: 'Margins', min: 18, max: 108, def: 54, suffix: 'pt' }, { k: 'pn', type: 'check', label: 'Page numbers', def: true }];
const pdfBlob = (b) => new Blob([b], { type: 'application/pdf' });

/** Opens styled HTML in a new window and prints it: the browser's own PDF engine supports every script and font. */
function printHtml(html, title) {
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f); const d = f.contentDocument;
  d.open(); d.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escHtml(title)}</title><style>${PRINT_CSS}</style></head><body>${html}</body></html>`); d.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000); }, 300);
}
const PRINT_CSS = `@page{margin:18mm}body{font:11pt/1.55 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif;color:#111;max-width:none}h1,h2,h3{line-height:1.25;break-after:avoid}h1{font-size:2em}h2{font-size:1.5em;border-bottom:1px solid #ddd;padding-bottom:.2em}pre{background:#f5f5f7;padding:10px 12px;border-radius:6px;white-space:pre-wrap;font-size:.88em}code{font-family:ui-monospace,Menlo,Consolas,monospace}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:5px 8px;text-align:left}th{background:#f3f3f5}blockquote{border-left:3px solid #ccd;margin:0;padding-left:14px;color:#444}img{max-width:100%}`;
const printBtn = (html, title) => h('div', { className: 'row' }, h('button', { className: 'btn btn-secondary', onClick: () => printHtml(html, title) }, 'Print with the browser instead (any language, exact fonts)'));

async function viaLayout(html, p, name, extraNote) {
  const { htmlToPdf } = await import('../../lib/pdflayout.js');
  const r = await htmlToPdf(html, { paper: p.paper, landscape: p.landscape, margin: +p.margin, size: +p.size, title: p.title || baseName(name), pageNumbers: p.pn });
  return {
    stats: [['Pages', r.pages], ['Size', fmtBytes(r.bytes.length)]],
    note: r.replaced ? `${r.replaced} character(s) outside the Latin alphabet were replaced with “?”. For other scripts, use the browser print button below.` : extraNote ?? 'Your PDF is ready. Text stays selectable and searchable.',
    noteKind: r.replaced ? '' : 'ok',
    downloads: [[pdfBlob(r.bytes), `${baseName(name)}.pdf`, 'Download PDF']],
    custom: printBtn(html, baseName(name)),
  };
}

/* ---------- plain text with font choice ---------- */
async function textPdf(s, p) {
  const doc = await PDFDocument.create(); doc.setProducer('Dropkit by Krudex'); if (p.title) doc.setTitle(p.title);
  const font = await doc.embedFont(StandardFonts[p.font]); const set = new Set(font.getCharacterSet()); let replaced = 0;
  const clean = (t) => [...t.replace(/\t/g, '    ')].map((ch) => { if (set.has(ch.codePointAt(0))) return ch; const b = ch.normalize('NFKD').replace(/[̀-ͯ]/g, ''); if (b && [...b].every((c) => set.has(c.codePointAt(0)))) return b; replaced++; return '?'; }).join('');
  let [W, H] = PAPER[p.paper]; if (p.landscape) [W, H] = [H, W]; const m = +p.margin, size = +p.size, lh = size * (+p.lh || 1.4); const maxW = W - m * 2 - (p.ln ? size * 3 : 0);
  let page, y; let lineNo = 0; const newPage = () => { page = doc.addPage([W, H]); y = H - m - size; };
  newPage();
  if (p.title) { const tf = await doc.embedFont(StandardFonts.HelveticaBold); page.drawText(clean(p.title), { x: m, y, size: size * 1.6, font: tf }); y -= size * 2.6; }
  for (const raw of s.replace(/\r\n?/g, '\n').split('\n')) {
    lineNo++; const t = clean(raw); const parts = [];
    if (!t) parts.push('');
    else if (!p.wrap) parts.push(t);
    else { let cur = ''; for (const w of t.split(/(\s+)/)) { if (font.widthOfTextAtSize(cur + w, size) <= maxW) { cur += w; continue; } if (cur.trim()) parts.push(cur.replace(/\s+$/, '')); cur = w.trimStart();
      while (font.widthOfTextAtSize(cur, size) > maxW) { let k = cur.length; while (k > 1 && font.widthOfTextAtSize(cur.slice(0, k), size) > maxW) k--; parts.push(cur.slice(0, k)); cur = cur.slice(k); } } parts.push(cur); }
    parts.forEach((ln, i) => { if (y < m) newPage(); if (p.ln && i === 0) { const n = String(lineNo); page.drawText(n, { x: m + size * 2.2 - font.widthOfTextAtSize(n, size * 0.8), y, size: size * 0.8, font, color: rgb(0.6, 0.6, 0.65) }); }
      if (ln) page.drawText(ln, { x: m + (p.ln ? size * 3 : 0), y, size, font, color: rgb(0.08, 0.08, 0.1) }); y -= lh; });
  }
  if (p.pn) { const pages = doc.getPages(); const hf = await doc.embedFont(StandardFonts.Helvetica); pages.forEach((pg, i) => { const t = `${i + 1} / ${pages.length}`; pg.drawText(t, { x: W / 2 - hf.widthOfTextAtSize(t, 8.5) / 2, y: m / 2 - 3, size: 8.5, font: hf, color: rgb(0.55, 0.55, 0.6) }); }); }
  const bytes = await doc.save();
  return { stats: [['Pages', doc.getPageCount()], ['Lines', lineNo.toLocaleString()], ['Size', fmtBytes(bytes.length)]], note: replaced ? `${replaced} character(s) the PDF font cannot show were replaced with “?”. Use the browser print button for other scripts.` : 'Your PDF is ready.', noteKind: replaced ? '' : 'ok',
    downloads: [[pdfBlob(bytes), `${(p.title || 'document').replace(/[^\w-]+/g, '-')}.pdf`, 'Download PDF']], custom: printBtn(`<pre style="background:none;padding:0;font-family:${p.font === 'Courier' ? 'monospace' : 'inherit'};white-space:pre-wrap">${escHtml(s)}</pre>`, p.title || 'document') };
}

/* ---------- PPTX ---------- */
const EMU = 12700; // per point
const attr = (el, n) => el?.getAttribute(n);
const q = (el, sel) => el?.getElementsByTagName(sel)[0] ?? null;
const qa = (el, sel) => (el ? [...el.getElementsByTagName(sel)] : []);
function xfrmOf(el) { const x = q(el, 'a:xfrm') ?? q(el, 'p:xfrm'); if (!x) return null; const off = q(x, 'a:off'), ext = q(x, 'a:ext'); if (!off || !ext) return null; return { x: +attr(off, 'x') / EMU, y: +attr(off, 'y') / EMU, w: +attr(ext, 'cx') / EMU, h: +attr(ext, 'cy') / EMU }; }
const relTarget = (base, t) => { if (t.startsWith('/')) return t.slice(1); const parts = base.split('/').slice(0, -1); for (const s of t.split('/')) { if (s === '..') parts.pop(); else if (s !== '.') parts.push(s); } return parts.join('/'); };
async function rels(zip, path) { const rp = path.replace(/([^/]+)$/, '_rels/$1.rels'); const f = zip.file(rp); const map = {}; if (!f) return map; const d = new DOMParser().parseFromString(await f.async('text'), 'application/xml'); for (const r of qa(d, 'Relationship')) map[attr(r, 'Id')] = { target: relTarget(path, attr(r, 'Target')), type: attr(r, 'Type'), ext: attr(r, 'TargetMode') === 'External' }; return map; }
const hexColor = (el) => { const c = q(el, 'a:srgbClr'); if (c) { const v = parseInt(attr(c, 'val'), 16); return rgb(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255); } return null; };

async function pptxToPdf(file) {
  const JSZip = (await import('jszip')).default; const zip = await JSZip.loadAsync(file);
  const pres = new DOMParser().parseFromString(await zip.file('ppt/presentation.xml').async('text'), 'application/xml');
  const sz = q(pres, 'p:sldSz'); const W = +attr(sz, 'cx') / EMU || 720, H = +attr(sz, 'cy') / EMU || 405;
  const prels = await rels(zip, 'ppt/presentation.xml'); const order = qa(pres, 'p:sldId').map((s) => prels[attr(s, 'r:id')]?.target).filter(Boolean);
  const doc = await PDFDocument.create(); doc.setProducer('Dropkit by Krudex');
  const F = { r: await doc.embedFont(StandardFonts.Helvetica), b: await doc.embedFont(StandardFonts.HelveticaBold), i: await doc.embedFont(StandardFonts.HelveticaOblique), bi: await doc.embedFont(StandardFonts.HelveticaBoldOblique) };
  const set = new Set(F.r.getCharacterSet()); let replaced = 0;
  const clean = (t) => [...t].map((ch) => { if (set.has(ch.codePointAt(0))) return ch; const b = ch.normalize('NFKD').replace(/[̀-ͯ]/g, ''); if (b && [...b].every((c) => set.has(c.codePointAt(0)))) return b; if (/[‘’]/.test(ch)) return "'"; if (/[“”]/.test(ch)) return '"'; if (/\s/.test(ch)) return ' '; replaced++; return '?'; }).join('');
  const imgCache = {};
  async function embedImg(path) {
    if (imgCache[path] !== undefined) return imgCache[path]; const f = zip.file(path); if (!f) return (imgCache[path] = null);
    const bytes = await f.async('uint8array'); let img = null;
    try { if (/\.png$/i.test(path)) img = await doc.embedPng(bytes); else if (/\.jpe?g$/i.test(path)) img = await doc.embedJpg(bytes);
      else { const bm = await createImageBitmap(new Blob([bytes])); const c = canvasOf(bm.width, bm.height); c.getContext('2d').drawImage(bm, 0, 0); img = await doc.embedPng(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer()); } } catch { img = null; }
    return (imgCache[path] = img);
  }
  // placeholder positions from layout and master
  async function phMap(path) { const f = zip.file(path); const map = {}; if (!f) return { map, rels: {} }; const d = new DOMParser().parseFromString(await f.async('text'), 'application/xml');
    for (const sp of qa(d, 'p:sp')) { const ph = q(sp, 'p:ph'); const x = xfrmOf(sp); if (ph && x) { const key = attr(ph, 'type') || 'body'; map[`t:${key}`] ??= x; if (attr(ph, 'idx')) map[`i:${attr(ph, 'idx')}`] ??= x; } }
    return { map, rels: await rels(zip, path), dom: d }; }
  for (const path of order) {
    const xml = await zip.file(path)?.async('text'); if (!xml) continue; const d = new DOMParser().parseFromString(xml, 'application/xml'); const sr = await rels(zip, path);
    const layoutPath = Object.values(sr).find((r) => /slideLayout/.test(r.type))?.target; const layout = layoutPath ? await phMap(layoutPath) : { map: {}, rels: {} };
    const masterPath = Object.values(layout.rels).find((r) => /slideMaster/.test(r.type))?.target; const master = masterPath ? await phMap(masterPath) : { map: {} };
    const page = doc.addPage([W, H]);
    const bg = q(q(d, 'p:bg'), 'a:solidFill'); const bgc = bg && hexColor(bg); if (bgc) page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: bgc });
    const bgImg = q(q(d, 'p:bg'), 'a:blip'); if (bgImg) { const t = sr[attr(bgImg, 'r:embed')]; const im = t && await embedImg(t.target); if (im) page.drawImage(im, { x: 0, y: 0, width: W, height: H }); }
    const tree = q(d, 'p:spTree');
    const walk = async (parent, T) => {
      for (const el of [...parent.children]) {
        const tag = el.tagName;
        if (tag === 'p:grpSp') { const gx = q(q(el, 'p:grpSpPr'), 'a:xfrm'); let t2 = T; if (gx) { const off = q(gx, 'a:off'), ext = q(gx, 'a:ext'), co = q(gx, 'a:chOff'), ce = q(gx, 'a:chExt');
            if (off && ext && co && ce) { const sx = (+attr(ext, 'cx') || 1) / (+attr(ce, 'cx') || 1), sy = (+attr(ext, 'cy') || 1) / (+attr(ce, 'cy') || 1); const ox = +attr(off, 'x') / EMU, oy = +attr(off, 'y') / EMU, cx = +attr(co, 'x') / EMU, cy = +attr(co, 'y') / EMU;
              t2 = (b) => T({ x: ox + (b.x - cx) * sx, y: oy + (b.y - cy) * sy, w: b.w * sx, h: b.h * sy }); } } await walk(el, t2); continue; }
        if (tag !== 'p:sp' && tag !== 'p:pic' && tag !== 'p:graphicFrame' && tag !== 'p:cxnSp') continue;
        const ph = q(el, 'p:ph'); const phKey = ph ? (attr(ph, 'type') || 'body') : null;
        let box = xfrmOf(q(el, 'p:spPr') ?? el) ?? xfrmOf(el);
        if (!box && ph) box = layout.map[`i:${attr(ph, 'idx')}`] ?? layout.map[`t:${phKey}`] ?? master.map[`t:${phKey}`] ?? master.map[`t:${phKey === 'ctrTitle' ? 'title' : phKey === 'subTitle' ? 'body' : phKey}`];
        if (!box) continue; box = T(box); const top = H - box.y;
        const fill = q(q(el, 'p:spPr'), 'a:solidFill'); const fc = fill && hexColor(fill); const ln = q(q(el, 'p:spPr'), 'a:ln'); const lc = ln && q(ln, 'a:solidFill') && hexColor(q(ln, 'a:solidFill'));
        if (fc || lc) page.drawRectangle({ x: box.x, y: top - box.h, width: box.w, height: box.h, color: fc ?? undefined, borderColor: lc ?? undefined, borderWidth: lc ? Math.max(0.5, (+attr(ln, 'w') || 9525) / EMU) : 0 });
        if (tag === 'p:pic') { const bl = q(el, 'a:blip'); const t = bl && sr[attr(bl, 'r:embed')]; const im = t && !t.ext && await embedImg(t.target); if (im) page.drawImage(im, { x: box.x, y: top - box.h, width: box.w, height: box.h }); continue; }
        if (tag === 'p:graphicFrame') { // tables: draw a simple grid with text
          const rows = qa(el, 'a:tr'); if (!rows.length) continue; const cols = qa(el, 'a:gridCol').map((c) => +attr(c, 'w') / EMU); const rh = box.h / rows.length; let yy = top;
          for (const tr of rows) { let xx = box.x; qa(tr, 'a:tc').forEach((tc, ci) => { const cw = cols[ci] ?? box.w / Math.max(1, cols.length); page.drawRectangle({ x: xx, y: yy - rh, width: cw, height: rh, borderColor: rgb(0.7, 0.7, 0.75), borderWidth: 0.5 });
            const t = clean(qa(tc, 'a:t').map((x) => x.textContent).join(' ')); const fs = Math.min(12, rh * 0.5); let s = t; while (s && F.r.widthOfTextAtSize(s, fs) > cw - 6) s = s.slice(0, -1); if (s) page.drawText(s, { x: xx + 3, y: yy - rh / 2 - fs * 0.35, size: fs, font: F.r }); xx += cw; }); yy -= rh; }
          continue; }
        const body = q(el, 'p:txBody'); if (!body) continue;
        const bp = q(body, 'a:bodyPr'); const ins = { l: (+attr(bp, 'lIns') || 91440) / EMU, r: (+attr(bp, 'rIns') || 91440) / EMU, t: (+attr(bp, 'tIns') || 45720) / EMU, b: (+attr(bp, 'bIns') || 45720) / EMU };
        const scaleAttr = q(bp, 'a:normAutofit'); const fontScale = scaleAttr && attr(scaleAttr, 'fontScale') ? +attr(scaleAttr, 'fontScale') / 100000 : 1;
        const defSize = /title|ctrTitle/i.test(phKey ?? '') ? 40 : phKey === 'subTitle' ? 24 : phKey ? 20 : 18;
        const lines = []; const maxW = box.w - ins.l - ins.r;
        for (const para of qa(body, 'a:p')) {
          const ppr = q(para, 'a:pPr'); const algn = attr(ppr, 'algn') ?? (/ctrTitle|subTitle/.test(phKey ?? '') ? 'ctr' : 'l'); const lvl = +attr(ppr, 'lvl') || 0;
          const bullet = phKey === 'body' || q(ppr, 'a:buChar') ? (q(ppr, 'a:buNone') ? '' : '•  ') : '';
          const runs = [...para.children].filter((c) => c.tagName === 'a:r' || c.tagName === 'a:br' || c.tagName === 'a:fld').map((r) => { if (r.tagName === 'a:br') return { br: true }; const rp = q(r, 'a:rPr'); return { t: clean(q(r, 'a:t')?.textContent ?? ''), size: (+attr(rp, 'sz') / 100 || +attr(q(q(para, 'a:endParaRPr') ?? para, 'a:endParaRPr'), 'sz') / 100 || defSize) * fontScale, bold: attr(rp, 'b') === '1', ital: attr(rp, 'i') === '1', color: rp && q(rp, 'a:solidFill') ? hexColor(q(rp, 'a:solidFill')) : null }; });
          const fs0 = runs.find((r) => !r.br)?.size ?? defSize * fontScale;
          if (!runs.some((r) => r.t)) { lines.push({ words: [], h: fs0 * 1.2, algn }); continue; }
          let cur = { words: [], w: 0, h: 0, algn, indent: lvl * 18 }; let first = true;
          const push = () => { lines.push(cur); cur = { words: [], w: 0, h: 0, algn, indent: lvl * 18 + (bullet ? 14 : 0) }; };
          for (const r of runs) {
            if (r.br) { push(); continue; } const font = r.bold && r.ital ? F.bi : r.bold ? F.b : r.ital ? F.i : F.r;
            const toks = (first && bullet ? bullet : '') + r.t; first = false;
            for (const tk of toks.split(/(\s+)/)) { if (!tk) continue; const w = font.widthOfTextAtSize(tk, r.size); if (cur.w + w > maxW - cur.indent && cur.words.length && !/^\s+$/.test(tk)) push(); if (/^\s+$/.test(tk) && !cur.words.length) continue; cur.words.push({ t: tk, font, size: r.size, w, color: r.color }); cur.w += w; cur.h = Math.max(cur.h, r.size * 1.2); }
          }
          push();
        }
        const total = lines.reduce((a, l) => a + (l.h || 12), 0); const anchor = attr(bp, 'anchor') ?? (/title/i.test(phKey ?? '') && phKey !== 'subTitle' ? 'ctr' : 't');
        let yy = top - ins.t - (anchor === 'ctr' ? Math.max(0, (box.h - ins.t - ins.b - total) / 2) : anchor === 'b' ? Math.max(0, box.h - ins.t - ins.b - total) : 0);
        for (const l of lines) { const lh = l.h || 12; const w = l.words.reduce((a, x) => a + x.w, 0); let xx = box.x + ins.l + (l.indent ?? 0) + (l.algn === 'ctr' ? (maxW - (l.indent ?? 0) - w) / 2 : l.algn === 'r' ? maxW - (l.indent ?? 0) - w : 0);
          for (const wd of l.words) { if (wd.t.trim()) page.drawText(wd.t, { x: xx, y: yy - lh * 0.82, size: wd.size, font: wd.font, color: wd.color ?? rgb(0.1, 0.1, 0.12) }); xx += wd.w; } yy -= lh; }
      }
    };
    await walk(tree, (b) => b);
  }
  if (!doc.getPageCount()) throw new Error('No slides were found in this file.');
  return { bytes: await doc.save(), pages: doc.getPageCount(), replaced };
}

export const defs = {
  'text-to-pdf': {
    live: false, button: 'Create PDF', inHeight: 300, layout: 'stack', sample: 'Meeting notes — 10 December\n\n1. Launch plan approved.\n2. Budget review moved to Friday.\n\nAction items:\n  - Send the deck to the team\n  - Book the venue',
    opts: [{ k: 'title', type: 'text', label: 'Title (optional)' }, { k: 'font', type: 'select', label: 'Font', options: [['Helvetica', 'Sans (Helvetica)'], ['TimesRoman', 'Serif (Times)'], ['Courier', 'Monospace (Courier)']], dropdown: true }, ...common, { k: 'lh', type: 'range', label: 'Line spacing', min: 1, max: 2.2, step: 0.05, def: 1.4 }, { k: 'wrap', type: 'check', label: 'Wrap long lines', def: true }, { k: 'ln', type: 'check', label: 'Line numbers' }],
    fn: (s, p) => { if (!s.trim()) throw new Error('Type or paste some text first.'); return textPdf(s, p); },
  },
  'markdown-to-pdf': {
    live: false, button: 'Create PDF', inHeight: 320, layout: 'stack', sample: '# Project update\n\nWe shipped **three** features this sprint.\n\n## Highlights\n\n- Faster search\n- New *dark mode*\n- Export to CSV\n\n> Quality over speed.\n\n| Metric | Before | After |\n|---|---|---|\n| Load time | 2.4 s | 0.9 s |\n\n```js\nconsole.log("hello");\n```',
    opts: [{ k: 'title', type: 'text', label: 'Document title' }, ...common],
    fn: async (s, p) => { if (!s.trim()) throw new Error('Write or paste some Markdown first.'); return viaLayout(await mdToHtml(s), p, p.title || 'document'); },
  },
  'html-to-pdf': {
    live: false, button: 'Create PDF', inHeight: 300, layout: 'stack', sample: '<h1>Invoice #1042</h1>\n<p>Thank you for your business. <b>Payment is due within 14 days.</b></p>\n<table>\n<tr><th>Item</th><th>Qty</th><th>Price</th></tr>\n<tr><td>Design work</td><td>10 h</td><td>$900</td></tr>\n<tr><td>Hosting</td><td>1</td><td>$20</td></tr>\n</table>\n<ul><li>Bank transfer</li><li>Card</li></ul>',
    opts: [{ k: 'title', type: 'text', label: 'Document title' }, ...common],
    fn: async (s, p) => { if (!s.trim()) throw new Error('Paste some HTML first.'); const clean = await sanitize(s); return viaLayout(clean, p, p.title || 'page', 'Scripts and unsafe markup were removed. Your PDF is ready.'); },
  },
  'docx-to-pdf': {
    in: 'file', accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document', acceptFn: (f) => /\.docx$/i.test(f.name), hint: 'A Word document (.docx) · converted on this device', live: false, button: 'Convert to PDF',
    opts: common,
    fn: async (f, p) => {
      const mammoth = (await import('mammoth')).default ?? (await import('mammoth'));
      const r = await mammoth.convertToHtml({ arrayBuffer: await f.arrayBuffer() }, { styleMap: ['p[style-name=\'Title\'] => h1:fresh', 'p[style-name=\'Subtitle\'] => h2:fresh'] });
      const res = await viaLayout(r.value, { ...p, title: baseName(f.name) }, f.name);
      if (r.messages?.length && !res.note.includes('replaced')) res.note = `Converted. Some Word features have no PDF equivalent here (${r.messages.length} note${r.messages.length > 1 ? 's' : ''}), e.g. ${r.messages[0].message.slice(0, 90)}`;
      return res;
    },
  },
  'pptx-to-pdf': {
    in: 'file', accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation', acceptFn: (f) => /\.pptx$/i.test(f.name), hint: 'A PowerPoint file (.pptx) · converted on this device', live: false, button: 'Convert to PDF',
    fn: async (f) => {
      const r = await pptxToPdf(f);
      return { stats: [['Slides', r.pages], ['Size', fmtBytes(r.bytes.length)]], downloads: [[pdfBlob(r.bytes), `${baseName(f.name)}.pdf`, 'Download PDF']], noteKind: 'ok',
        note: `Converted ${r.pages} slides: text, images, shapes and tables. Animations, charts, SmartArt and theme fonts are simplified.${r.replaced ? ` ${r.replaced} non-Latin character(s) were replaced.` : ''}` };
    },
  },
};
