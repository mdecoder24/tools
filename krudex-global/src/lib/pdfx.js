// Browser-only PDF helpers: pdf.js rendering/text, qpdf (WASM) encryption & compression.
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import qpdfWasmUrl from '@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url';
import { canvasOf } from './util.js';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
export { pdfjs };

export async function openPdf(fileOrBytes, password) {
  const data = fileOrBytes instanceof Uint8Array ? fileOrBytes.slice() : new Uint8Array(await fileOrBytes.arrayBuffer());
  const task = pdfjs.getDocument({ data, password, isEvalSupported: false });
  try { const doc = await task.promise; if (typeof doc.destroy !== 'function') doc.destroy = () => task.destroy(); return doc; }
  catch (e) { if (e?.name === 'PasswordException') throw new Error(password ? 'Incorrect password.' : 'This PDF is password-protected. Use Unlock PDF first.'); throw new Error('This file could not be read as a PDF.'); }
}
/** Renders page n (1-based) to a canvas at the given scale (1 = 72 dpi). */
export async function renderPage(doc, n, scale = 2, bg = '#ffffff') {
  const page = await doc.getPage(n); const vp = page.getViewport({ scale });
  const c = canvasOf(Math.ceil(vp.width), Math.ceil(vp.height)); const x = c.getContext('2d');
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height); }
  await page.render({ canvasContext: x, canvas: c, viewport: vp }).promise; page.cleanup();
  return c;
}
/** Text of one page, with line breaks reconstructed from positions. */
export async function pageText(doc, n) {
  const page = await doc.getPage(n); const tc = await page.getTextContent();
  let out = '', lastY = null, lastX = null;
  for (const it of tc.items) {
    if (!('str' in it)) continue;
    const y = it.transform[5], x = it.transform[4];
    if (lastY !== null && Math.abs(y - lastY) > Math.max(2, (it.height || 10) * 0.4)) out += Math.abs(y - lastY) > (it.height || 10) * 1.8 ? '\n\n' : '\n';
    else if (lastX !== null && x - lastX > 1 && !out.endsWith(' ') && !it.str.startsWith(' ')) out += ' ';
    out += it.str; if (it.hasEOL) out += '\n';
    lastY = y; lastX = x + (it.width || 0);
  }
  page.cleanup();
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
export async function pageItems(doc, n) { const page = await doc.getPage(n); const vp = page.getViewport({ scale: 1 }); const tc = await page.getTextContent(); return { vp, items: tc.items.filter((i) => 'str' in i), styles: tc.styles }; }

/** Embedded raster images on a page → canvases. */
export async function pageImages(doc, n) {
  const page = await doc.getPage(n); const ops = await page.getOperatorList(); const out = []; const seen = new Set();
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    if (fn !== pdfjs.OPS.paintImageXObject && fn !== pdfjs.OPS.paintInlineImageXObject && fn !== pdfjs.OPS.paintImageXObjectRepeat) continue;
    const arg = ops.argsArray[i][0];
    let img = typeof arg === 'string' ? await new Promise((res) => { const get = (store) => { try { store.get(arg, res); return true; } catch { return false; } }; if (!(page.objs.has?.(arg) && get(page.objs)) && !get(page.commonObjs)) res(null); setTimeout(() => res(null), 4000); }) : arg;
    if (!img || seen.has(typeof arg === 'string' ? arg : i)) continue; seen.add(typeof arg === 'string' ? arg : i);
    const w = img.width, h = img.height; if (!w || !h) continue;
    const c = canvasOf(w, h), x = c.getContext('2d');
    if (img.bitmap) x.drawImage(img.bitmap, 0, 0);
    else if (img.data) {
      const id = x.createImageData(w, h), d = img.data;
      if (d.length === w * h * 4) id.data.set(d);
      else if (d.length === w * h * 3) for (let p = 0, q = 0; p < d.length; p += 3, q += 4) { id.data[q] = d[p]; id.data[q + 1] = d[p + 1]; id.data[q + 2] = d[p + 2]; id.data[q + 3] = 255; }
      else if (d.length === w * h) for (let p = 0; p < d.length; p++) { id.data[p * 4] = id.data[p * 4 + 1] = id.data[p * 4 + 2] = d[p]; id.data[p * 4 + 3] = 255; }
      else { const bits = Math.ceil(w / 8); for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) { const v = (d[y * bits + (xx >> 3)] >> (7 - (xx & 7))) & 1 ? 255 : 0; const q = (y * w + xx) * 4; id.data[q] = id.data[q + 1] = id.data[q + 2] = v; id.data[q + 3] = 255; } }
      x.putImageData(id, 0, 0);
    } else continue;
    out.push(c);
  }
  page.cleanup(); return out;
}

/* ---------- qpdf ---------- */
let qpdfP;
async function qpdf() {
  qpdfP ??= import('@neslinesli93/qpdf-wasm').then((m) => (m.default ?? m)({ locateFile: () => qpdfWasmUrl, print: () => {}, printErr: (t) => { qpdfErr.push(t); } }));
  return qpdfP;
}
const qpdfErr = [];
/** Runs qpdf with input bytes at /in.pdf and returns /out.pdf. args may use IN and OUT placeholders. */
export async function runQpdf(bytes, args) {
  const q = await qpdf(); qpdfErr.length = 0;
  const id = Math.random().toString(36).slice(2); const IN = `/in-${id}.pdf`, OUT = `/out-${id}.pdf`;
  q.FS.writeFile(IN, bytes);
  let rc; try { rc = q.callMain(args.map((a) => (a === 'IN' ? IN : a === 'OUT' ? OUT : a))); } catch (e) { rc = e?.status ?? 2; }
  try { q.FS.unlink(IN); } catch { /* ignore */ }
  if (rc !== 0 && rc !== 3) { try { q.FS.unlink(OUT); } catch { /* ignore */ } const msg = qpdfErr.join(' '); throw new Error(/invalid password/i.test(msg) || (!msg && args.some((x) => String(x).startsWith('--password'))) ? 'Incorrect password.' : msg.replace(/\/in-\w+\.pdf:?\s*/g, '') || 'qpdf could not process this file.'); }
  const out = q.FS.readFile(OUT); q.FS.unlink(OUT); return out;
}
export async function isEncrypted(bytes) { const q = await qpdf(); const id = Math.random().toString(36).slice(2); q.FS.writeFile(`/c-${id}.pdf`, bytes); const rc = q.callMain(['--is-encrypted', `/c-${id}.pdf`]); q.FS.unlink(`/c-${id}.pdf`); return rc === 0; }
