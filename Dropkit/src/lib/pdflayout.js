// Lays out simple HTML (headings, paragraphs, inline styles, lists, code, quotes, tables, images, hr)
// into a real text PDF with pdf-lib standard fonts. Browser only (uses DOMParser / canvas).
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { canvasOf } from './util.js';

export const PAPER = { a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008], a5: [419.53, 595.28], a3: [841.89, 1190.55] };
const H_SIZES = { h1: 2, h2: 1.6, h3: 1.3, h4: 1.12, h5: 1, h6: 0.9 };

export async function htmlToPdf(html, { paper = 'a4', landscape = false, margin = 54, size = 11, title = '', pageNumbers = true, lineHeight = 1.45 } = {}) {
  const doc = await PDFDocument.create();
  if (title) doc.setTitle(title); doc.setProducer('Dropkit by Krudex'); doc.setCreator('Dropkit by Krudex');
  const F = {
    r: await doc.embedFont(StandardFonts.Helvetica), b: await doc.embedFont(StandardFonts.HelveticaBold), i: await doc.embedFont(StandardFonts.HelveticaOblique), bi: await doc.embedFont(StandardFonts.HelveticaBoldOblique),
    m: await doc.embedFont(StandardFonts.Courier), mb: await doc.embedFont(StandardFonts.CourierBold),
  };
  const charset = new Set(F.r.getCharacterSet()); let replaced = 0;
  const clean = (s) => [...s.replace(/ /g, ' ').replace(/[‐-‒]/g, '-').replace(/−/g, '-').replace(/\t/g, '    ')].map((ch) => { if (charset.has(ch.codePointAt(0))) return ch; const base = ch.normalize('NFKD').replace(/[̀-ͯ]/g, ''); if (base && [...base].every((c) => charset.has(c.codePointAt(0)))) return base; if (/\s/.test(ch)) return ' '; replaced++; return '?'; }).join('');
  let [W, H] = PAPER[paper] ?? PAPER.a4; if (landscape) [W, H] = [H, W];
  const CW = W - margin * 2; let page, y;
  const newPage = () => { page = doc.addPage([W, H]); y = H - margin; };
  newPage();
  const need = (h) => { if (y - h < margin) newPage(); };
  const fontOf = (s) => (s.mono ? (s.bold ? F.mb : F.m) : s.bold && s.italic ? F.bi : s.bold ? F.b : s.italic ? F.i : F.r);

  /** Wraps runs [{text, style}] into lines of words with x offsets. */
  function wrap(runs, width, fs) {
    const lines = []; let line = [], lw = 0;
    const push = () => { lines.push({ words: line, width: lw }); line = []; lw = 0; };
    for (const r of runs) {
      if (r.br) { push(); continue; }
      const f = fontOf(r.s), sz = fs * (r.s.scale ?? 1);
      const parts = clean(r.text).split(/(\s+)/);
      for (const p of parts) {
        if (!p) continue;
        if (/^\s+$/.test(p)) { if (line.length) { const sw = f.widthOfTextAtSize(' ', sz); line.push({ t: ' ', f, sz, s: r.s, w: sw }); lw += sw; } continue; }
        let wd = f.widthOfTextAtSize(p, sz);
        if (lw + wd > width && line.length) { while (line.length && line[line.length - 1].t === ' ') lw -= line.pop().w; push(); }
        if (wd > width) { // break very long words
          let chunk = ''; for (const ch of p) { const cw = f.widthOfTextAtSize(chunk + ch, sz); if (cw > width && chunk) { line.push({ t: chunk, f, sz, s: r.s, w: f.widthOfTextAtSize(chunk, sz) }); push(); chunk = ch; } else chunk += ch; }
          wd = f.widthOfTextAtSize(chunk, sz); line.push({ t: chunk, f, sz, s: r.s, w: wd }); lw += wd; continue;
        }
        line.push({ t: p, f, sz, s: r.s, w: wd }); lw += wd;
      }
    }
    if (line.length) push();
    return lines;
  }
  function drawLines(lines, x0, fs, { align = 'left', width = CW, color } = {}) {
    for (const ln of lines) {
      const lh = Math.max(fs, ...ln.words.map((w) => w.sz)) * lineHeight; need(lh);
      let x = x0 + (align === 'center' ? (width - ln.width) / 2 : align === 'right' ? width - ln.width : 0);
      for (const w of ln.words) {
        if (w.t !== ' ') {
          if (w.s.mono && !w.s.block) page.drawRectangle({ x: x - 1, y: y - lh + (lh - w.sz) / 2 - 1.5, width: w.w + 2, height: w.sz + 3, color: rgb(0.94, 0.94, 0.95) });
          page.drawText(w.t, { x, y: y - lh + (lh - w.sz) / 2 + w.sz * 0.22, size: w.sz, font: w.f, color: w.s.link ? rgb(0.13, 0.3, 0.85) : color ?? rgb(0.1, 0.1, 0.12) });
          if (w.s.link || w.s.u) page.drawLine({ start: { x, y: y - lh + (lh - w.sz) / 2 + w.sz * 0.1 }, end: { x: x + w.w, y: y - lh + (lh - w.sz) / 2 + w.sz * 0.1 }, thickness: 0.5, color: w.s.link ? rgb(0.13, 0.3, 0.85) : rgb(0, 0, 0) });
          if (w.s.strike) page.drawLine({ start: { x, y: y - lh / 2 }, end: { x: x + w.w, y: y - lh / 2 }, thickness: 0.6 });
        }
        x += w.w;
      }
      y -= lh;
    }
  }
  function runsOf(node, s = {}) {
    const out = [];
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { const t = s.pre ? n.textContent : n.textContent.replace(/\s+/g, ' '); if (t) { if (s.pre) t.split('\n').forEach((l, i) => { if (i) out.push({ br: true }); out.push({ text: l, s }); }); else out.push({ text: t, s }); } continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName.toLowerCase();
      if (tag === 'br') { out.push({ br: true }); continue; }
      if (tag === 'img') { out.push({ text: n.alt ? `[${n.alt}]` : '', s: { ...s, italic: true } }); continue; }
      const ns = { ...s };
      if (tag === 'b' || tag === 'strong' || /bold|[6-9]00/.test(n.getAttribute('style') ?? '')) ns.bold = true;
      if (tag === 'i' || tag === 'em' || /italic/.test(n.getAttribute('style') ?? '')) ns.italic = true;
      if (tag === 'code' || tag === 'kbd' || tag === 'samp') ns.mono = true;
      if (tag === 'a' && n.getAttribute('href')) ns.link = n.getAttribute('href');
      if (tag === 'u' || tag === 'ins') ns.u = true;
      if (tag === 's' || tag === 'del' || tag === 'strike') ns.strike = true;
      if (tag === 'sub' || tag === 'sup' || tag === 'small') ns.scale = 0.8;
      out.push(...runsOf(n, ns));
    }
    return out;
  }
  async function image(el, x0, width) {
    try {
      const src = el.getAttribute('src'); if (!src) return;
      const blob = await (await fetch(src)).blob(); let img;
      if (/png/.test(blob.type)) img = await doc.embedPng(await blob.arrayBuffer());
      else if (/jpe?g/.test(blob.type)) img = await doc.embedJpg(await blob.arrayBuffer());
      else { const bm = await createImageBitmap(blob); const c = canvasOf(bm.width, bm.height); c.getContext('2d').drawImage(bm, 0, 0); img = await doc.embedPng(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer()); }
      let w = Math.min(width, img.width * 0.75), h = (img.height * w) / img.width; const maxH = H - margin * 2;
      if (h > maxH) { h = maxH; w = (img.width * h) / img.height; }
      need(h + 6); page.drawImage(img, { x: x0 + (width - w) / 2, y: y - h, width: w, height: h }); y -= h + 8;
    } catch { /* skip unreadable images */ }
  }
  async function table(el, x0, width) {
    const rows = [...el.querySelectorAll('tr')]; if (!rows.length) return;
    const ncol = Math.max(...rows.map((r) => r.children.length)); const cw = width / ncol, pad = 4, fs = size * 0.9;
    for (const tr of rows) {
      const cells = [...tr.children].map((td) => ({ head: td.tagName === 'TH', lines: wrap(runsOf(td, td.tagName === 'TH' ? { bold: true } : {}), cw - pad * 2, fs) }));
      const rh = Math.max(...cells.map((c) => c.lines.length * fs * 1.3)) + pad * 2;
      need(rh);
      cells.forEach((c, i) => {
        const cx = x0 + i * cw; page.drawRectangle({ x: cx, y: y - rh, width: cw, height: rh, borderColor: rgb(0.78, 0.79, 0.82), borderWidth: 0.6, color: c.head ? rgb(0.95, 0.95, 0.97) : undefined });
        let ly = y - pad; for (const ln of c.lines) { let x = cx + pad; for (const w of ln.words) { if (w.t !== ' ') page.drawText(w.t, { x, y: ly - fs, size: w.sz, font: w.f, color: rgb(0.1, 0.1, 0.12) }); x += w.w; } ly -= fs * 1.3; }
      });
      y -= rh;
    }
    y -= size * 0.6;
  }
  async function block(el, x0, width, ctx = {}) {
    for (const n of el.childNodes) {
      if (n.nodeType === 3) { if (n.textContent.trim()) drawLines(wrap([{ text: n.textContent.replace(/\s+/g, ' '), s: {} }], width, size), x0, size, { width }); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName.toLowerCase(); const align = n.getAttribute('align') || (n.style?.textAlign) || 'left';
      if (H_SIZES[tag]) {
        const fs = size * H_SIZES[tag]; need(fs * 3); y -= fs * 0.55;
        drawLines(wrap(runsOf(n, { bold: true }), width, fs), x0, fs, { width, align });
        if (tag === 'h1' || tag === 'h2') { page.drawLine({ start: { x: x0, y: y - 2 }, end: { x: x0 + width, y: y - 2 }, thickness: tag === 'h1' ? 0.9 : 0.5, color: rgb(0.85, 0.86, 0.88) }); y -= 6; }
        y -= fs * 0.25;
      } else if (tag === 'p' || tag === 'div' && ![...n.children].some((c) => /^(p|div|ul|ol|table|h\d|pre|blockquote)$/i.test(c.tagName))) {
        const r = runsOf(n); if (r.length) { drawLines(wrap(r, width, size), x0, size, { width, align }); y -= size * 0.6; }
        for (const im of n.querySelectorAll(':scope > img, :scope > * > img')) await image(im, x0, width);
      } else if (tag === 'ul' || tag === 'ol') {
        let i = +(n.getAttribute('start') || 1); const depth = ctx.depth ?? 0;
        for (const li of n.children) {
          if (li.tagName !== 'LI') continue;
          const ind = 16; const bullet = tag === 'ol' ? `${i++}.` : ['•', '-', '·'][depth % 3];
          const inlineNodes = [...li.childNodes].filter((c) => !(c.nodeType === 1 && /^(ul|ol|p|pre|table|blockquote)$/i.test(c.tagName)));
          const tmp = li.ownerDocument.createElement('span'); inlineNodes.forEach((c) => tmp.appendChild(c.cloneNode(true)));
          const box = li.querySelector(':scope > input[type=checkbox]');
          const lines = wrap(runsOf(tmp), width - ind, size); need(size * lineHeight);
          page.drawText(clean(box ? (box.checked ? '[x]' : '[ ]') : bullet), { x: x0 + 2, y: y - size * lineHeight + size * 0.45, size: size, font: F.r, color: rgb(0.3, 0.3, 0.35) });
          if (lines.length) drawLines(lines, x0 + ind, size, { width: width - ind }); else y -= size * lineHeight;
          for (const sub of li.children) if (/^(ul|ol|p|pre|table|blockquote)$/i.test(sub.tagName)) { const wrapper = li.ownerDocument.createElement('div'); wrapper.appendChild(sub.cloneNode(true)); await block(wrapper, x0 + ind, width - ind, { depth: depth + 1 }); }
        }
        y -= size * 0.5;
      } else if (tag === 'pre') {
        const fs = size * 0.86; const lines = wrap(runsOf(n, { mono: true, pre: true, block: true }), width - 16, fs);
        const lh = fs * 1.35; let i = 0;
        while (i < lines.length) { const fit = Math.max(1, Math.floor((y - margin - 12) / lh)); const chunk = lines.slice(i, i + fit); const bh = chunk.length * lh + 12; if (y - bh < margin && i === 0 && y < H - margin - 1) { newPage(); continue; }
          page.drawRectangle({ x: x0, y: y - bh, width, height: bh, color: rgb(0.96, 0.96, 0.97), borderColor: rgb(0.88, 0.88, 0.9), borderWidth: 0.5 }); y -= 6;
          for (const ln of chunk) { let x = x0 + 8; for (const w of ln.words) { if (w.t !== ' ') page.drawText(w.t, { x, y: y - lh + fs * 0.32, size: fs, font: w.f, color: rgb(0.15, 0.15, 0.2) }); x += w.w; } y -= lh; }
          y -= 6; i += chunk.length; if (i < lines.length) newPage(); }
        y -= size * 0.6;
      } else if (tag === 'blockquote') {
        const y0 = y; const p0 = page; await block(n, x0 + 14, width - 14, ctx); if (p0 === page) page.drawLine({ start: { x: x0 + 3, y: y0 }, end: { x: x0 + 3, y: y + size * 0.4 }, thickness: 2.5, color: rgb(0.8, 0.81, 0.85) });
      } else if (tag === 'hr') { need(14); y -= 7; page.drawLine({ start: { x: x0, y }, end: { x: x0 + width, y }, thickness: 0.7, color: rgb(0.8, 0.8, 0.83) }); y -= 9; }
      else if (tag === 'table') await table(n, x0, width);
      else if (tag === 'img') await image(n, x0, width);
      else if (tag === 'br') y -= size * lineHeight;
      else if (/^(script|style|head|title|meta|link|noscript|template)$/.test(tag)) continue;
      else await block(n, x0, width, ctx);
    }
  }
  const dom = new DOMParser().parseFromString(html, 'text/html');
  await block(dom.body, margin, CW);
  if (pageNumbers) { const pages = doc.getPages(); pages.forEach((p, i) => { const t = `${i + 1} / ${pages.length}`; p.drawText(t, { x: W / 2 - F.r.widthOfTextAtSize(t, 8.5) / 2, y: margin / 2 - 3, size: 8.5, font: F.r, color: rgb(0.55, 0.55, 0.6) }); }); }
  return { bytes: await doc.save(), pages: doc.getPageCount(), replaced };
}
