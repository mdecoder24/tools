import { escHtml } from './util.js';

const PALETTE = ['#3554f5', '#e5735f', '#2e9e6a', '#c48a12', '#8a5cd6', '#d1508f', '#2a9bb0', '#7a8a3a'];
const nice = (v) => { const e = 10 ** Math.floor(Math.log10(Math.abs(v) || 1)); const f = v / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; };
const fmt = (v) => (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : Math.abs(v) >= 1e3 ? (v / 1e3).toFixed(1) + 'k' : +v.toFixed(2) + '');

/** Returns a self-contained SVG string. type: bar | line | scatter | pie | histogram. */
export function svgChart({ type, labels = [], series = [], points = [], title = '', w = 760, h = 380 }) {
  const P = { l: 56, r: 18, t: title ? 36 : 16, b: 56 };
  const iw = w - P.l - P.r, ih = h - P.t - P.b;
  let body = '';
  const head = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" font-family="Inter, system-ui, sans-serif" font-size="11" style="background:#fff;border-radius:10px">` +
    (title ? `<text x="${w / 2}" y="22" text-anchor="middle" font-size="14" font-weight="700" fill="#222">${escHtml(title)}</text>` : '');
  if (type === 'pie') {
    const vals = (series[0]?.values ?? []).map((v) => (Number.isFinite(v) ? v : 0)); const total = vals.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    const cx = P.l + ih / 2 + 10, cy = P.t + ih / 2, r = ih / 2; let a0 = -Math.PI / 2;
    vals.forEach((v, i) => {
      const a1 = a0 + Math.min(0.99999, Math.max(0, v) / total) * Math.PI * 2; const large = a1 - a0 > Math.PI ? 1 : 0;
      body += `<path d="M${cx},${cy} L${cx + r * Math.cos(a0)},${cy + r * Math.sin(a0)} A${r},${r} 0 ${large} 1 ${cx + r * Math.cos(a1)},${cy + r * Math.sin(a1)} Z" fill="${PALETTE[i % PALETTE.length]}" stroke="#fff" stroke-width="1.5"/>`;
      a0 = a1;
    });
    labels.slice(0, 16).forEach((l, i) => { body += `<rect x="${cx + r + 30}" y="${P.t + i * 20}" width="11" height="11" rx="2" fill="${PALETTE[i % PALETTE.length]}"/><text x="${cx + r + 47}" y="${P.t + i * 20 + 10}" fill="#333">${escHtml(String(l).slice(0, 30))} · ${((vals[i] / total) * 100).toFixed(1)}%</text>`; });
    return head + body + '</svg>';
  }
  let xs, ymin, ymax;
  if (type === 'scatter') {
    xs = points.map((p) => p[0]); const ys = points.map((p) => p[1]);
    if (!ys.length) throw new Error('No rows have a number in both columns.');
    ymin = ys.reduce((a, b) => Math.min(a, b), 0); ymax = ys.reduce((a, b) => Math.max(a, b), -Infinity);
  } else {
    const all = series.flatMap((s) => s.values).filter(Number.isFinite);
    if (!all.length) throw new Error('That column has no numbers to chart.');
    ymin = all.reduce((a, b) => Math.min(a, b), 0); ymax = all.reduce((a, b) => Math.max(a, b), 0);
  }
  if (ymax === ymin) ymax = ymin + 1;
  const step = nice((ymax - ymin) / 5); ymin = Math.floor(ymin / step) * step; ymax = Math.ceil(ymax / step) * step;
  const Y = (v) => P.t + ih - ((v - ymin) / (ymax - ymin)) * ih;
  for (let v = ymin; v <= ymax + step / 2; v += step) body += `<line x1="${P.l}" x2="${w - P.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#eee"/><text x="${P.l - 8}" y="${Y(v) + 4}" text-anchor="end" fill="#777">${fmt(v)}</text>`;
  if (type === 'scatter') {
    let xmin = xs.reduce((a, b) => Math.min(a, b)), xmax = xs.reduce((a, b) => Math.max(a, b)); if (xmax === xmin) xmax = xmin + 1;
    const xs2 = nice((xmax - xmin) / 6); xmin = Math.floor(xmin / xs2) * xs2; xmax = Math.ceil(xmax / xs2) * xs2;
    const X = (v) => P.l + ((v - xmin) / (xmax - xmin)) * iw;
    for (let v = xmin; v <= xmax + xs2 / 2; v += xs2) body += `<text x="${X(v)}" y="${h - P.b + 18}" text-anchor="middle" fill="#777">${fmt(v)}</text>`;
    points.slice(0, 5000).forEach(([x, y]) => { body += `<circle cx="${X(x)}" cy="${Y(y)}" r="3.5" fill="${PALETTE[0]}" fill-opacity=".65"/>`; });
  } else {
    const n = labels.length || 1, bw = iw / n;
    const showEvery = Math.ceil(n / 24);
    labels.forEach((l, i) => { if (i % showEvery === 0) body += `<text transform="translate(${P.l + bw * (i + 0.5)},${h - P.b + 14}) rotate(${n > 10 ? -35 : 0})" text-anchor="${n > 10 ? 'end' : 'middle'}" fill="#555">${escHtml(String(l).slice(0, 16))}</text>`; });
    if (type === 'bar' || type === 'histogram') {
      const k = series.length, gap = type === 'histogram' ? 0.5 : bw * 0.18, sw = (bw - gap * 2) / k;
      series.forEach((s, si) => s.values.forEach((v, i) => { if (!Number.isFinite(v)) return; const y0 = Y(Math.max(0, v)), y1 = Y(Math.min(0, v));
        body += `<rect x="${P.l + bw * i + gap + si * sw}" y="${y0}" width="${Math.max(1, sw - 1)}" height="${Math.max(0.5, y1 - y0)}" rx="${type === 'histogram' ? 0 : 2}" fill="${PALETTE[si % PALETTE.length]}"/>`; }));
    } else {
      series.forEach((s, si) => {
        const pts = s.values.map((v, i) => (Number.isFinite(v) ? `${P.l + bw * (i + 0.5)},${Y(v)}` : null)).filter(Boolean);
        body += `<polyline points="${pts.join(' ')}" fill="none" stroke="${PALETTE[si % PALETTE.length]}" stroke-width="2.2" stroke-linejoin="round"/>`;
        if (pts.length < 60) pts.forEach((p) => { const [x, y] = p.split(','); body += `<circle cx="${x}" cy="${y}" r="3" fill="${PALETTE[si % PALETTE.length]}"/>`; });
      });
    }
    if (series.length > 1) series.forEach((s, i) => { body += `<rect x="${P.l + i * 130}" y="${h - 14}" width="10" height="10" rx="2" fill="${PALETTE[i % PALETTE.length]}"/><text x="${P.l + i * 130 + 15}" y="${h - 5}" fill="#333">${escHtml(String(s.name).slice(0, 18))}</text>`; });
  }
  body += `<line x1="${P.l}" x2="${w - P.r}" y1="${Y(Math.max(ymin, Math.min(0, ymax)))}" y2="${Y(Math.max(ymin, Math.min(0, ymax)))}" stroke="#bbb"/>`;
  return head + body + '</svg>';
}
