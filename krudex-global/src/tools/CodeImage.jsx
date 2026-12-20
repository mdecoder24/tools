// Code to Image: syntax-highlighted code rendered to a canvas with a window frame and background.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Copy } from 'lucide-react';
import { toast } from '../components/ui.jsx';
import { downloadBlob } from '../lib/util.js';

/* ---------- tiny highlighter ---------- */
const KW = {
  js: 'await async break case catch class const continue debugger default delete do else export extends finally for from function get if import in instanceof let new of return set static super switch this throw try typeof var void while with yield as interface type enum implements private public protected readonly declare namespace keyof',
  py: 'and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case self',
  go: 'break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var',
  rs: 'as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait type unsafe use where while',
  c: 'auto break case char const continue default do double else enum extern float for goto if int long register return short signed sizeof static struct switch typedef union unsigned void volatile while class namespace public private protected virtual template typename new delete this using bool true false nullptr include define string var foreach in out override readonly sealed abstract interface extends implements import package final throws boolean',
  php: 'abstract and array as break callable case catch class clone const continue declare default do echo else elseif empty enddeclare endfor endforeach endif endswitch endwhile extends final finally fn for foreach function global goto if implements include instanceof insteadof interface isset list match namespace new or print private protected public readonly require return static switch throw trait try unset use var while yield',
  rb: 'alias and begin break case class def defined do else elsif end ensure for if in module next nil not or redo rescue retry return self super then undef unless until when while yield puts require attr_accessor',
  sql: 'select from where and or not insert into values update set delete create table drop alter add primary key foreign references join left right inner outer full on group by order having limit offset as distinct union all case when then else end null is in like between exists index view with returning asc desc count sum avg min max',
  sh: 'if then else elif fi for while do done case esac in function return local export echo exit set unset readonly shift source alias cd sudo',
  css: '',
};
const LIT = new Set(['true', 'false', 'null', 'undefined', 'None', 'True', 'False', 'nil', 'NaN', 'Infinity']);
const LANGS = [['js', 'JavaScript / TypeScript'], ['py', 'Python'], ['html', 'HTML / XML'], ['css', 'CSS'], ['json', 'JSON'], ['sh', 'Shell'], ['sql', 'SQL'], ['go', 'Go'], ['rs', 'Rust'], ['c', 'C / C++ / C# / Java'], ['php', 'PHP'], ['rb', 'Ruby'], ['plain', 'Plain text']];
function guess(code) {
  if (/^\s*[{[]/.test(code) && (() => { try { JSON.parse(code); return true; } catch { return false; } })()) return 'json';
  if (/^\s*</.test(code)) return /^\s*<\?php/.test(code) ? 'php' : 'html';
  if (/\bdef \w+\(|^\s*import \w+$|print\(|:\s*$/m.test(code) && !/[;{}]\s*$/m.test(code)) return 'py';
  if (/\bfunc \w+\(|package main/.test(code)) return 'go'; if (/\bfn \w+|let mut |impl /.test(code)) return 'rs';
  if (/^\s*(select|insert|update|create|with)\b/im.test(code)) return 'sql'; if (/^#!|^\s*(echo|cd|sudo|npm|git) /m.test(code)) return 'sh';
  if (/^[.#]?[\w-]+\s*\{[^}]*:[^}]*\}/m.test(code)) return 'css'; if (/#include|public static void|System\.out|std::/.test(code)) return 'c';
  return 'js';
}
function tokenize(code, lang) {
  const out = []; const push = (t, c) => { if (!t) return; out.push([t, c]); };
  if (lang === 'plain') return [[code, 'text']];
  if (lang === 'html') {
    const re = /(<!--[\s\S]*?-->)|(<\/?)([\w:-]+)|([\w:-]+)(=)("[^"]*"|'[^']*')|(\/?>)|([^<]+)/g; let m; let inTag = false;
    while ((m = re.exec(code))) { if (m[1]) push(m[1], 'comment'); else if (m[2]) { push(m[2], 'punct'); push(m[3], 'tag'); inTag = true; } else if (m[4]) { push(m[4], 'attr'); push(m[5], 'punct'); push(m[6], 'string'); } else if (m[7]) { push(m[7], 'punct'); inTag = false; } else push(m[8], inTag ? 'text' : 'text'); }
    return out;
  }
  const kw = new Set((KW[lang] ?? KW.js).split(' ')); const ci = lang === 'sql';
  const lineC = { py: '#', sh: '#', rb: '#', sql: '--', css: null, json: null }[lang] ?? '//';
  const parts = [lineC && `${lineC.replace(/[/#-]/g, '\\$&')}[^\\n]*`, lang !== 'py' && lang !== 'sh' && lang !== 'rb' && '\\/\\*[\\s\\S]*?\\*\\/', lang === 'py' && '"""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\'', '"(?:\\\\.|[^"\\\\\\n])*"', "'(?:\\\\.|[^'\\\\\\n])*'", lang === 'js' && '`(?:\\\\.|[^`\\\\])*`', '\\b0x[0-9a-fA-F]+\\b|\\b\\d[\\d_]*\\.?\\d*(?:e[+-]?\\d+)?\\b', lang === 'css' ? '#[0-9a-fA-F]{3,8}\\b|[.#]?[a-zA-Z_-][\\w-]*' : '[A-Za-z_$@][\\w$]*', '\\s+', '.'].filter(Boolean);
  const re = new RegExp(parts.map((p) => `(${p})`).join('|'), 'g'); let m;
  while ((m = re.exec(code))) {
    const t = m[0]; let c = 'text';
    if (lineC && t.startsWith(lineC) || t.startsWith('/*') || t.startsWith('"""') || t.startsWith("'''")) c = 'comment';
    else if (/^["'`]/.test(t)) c = lang === 'json' && /^\s*:/.test(code.slice(re.lastIndex)) ? 'attr' : 'string';
    else if (/^(0x|\d)/.test(t)) c = 'number';
    else if (lang === 'css') c = /^#[0-9a-fA-F]+$/.test(t) && /[:\s]/.test(code[m.index - 1] ?? '') ? 'number' : /^[.#]/.test(t) ? 'tag' : /^\s*:/.test(code.slice(re.lastIndex)) ? 'attr' : /^[a-z-]+$/.test(t) && /[{,]\s*$|^\s*$/.test(code.slice(0, m.index).split('\n').pop()) ? 'tag' : 'text';
    else if (/^[A-Za-z_$@]/.test(t)) { if (LIT.has(t)) c = 'number'; else if (kw.has(ci ? t.toLowerCase() : t)) c = 'keyword'; else if (/^\s*\(/.test(code.slice(re.lastIndex))) c = 'func'; else if (/^[A-Z]/.test(t) && lang !== 'sql') c = 'type'; else if (t.startsWith('@')) c = 'attr'; }
    else if (/^[{}()[\];,.:]$/.test(t)) c = 'punct'; else if (/^[=+\-*/%<>!&|^~?]$/.test(t)) c = 'op';
    push(t, c);
  }
  return out;
}
function toLines(tokens) { const lines = [[]]; for (const [t, c] of tokens) { const parts = t.split('\n'); parts.forEach((p, i) => { if (i) lines.push([]); if (p) lines.at(-1).push([p.replace(/\t/g, '  '), c]); }); } return lines; }

const THEMES = {
  midnight: { name: 'Midnight', bg: '#1e1f29', fg: '#e6e6f0', comment: '#6b7394', keyword: '#ff79c6', string: '#9be28a', number: '#bd93f9', func: '#61d4f2', type: '#8be9fd', attr: '#ffb86c', tag: '#ff6b8b', punct: '#a9abc3', op: '#ff79c6', ln: '#4b4f66' },
  daylight: { name: 'Daylight', bg: '#ffffff', fg: '#24292f', comment: '#8a929b', keyword: '#cf222e', string: '#0a3069', number: '#0550ae', func: '#8250df', type: '#953800', attr: '#116329', tag: '#116329', punct: '#57606a', op: '#cf222e', ln: '#c0c6cc' },
  ocean: { name: 'Ocean', bg: '#0f1b2d', fg: '#d6deeb', comment: '#637777', keyword: '#c792ea', string: '#ecc48d', number: '#f78c6c', func: '#82aaff', type: '#ffcb8b', attr: '#addb67', tag: '#7fdbca', punct: '#89a4bb', op: '#c792ea', ln: '#3b4f66' },
  ember: { name: 'Ember', bg: '#272822', fg: '#f8f8f2', comment: '#88846f', keyword: '#f92672', string: '#e6db74', number: '#ae81ff', func: '#a6e22e', type: '#66d9ef', attr: '#fd971f', tag: '#f92672', punct: '#cfcfc2', op: '#f92672', ln: '#5c5d55' },
  paper: { name: 'Paper', bg: '#fdf6e3', fg: '#586e75', comment: '#93a1a1', keyword: '#859900', string: '#2aa198', number: '#d33682', func: '#268bd2', type: '#b58900', attr: '#cb4b16', tag: '#268bd2', punct: '#657b83', op: '#859900', ln: '#c9c2ad' },
  mono: { name: 'Mono', bg: '#111111', fg: '#eeeeee', comment: '#777777', keyword: '#ffffff', string: '#bbbbbb', number: '#dddddd', func: '#ffffff', type: '#dddddd', attr: '#cccccc', tag: '#ffffff', punct: '#999999', op: '#cccccc', ln: '#444444' },
};
const BGS = { sunset: ['#ff7e5f', '#feb47b'], aurora: ['#7f7fd5', '#86a8e7', '#91eae4'], candy: ['#f857a6', '#ff5858'], ocean: ['#2193b0', '#6dd5ed'], forest: ['#134e5e', '#71b280'], dusk: ['#2c3e50', '#fd746c'], lime: ['#a8e063', '#56ab2f'], night: ['#0f0c29', '#302b63', '#24243e'], gold: ['#f7971e', '#ffd200'], none: null };
const FONT = '"JetBrains Mono", "SF Mono", "Cascadia Code", Menlo, Consolas, "Liberation Mono", monospace';

function render(code, o) {
  const th = THEMES[o.theme]; const lang = o.lang === 'auto' ? guess(code) : o.lang; const lines = toLines(tokenize(code.replace(/\s+$/, ''), lang));
  const fs = +o.size, lh = Math.round(fs * 1.55), S = +o.scale; const meas = document.createElement('canvas').getContext('2d'); meas.font = `${fs}px ${FONT}`;
  const gut = o.lines ? meas.measureText(String(lines.length)).width + fs * 1.4 : 0;
  const textW = Math.max(fs * 20, ...lines.map((l) => l.reduce((a, [t]) => a + meas.measureText(t).width, 0)));
  const head = o.chrome === 'none' ? 0 : fs * 2.6; const ip = fs * 1.4;
  const winW = Math.ceil(gut + textW + ip * 2), winH = Math.ceil(head + ip * 1.2 + lines.length * lh + ip * 0.9);
  const pad = o.bg === 'none' ? (o.shadow ? 40 : 0) : +o.pad; const W = Math.max(winW + pad * 2, o.width === 'auto' ? 0 : +o.width), H = winH + pad * 2;
  const c = document.createElement('canvas'); c.width = W * S; c.height = H * S; const g = c.getContext('2d'); g.scale(S, S);
  if (BGS[o.bg]) { const cols = BGS[o.bg]; const gr = g.createLinearGradient(0, 0, W, H); cols.forEach((col, i) => gr.addColorStop(i / (cols.length - 1), col)); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  else if (o.bg === 'solid') { g.fillStyle = o.solid; g.fillRect(0, 0, W, H); }
  const x0 = (W - winW) / 2, y0 = pad, r = +o.radius;
  if (o.shadow) { g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 40; g.shadowOffsetY = 18; g.fillStyle = th.bg; g.beginPath(); g.roundRect(x0, y0, winW, winH, r); g.fill(); g.restore(); }
  g.fillStyle = th.bg; g.beginPath(); g.roundRect(x0, y0, winW, winH, r); g.fill();
  g.strokeStyle = 'rgba(127,127,127,.18)'; g.lineWidth = 1; g.stroke();
  if (o.chrome !== 'none') {
    if (o.chrome === 'mac') ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(x0 + ip + i * fs * 1.25, y0 + head / 2 + 2, fs * 0.42, 0, Math.PI * 2); g.fill(); });
    else { g.strokeStyle = th.comment; g.lineWidth = 1.4; const yy = y0 + head / 2 + 2; [0, 1, 2].forEach((i) => { const xx = x0 + winW - ip - i * fs * 1.6; g.beginPath(); if (i === 0) { g.moveTo(xx - 5, yy - 5); g.lineTo(xx + 5, yy + 5); g.moveTo(xx + 5, yy - 5); g.lineTo(xx - 5, yy + 5); } else if (i === 1) g.strokeRect(xx - 5, yy - 5, 10, 10); else { g.moveTo(xx - 5, yy); g.lineTo(xx + 5, yy); } g.stroke(); }); }
    if (o.title) { g.fillStyle = th.comment; g.font = `${fs * 0.9}px ${FONT}`; g.textAlign = 'center'; g.fillText(o.title, x0 + winW / 2, y0 + head / 2 + fs * 0.35 + 2); g.textAlign = 'left'; }
  }
  g.font = `${fs}px ${FONT}`; g.textBaseline = 'alphabetic';
  const hl = new Set(String(o.hl).split(',').flatMap((p) => { const [a, b] = p.split('-').map((x) => parseInt(x, 10)); return Number.isFinite(a) ? Array.from({ length: (Number.isFinite(b) ? b : a) - a + 1 }, (_, i) => a + i) : []; }));
  lines.forEach((ln, i) => {
    const y = y0 + head + ip * 0.9 + i * lh;
    if (hl.has(i + 1)) { g.fillStyle = o.theme === 'daylight' || o.theme === 'paper' ? 'rgba(255,212,0,.25)' : 'rgba(255,255,255,.08)'; g.fillRect(x0, y - 2, winW, lh); }
    const by = y + lh * 0.7;
    if (o.lines) { g.fillStyle = th.ln; g.textAlign = 'right'; g.fillText(String(i + (+o.start || 1)), x0 + ip + gut - fs * 0.9, by); g.textAlign = 'left'; }
    let x = x0 + ip + gut; for (const [t, cl] of ln) { g.fillStyle = th[cl] ?? th.fg; if (cl === 'comment' && o.italic) g.font = `italic ${fs}px ${FONT}`; g.fillText(t, x, by); x += g.measureText(t).width; if (cl === 'comment' && o.italic) g.font = `${fs}px ${FONT}`; }
  });
  return { canvas: c, lang };
}

const SAMPLE = `// Debounce: run fn after calls stop for \`wait\` ms
export function debounce(fn, wait = 200) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

const onResize = debounce(() => console.log('resized!'), 300);
window.addEventListener('resize', onResize);`;

export default function CodeToImage() {
  const [code, setCode] = useState(SAMPLE);
  const [o, setO] = useState({ lang: 'auto', theme: 'midnight', bg: 'aurora', solid: '#ffd400', pad: 64, chrome: 'mac', title: 'debounce.js', lines: true, start: 1, size: 16, radius: 12, shadow: true, italic: true, scale: 2, width: 'auto', hl: '' });
  const set = (k) => (e) => setO((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const holder = useRef(null);
  const { canvas, lang } = useMemo(() => render(code || ' ', o), [code, o]);
  useEffect(() => { const h = holder.current; if (!h) return; h.replaceChildren(canvas); Object.assign(h.firstChild.style, { maxWidth: '100%', height: 'auto', borderRadius: '8px' }); }, [canvas]);
  const blob = (type = 'image/png') => new Promise((ok) => canvas.toBlob(ok, type, 0.95));
  const name = (o.title || 'code').replace(/\.\w+$/, '').replace(/\W+/g, '-') || 'code';
  const sel = (k, label, opts) => <label style={{ display: 'grid', gap: 4 }}><span className="label" style={{ margin: 0 }}>{label}</span><select className="field" value={o[k]} onChange={set(k)}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
  return (
    <div className="stack">
      <div className="grid2" style={{ alignItems: 'start' }}>
        <textarea className="field" value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} style={{ minHeight: 300, fontFamily: FONT, fontSize: 13 }} aria-label="Code" placeholder="Paste code here" />
        <div className="panel" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10, alignContent: 'start' }}>
          {sel('lang', `Language${o.lang === 'auto' ? ` (${LANGS.find((l) => l[0] === lang)?.[1] ?? lang})` : ''}`, [['auto', 'Auto-detect'], ...LANGS])}
          {sel("theme", "Theme", Object.entries(THEMES).map(([k, v]) => [k, v.name]))}
          {sel("bg", "Background", [...Object.keys(BGS).filter((k) => k !== 'none').map((k) => [k, k[0].toUpperCase() + k.slice(1)]), ['solid', 'Solid color'], ['none', 'Transparent']])}
          {o.bg === 'solid' && <label style={{ display: 'grid', gap: 4 }}><span className="label" style={{ margin: 0 }}>Color</span><input type="color" value={o.solid} onChange={set('solid')} style={{ width: '100%', height: 36 }} /></label>}
          {sel("chrome", "Window", [['mac', 'macOS'], ['win', 'Windows'], ['none', 'None']])}
          <label style={{ display: 'grid', gap: 4 }}><span className="label" style={{ margin: 0 }}>Title</span><input className="field" value={o.title} onChange={set('title')} /></label>
          <label style={{ display: 'grid', gap: 4 }}><span className="label" style={{ margin: 0 }}>Font size · {o.size}px</span><input type="range" min={10} max={28} value={o.size} onChange={set('size')} /></label>
          <label style={{ display: 'grid', gap: 4 }}><span className="label" style={{ margin: 0 }}>Padding · {o.pad}px</span><input type="range" min={0} max={160} step={4} value={o.pad} onChange={set('pad')} /></label>
          <label style={{ display: 'grid', gap: 4 }}><span className="label" style={{ margin: 0 }}>Corners · {o.radius}px</span><input type="range" min={0} max={28} value={o.radius} onChange={set('radius')} /></label>
          {sel("width", "Canvas width", [['auto', 'Fit code'], ['1080', '1080 (square-ish posts)'], ['1200', '1200 (blog / OG)'], ['1600', '1600 (slides)']])}
          {sel("scale", "Export scale", [['1', '1×'], ['2', '2× (sharp)'], ['3', '3×'], ['4', '4×']])}
          <label style={{ display: 'grid', gap: 4 }}><span className="label" style={{ margin: 0 }}>Highlight lines</span><input className="field" value={o.hl} onChange={set('hl')} placeholder="e.g. 3, 5-6" /></label>
          <label className="check"><input type="checkbox" checked={o.lines} onChange={set('lines')} />Line numbers</label>
          <label className="check"><input type="checkbox" checked={o.shadow} onChange={set('shadow')} />Shadow</label>
          <label className="check"><input type="checkbox" checked={o.italic} onChange={set('italic')} />Italic comments</label>
        </div>
      </div>
      <div className="row">
        <button className="btn btn-lg btn-primary" onClick={async () => downloadBlob(await blob(), `${name}.png`)}><Download size={16} />Download PNG</button>
        <button className="btn btn-lg btn-secondary" onClick={async () => downloadBlob(await blob(o.bg === 'none' ? 'image/webp' : 'image/jpeg'), `${name}.${o.bg === 'none' ? 'webp' : 'jpg'}`)}>{o.bg === 'none' ? 'WebP' : 'JPG'}</button>
        <button className="btn btn-lg btn-secondary" onClick={async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob() })]); toast('Image copied'); } catch { toast('Copying images is not supported here, use Download.'); } }}><Copy size={16} />Copy image</button>
        <span className="muted">{canvas.width}×{canvas.height}px</span>
      </div>
      <div ref={holder} className="panel" style={{ textAlign: 'center', background: 'repeating-conic-gradient(rgba(127,127,127,.15) 0 25%, transparent 0 50%) 0 0/20px 20px' }} />
    </div>
  );
}
