import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, X, Eraser } from 'lucide-react';
import { DropZone } from '../../components/ui.jsx';
import { loadImg, canvasOf, toBlob, MIME_EXT, baseName, downloadBlob, zipBlobs, fmtBytes, friendlyError } from '../../lib/util.js';
import { Opts, cleanOpts, initOpts, usePendingFiles } from './common.jsx';

const isImg = (f) => f.type.startsWith('image/') || /\.(svg|avif|heic|bmp|ico)$/i.test(f.name);
const PREVIEW_MAX = 1200;

/** Draws a loaded image to a canvas, optionally capped to maxSide for previews. */
export function imgCanvas(img, maxSide) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const s = maxSide ? Math.min(1, maxSide / Math.max(w, h)) : 1;
  const c = canvasOf(Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/** Lays several canvases out in a grid for previewing multi-file results. */
function montage(cs) {
  const list = cs.slice(0, 16), cols = Math.ceil(Math.sqrt(list.length)), cell = 260, gap = 10;
  const rows = Math.ceil(list.length / cols);
  const m = canvasOf(cols * (cell + gap) + gap, rows * (cell + gap) + gap);
  const x = m.getContext('2d');
  list.forEach((c, i) => {
    const s = Math.min(cell / c.width, cell / c.height, 4), w = c.width * s, h = c.height * s;
    x.imageSmoothingEnabled = s < 1;
    x.drawImage(c, gap + (i % cols) * (cell + gap) + (cell - w) / 2, gap + Math.floor(i / cols) * (cell + gap) + (cell - h) / 2, w, h);
  });
  return m;
}

/**
 * def = {
 *   params, apply(src, p, ctx) => canvas | Blob | [{ name, canvas | blob }]  (ctx = { files, preview, index, scale })
 *   preview(src, p, ctx) optional preview-only renderer, previewSource: show the source with region overlay
 *   regions: 'one' | 'many' (drag rectangles on the preview; stored in p.regions as normalized {x,y,w,h})
 *   out: 'keep' | mime | (p) => mime, quality(p), single, suffix, fileName(p, f), zipName, needsImage: false, combine, button
 * }
 */
export default function ImageFx({ def }) {
  const [files, setFiles] = usePendingFiles(isImg);
  const [raw, setP] = useState(() => ({ ...initOpts(def.params), ...(def.regions ? { regions: [] } : {}) }));
  const p = useMemo(() => cleanOpts(def.params, raw), [def, raw]);
  const [preview, setPreview] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const noInput = def.needsImage === false;
  const optional = !!def.optionalImage;

  const outType = (file, p2) => {
    const o = typeof def.out === 'function' ? def.out(p2) : def.out ?? 'keep';
    if (o !== 'keep') return o;
    return MIME_EXT[file?.type] && file.type !== 'image/gif' && file.type !== 'image/svg+xml' && file.type !== 'image/bmp' ? file.type : 'image/png';
  };

  useEffect(() => {
    if (!files[0] && !noInput && !optional) { setPreview(null); return; }
    let off = false, url;
    const t = setTimeout(async () => {
      try {
        setErr('');
        let src = null, scale = 1;
        if (!noInput && files[0]) { const img = await loadImg(files[0]); src = imgCanvas(img, PREVIEW_MAX); scale = src.width / (img.naturalWidth || img.width); }
        const ctx = { files, preview: true, index: 0, scale };
        let r = def.previewSource ? src : def.preview ? await def.preview(src, p, ctx) : await def.apply(def.combine ? null : src, p, ctx);
        if (Array.isArray(r)) r = r.some((x) => x.canvas) ? montage(r.filter((x) => x.canvas).map((x) => x.canvas)) : r[0]?.blob;
        if (off) return;
        if (r instanceof Blob) { url = URL.createObjectURL(r); setPreview(url); } else setPreview(r.toDataURL());
      } catch (e) { if (!off) { setErr(friendlyError(e)); setPreview(null); } }
    }, 140);
    return () => { off = true; clearTimeout(t); if (url) setTimeout(() => URL.revokeObjectURL(url), 30000); };
  }, [files, p]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async () => {
    setBusy(true); setErr('');
    try {
      const list = noInput || (optional && !files.length) ? [null] : def.combine ? [files] : files;
      const out = [];
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        const single = f && !Array.isArray(f) ? f : files[0];
        const src = !f || noInput || def.combine ? null : imgCanvas(await loadImg(f));
        const r = await def.apply(src, p, { files, preview: false, index: i, scale: 1, file: single });
        const base = single ? baseName(single.name) : 'image';
        if (Array.isArray(r)) {
          for (const item of r) out.push({ name: list.length > 1 ? `${base}/${item.name}` : item.name, blob: item.blob ?? await toBlob(item.canvas, item.type ?? 'image/png', 0.92) });
        } else if (r instanceof Blob) {
          out.push({ name: def.fileName ? def.fileName(p, single) : `${base}${def.suffix ?? ''}.${MIME_EXT[r.type] ?? 'bin'}`, blob: r });
        } else {
          const blob = await toBlob(r, outType(single, p), def.quality ? def.quality(p) : 0.92);
          out.push({ name: def.fileName ? def.fileName(p, single) : `${base}${def.suffix ?? ''}.${MIME_EXT[blob.type] ?? 'png'}`, blob });
        }
      }
      if (out.length === 1) downloadBlob(out[0].blob, out[0].name.split('/').pop());
      else downloadBlob(await zipBlobs(out), `${def.zipName ?? (files[0] && list.length === 1 ? baseName(files[0].name) : 'images')}.zip`);
    } catch (e) { setErr(friendlyError(e)); }
    setBusy(false);
  };

  const multi = !def.single;
  return (
    <div className="stack">
      {!noInput && (
        <>
          <DropZone accept="image/*" multiple={multi} onFiles={(f) => setFiles((prev) => (multi ? [...prev, ...f.filter(isImg)] : f.filter(isImg).slice(0, 1)))}
            hint={def.hint ?? (optional ? 'Optional photo · processed on this device' : def.combine ? 'Add two or more images · order them below' : multi ? 'One or many images · processed on this device' : 'PNG, JPEG, WebP, AVIF, GIF, BMP, SVG')} />
          {files.map((f, i) => (
            <div className="file-row" key={f.name + i}>
              {def.combine && <span className="mono muted" style={{ width: 20 }}>{i + 1}</span>}
              <span className="name">{f.name}</span><span className="muted">{fmtBytes(f.size)}</span>
              {def.combine && <button className="icon-btn" aria-label="Move up" disabled={!i} onClick={() => setFiles((x) => { const a = [...x]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; return a; })}>↑</button>}
              <button className="icon-btn" aria-label={`Remove ${f.name}`} onClick={() => setFiles((x) => x.filter((_, j) => j !== i))}><X size={14} /></button>
            </div>
          ))}
        </>
      )}
      <Opts opts={def.params} values={raw} set={setP} />
      {err && <div className="err" role="alert">{err}</div>}
      {preview && (
        <div className="panel">
          {def.regions ? <RegionPicker src={preview} mode={def.regions} aspect={def.aspect?.(p)} regions={p.regions} onChange={(regions) => setP((v) => ({ ...v, regions }))} />
            : <img className="preview-img" src={preview} alt="Preview" style={{ maxHeight: 560 }} />}
          {def.regions && (
            <div className="row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
              <span className="muted" style={{ fontSize: 12.5 }}>{def.regionHint ?? (def.regions === 'one' ? 'Drag on the image to select an area.' : 'Drag on the image to mark areas. Add as many as you need.')}</span>
              {p.regions.length > 0 && <button className="btn btn-sm btn-secondary" onClick={() => setP((v) => ({ ...v, regions: [] }))}><Eraser size={13} />Clear</button>}
            </div>
          )}
        </div>
      )}
      {(files.length > 0 || noInput || optional) && (
        <button className="btn btn-lg btn-primary" disabled={busy || (def.combine && files.length < (def.minFiles ?? 2))} onClick={run}>
          <Download size={17} />{busy ? 'Processing…' : def.combine && files.length < (def.minFiles ?? 2) ? `Add at least ${def.minFiles ?? 2} images` : !noInput && files.length > 1 && !def.combine ? `Process ${files.length} images (ZIP)` : def.button ?? 'Download'}
        </button>
      )}
    </div>
  );
}

/** Image with draggable rectangle selection. Regions are normalized (0..1). */
function RegionPicker({ src, mode, regions, onChange, aspect }) {
  const box = useRef(null);
  const [draft, setDraft] = useState(null);
  const pt = (e) => { const r = box.current.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  const rectOf = (a, b) => {
    let w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]);
    const sx = b[0] < a[0] ? -1 : 1, sy = b[1] < a[1] ? -1 : 1;
    if (aspect && box.current) {
      const r = box.current.getBoundingClientRect(), k = r.width / (aspect * r.height);
      h = w * k; const maxH = sy < 0 ? a[1] : 1 - a[1]; if (h > maxH) { h = maxH; w = h / k; }
    }
    return { x: sx < 0 ? a[0] - w : a[0], y: sy < 0 ? a[1] - h : a[1], w, h };
  };
  const down = (e) => { e.preventDefault(); box.current.setPointerCapture(e.pointerId); const a = pt(e); setDraft({ a, r: { x: a[0], y: a[1], w: 0, h: 0 } }); };
  const move = (e) => { if (draft) setDraft({ ...draft, r: rectOf(draft.a, pt(e)) }); };
  const up = () => { if (draft && draft.r.w > 0.005 && draft.r.h > 0.005) onChange(mode === 'one' ? [draft.r] : [...regions, draft.r]); setDraft(null); };
  const all = draft ? [...(mode === 'one' ? [] : regions), draft.r] : regions;
  return (
    <div ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} style={{ position: 'relative', width: 'fit-content', maxWidth: '100%', margin: '0 auto', cursor: 'crosshair', touchAction: 'none', userSelect: 'none' }}>
      <img src={src} alt="Preview" draggable={false} style={{ display: 'block', maxWidth: '100%', maxHeight: 560 }} />
      {mode === 'one' && all[0] && <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,.45)', clipPath: `polygon(0 0,100% 0,100% 100%,0 100%,0 0,${all[0].x * 100}% ${all[0].y * 100}%,${all[0].x * 100}% ${(all[0].y + all[0].h) * 100}%,${(all[0].x + all[0].w) * 100}% ${(all[0].y + all[0].h) * 100}%,${(all[0].x + all[0].w) * 100}% ${all[0].y * 100}%,${all[0].x * 100}% ${all[0].y * 100}%)`, pointerEvents: 'none' }} />}
      {all.map((r, i) => <div key={i} style={{ position: 'absolute', left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`, border: '2px dashed #fff', outline: '1px solid #3554f5', pointerEvents: 'none' }} />)}
    </div>
  );
}
