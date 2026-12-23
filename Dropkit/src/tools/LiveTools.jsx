// Interactive, stateful tools: calculators, clocks & timers, QR scanner, TOTP, keyboard inspector, metronome.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, Flag, Trash2, Plus, X, Camera, Volume2, VolumeX, Download, RefreshCw } from 'lucide-react';
import { DropZone, CopyBtn, toast } from '../components/ui.jsx';
import { evaluate, makeEnv, fmtResult } from '../lib/mathexpr.js';
import { downloadBlob } from '../lib/util.js';

/* ---------- shared ---------- */
function useStored(key, init) {
  const [v, setV] = useState(() => { try { const s = localStorage.getItem('kx:' + key); return s != null ? JSON.parse(s) : init; } catch { return init; } });
  useEffect(() => { try { localStorage.setItem('kx:' + key, JSON.stringify(v)); } catch { /* quota or private mode */ } }, [key, v]);
  return [v, setV];
}
let actx;
const audio = () => (actx ??= new (window.AudioContext || window.webkitAudioContext)());
export function beep({ freq = 880, dur = 0.15, vol = 0.3, type = 'sine', when = 0 } = {}) {
  const a = audio(); if (a.state === 'suspended') a.resume();
  const t = a.currentTime + when, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
const alarm = () => { for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) beep({ freq: 1046, dur: 0.12, when: r * 0.9 + k * 0.18, vol: 0.35, type: 'square' }); };
const pad2 = (n) => String(Math.floor(n)).padStart(2, '0');
function fmtMs(ms, cs = true) { ms = Math.max(0, ms); const h = Math.floor(ms / 3.6e6), m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1000) % 60, c = Math.floor(ms / 10) % 100; return `${h ? h + ':' : ''}${pad2(m)}:${pad2(s)}${cs ? '.' + pad2(c) : ''}`; }
function useTitle(t) { useEffect(() => { if (!t) return undefined; const old = document.title; document.title = t; return () => { document.title = old; }; }, [t]); }
function useTick(ms, on = true) { const [, f] = useState(0); useEffect(() => { if (!on) return undefined; const id = setInterval(() => f((x) => x + 1), ms); return () => clearInterval(id); }, [ms, on]); }
function Ring({ frac, size = 260, stroke = 10, children, color = 'var(--accent, #ffd400)' }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <div style={{ position: 'relative', width: size, height: size, margin: '0 auto' }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(127,127,127,.18)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, frac)))} style={{ transition: 'stroke-dashoffset .25s linear' }} />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>{children}</div>
    </div>
  );
}
const big = { fontSize: 'clamp(40px, 9vw, 64px)', fontWeight: 700, fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em', lineHeight: 1 };

/* ==================== Scientific calculator ==================== */
const KEYS_BASIC = [
  ['sin(', 'cos(', 'tan(', 'ln(', 'log('], ['√(', '^', '!', '(', ')'], ['7', '8', '9', '÷', 'C'], ['4', '5', '6', '×', '⌫'], ['1', '2', '3', '−', 'ans'], ['0', '.', 'π', '+', '='],
];
const KEYS_PRO = [
  ['2nd', 'deg', 'MC', 'MR', 'M+', 'M−'],
  ['sin(', 'cos(', 'tan(', 'sinh(', 'cosh(', 'tanh('],
  ['x²', 'x³', '^', '√(', 'cbrt(', 'root('],
  ['ln(', 'log(', 'log2(', 'exp(', '10^', 'e'],
  ['nCr(', 'nPr(', '!', 'abs(', 'mod(', '%'],
  ['(', ')', ',', 'EE', 'rand(', 'π'],
  ['7', '8', '9', '÷', 'C', '⌫'], ['4', '5', '6', '×', 'gcd(', 'lcm('], ['1', '2', '3', '−', 'ans', '1/x'], ['0', '.', '±', '+', '=', '='],
];
const SECOND = { 'sin(': 'asin(', 'cos(': 'acos(', 'tan(': 'atan(', 'sinh(': 'asinh(', 'cosh(': 'acosh(', 'tanh(': 'atanh(', 'ln(': 'exp(', 'log(': '10^', 'x²': '√(', 'x³': 'cbrt(' };

export function SciCalc({ pro = false }) {
  const [expr, setExpr] = useState('');
  const [angle, setAngle] = useStored('calc-angle', 'deg');
  const [hist, setHist] = useStored(pro ? 'calc-hist-pro' : 'calc-hist', []);
  const [mem, setMem] = useStored('calc-mem', 0);
  const [ans, setAns] = useState(() => hist[0]?.v ?? 0);
  const [second, setSecond] = useState(false);
  const [err, setErr] = useState('');
  const [justDone, setJustDone] = useState(false);
  const input = useRef(null);
  const env = useMemo(() => makeEnv({ angle, ans, vars: { M: mem } }), [angle, ans, mem]);
  const preview = useMemo(() => { try { const v = evaluate(expr, env); return Number.isNaN(v) && !expr.trim() ? '' : fmtResult(v); } catch { return ''; } }, [expr, env]);

  const run = useCallback(() => {
    if (!expr.trim()) return;
    try { const v = evaluate(expr, env); setHist((h) => [{ e: expr, r: fmtResult(v), v }, ...h].slice(0, 100)); setAns(v); setExpr(fmtResult(v).replace(/^Not a number$|^∞$|^−∞$/, '')); setErr(''); setJustDone(true); }
    catch (e) { setErr(e.message); }
  }, [expr, env, setHist]);
  const curVal = () => { try { return evaluate(expr || '0', env); } catch { return NaN; } };
  const press = (k) => {
    setErr(''); input.current?.focus();
    const key = second && SECOND[k] ? SECOND[k] : k; if (k !== '2nd' && second) setSecond(false);
    const ins = (t) => { setExpr((e) => (justDone && /^[\d.(πea-z√]/.test(t) && !/^(ans)/.test(t) ? t : e + t)); setJustDone(false); };
    switch (key) {
      case '=': return run();
      case 'C': setExpr(''); setJustDone(false); return undefined;
      case '⌫': setExpr((e) => e.replace(/(asin\(|acos\(|atan\(|asinh\(|acosh\(|atanh\(|sinh\(|cosh\(|tanh\(|sin\(|cos\(|tan\(|log2\(|log\(|ln\(|exp\(|sqrt\(|√\(|cbrt\(|root\(|nCr\(|nPr\(|abs\(|mod\(|gcd\(|lcm\(|rand\(|ans|.)$/, '')); return undefined;
      case '2nd': setSecond((s) => !s); return undefined;
      case 'deg': setAngle((a) => (a === 'deg' ? 'rad' : a === 'rad' ? 'grad' : 'deg')); return undefined;
      case 'MC': setMem(0); toast('Memory cleared'); return undefined;
      case 'MR': ins('M'); return undefined;
      case 'M+': { const v = curVal(); if (Number.isFinite(v)) { setMem((m) => m + v); toast(`M = ${fmtResult(mem + v)}`); } return undefined; }
      case 'M−': { const v = curVal(); if (Number.isFinite(v)) { setMem((m) => m - v); toast(`M = ${fmtResult(mem - v)}`); } return undefined; }
      case 'x²': ins('²'); return undefined; case 'x³': ins('³'); return undefined;
      case '10^': ins('10^('); return undefined; case 'EE': ins('e'); return undefined;
      case '1/x': setExpr((e) => `1/(${e || '0'})`); setJustDone(false); return undefined;
      case '±': setExpr((e) => (e.startsWith('-(') && e.endsWith(')') ? e.slice(2, -1) : `-(${e || '0'})`)); setJustDone(false); return undefined;
      case 'ans': setExpr((e) => (justDone ? 'ans' : e + 'ans')); setJustDone(false); return undefined;
      case '^': case '×': case '÷': case '+': case '−': case '!': case '%': setExpr((e) => e + key); setJustDone(false); return undefined;
      default: ins(key); return undefined;
    }
  };
  const keys = pro ? KEYS_PRO : KEYS_BASIC; const cols = keys[0].length;
  const label = (k) => (k === 'deg' ? angle.toUpperCase() : second && SECOND[k] ? SECOND[k].replace('(', '') : (k === '(' ? k : k.replace(/\($/, ''))).replace('^', 'xʸ').replace(/^10xʸ$/, '10ˣ');
  return (
    <div className="grid2" style={{ alignItems: 'start', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)' }}>
      <div className="panel stack">
        <div style={{ textAlign: 'right' }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="muted" style={{ fontSize: 12 }}>{angle.toUpperCase()}{mem ? ` · M = ${fmtResult(mem)}` : ''}{second ? ' · 2nd' : ''}</span>
            {!pro && <div className="tabs" style={{ width: 170 }}>{['deg', 'rad'].map((a) => <button key={a} className={angle === a ? 'on' : ''} onClick={() => setAngle(a)}>{a.toUpperCase()}</button>)}</div>}
          </div>
          <input ref={input} className="field" aria-label="Expression" value={expr} autoFocus spellCheck={false}
            onChange={(e) => { setExpr(e.target.value); setJustDone(false); setErr(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); run(); } else if (e.key === 'Escape') setExpr(''); }}
            style={{ fontSize: 26, textAlign: 'right', fontVariantNumeric: 'tabular-nums', marginTop: 8 }} placeholder="Type or tap, e.g. 2sin(30)+5!" />
          <div style={{ minHeight: 24, marginTop: 6, fontSize: 18 }} className={err ? 'err' : 'muted'}>{err || (preview && !justDone ? `= ${preview}` : '')}</div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 6 }}>
          {keys.flat().map((k, i) => {
            const op = /^[÷×−+=^]$/.test(k), eq = k === '=', num = /^[\d.]$/.test(k);
            if (pro && eq && keys.flat()[i - 1] === '=') return null;
            return <button key={i} onClick={() => press(k)} className={`btn ${eq ? 'btn-primary' : num ? 'btn-secondary' : 'btn-secondary'}`}
              style={{ gridColumn: pro && eq ? 'span 2' : undefined, padding: '12px 4px', fontSize: num ? 18 : 14, fontWeight: num || op ? 600 : 500, opacity: num ? 1 : 0.92, background: (k === '2nd' && second) ? 'var(--accent, #ffd400)' : undefined, color: (k === '2nd' && second) ? '#000' : undefined }}>{label(k)}</button>;
          })}
        </div>
      </div>
      <div className="panel">
        <div className="row" style={{ justifyContent: 'space-between' }}><b>History</b>{hist.length > 0 && <button className="btn btn-sm btn-secondary" onClick={() => setHist([])}><Trash2 size={13} />Clear</button>}</div>
        {!hist.length && <p className="muted">Results appear here. Click one to reuse it.</p>}
        <div style={{ maxHeight: 460, overflow: 'auto', marginTop: 8 }}>
          {hist.map((h, i) => (
            <button key={i} className="btn btn-secondary" style={{ display: 'block', width: '100%', textAlign: 'right', marginBottom: 6, padding: '8px 10px' }} onClick={() => { setExpr(h.e); setJustDone(false); input.current?.focus(); }}>
              <div className="muted" style={{ fontSize: 12, wordBreak: 'break-all' }}>{h.e}</div><div style={{ fontSize: 18, fontWeight: 600 }}>= {h.r}</div>
            </button>
          ))}
        </div>
        <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>Keyboard works too: Enter to calculate, Esc to clear. Supports implicit multiplication (2π, 3(4+1)), postfix ! and %, ans{pro ? ', M (memory), nCr/nPr, log(x, base) and root(x, n)' : ''}.</p>
      </div>
    </div>
  );
}
export const ScientificCalculator = () => <SciCalc />;
export const ScientificCalculatorPro = () => <SciCalc pro />;

/* ==================== World clock ==================== */
const DEFAULT_ZONES = ['America/Los_Angeles', 'America/New_York', 'Europe/London', 'Europe/Berlin', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney'];
// Big cities people type that are not time zone names themselves
const CITY = Object.fromEntries([
  ['Asia/Kolkata', 'india,mumbai,delhi,new delhi,bengaluru,bangalore,chennai,hyderabad,pune,ahmedabad'], ['Asia/Shanghai', 'china,beijing,shenzhen'], ['America/Los_Angeles', 'san francisco,seattle,las vegas,san diego'],
  ['America/New_York', 'boston,washington,miami,atlanta,philadelphia'], ['America/Chicago', 'dallas,houston,austin'], ['America/Toronto', 'ottawa,montreal'], ['Asia/Dubai', 'uae,abu dhabi'], ['Australia/Sydney', 'canberra'],
  ['Europe/London', 'uk,manchester,edinburgh'], ['Europe/Berlin', 'germany,munich,frankfurt,hamburg'], ['Asia/Tokyo', 'japan,osaka,kyoto'], ['America/Sao_Paulo', 'rio,rio de janeiro,brasilia'],
].flatMap(([z, s]) => s.split(',').map((c) => [c, z])));
const canon = (z) => { try { return new Intl.DateTimeFormat('en', { timeZone: z }).resolvedOptions().timeZone; } catch { return z; } };
const zoneCity = (z) => z.split('/').pop().replace(/_/g, ' ');
function zoneOffset(z, d = new Date()) { const p = new Intl.DateTimeFormat('en-US', { timeZone: z, timeZoneName: 'longOffset' }).formatToParts(d).find((x) => x.type === 'timeZoneName')?.value ?? 'GMT'; const m = p.match(/([+-])(\d\d):?(\d\d)?/); return m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +(m[3] ?? 0)) : 0; }
export function WorldClock() {
  const [zones, setZones] = useStored('world-zones', DEFAULT_ZONES);
  const [h24, setH24] = useStored('world-24h', true);
  const [shift, setShift] = useState(0); // minutes offset for planning
  const [add, setAdd] = useState('');
  useTick(1000);
  const all = useMemo(() => { try { return [...new Set([...Intl.supportedValuesOf('timeZone'), ...DEFAULT_ZONES])].sort(); } catch { return DEFAULT_ZONES; } }, []);
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const now = new Date(Date.now() + shift * 60000); const localOff = -now.getTimezoneOffset();
  const card = (z, isLocal) => {
    const t = new Intl.DateTimeFormat(undefined, { timeZone: z, hour: '2-digit', minute: '2-digit', second: shift ? undefined : '2-digit', hour12: !h24 }).format(now);
    const date = new Intl.DateTimeFormat(undefined, { timeZone: z, weekday: 'short', day: 'numeric', month: 'short' }).format(now);
    const hr = +new Intl.DateTimeFormat('en-US', { timeZone: z, hour: 'numeric', hour12: false }).format(now) % 24;
    const diff = (zoneOffset(z, now) - localOff) / 60;
    const work = hr >= 9 && hr < 18, night = hr < 6 || hr >= 21;
    return (
      <div key={z} className="panel" style={{ position: 'relative', borderLeft: `4px solid ${work ? '#2fbf71' : night ? '#5b6bd6' : '#f0a020'}` }}>
        {!isLocal && <button className="icon-btn" aria-label="Remove" style={{ position: 'absolute', top: 8, right: 8 }} onClick={() => setZones((zs) => zs.filter((x) => x !== z))}><X size={14} /></button>}
        <div className="muted" style={{ fontSize: 13 }}>{isLocal ? 'Your time · ' : ''}{zoneCity(z)} {night ? '🌙' : '☀️'}</div>
        <div style={{ fontSize: 32, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{t}</div>
        <div className="muted" style={{ fontSize: 13 }}>{date} · {isLocal ? 'local' : diff === 0 ? 'same time' : `${diff > 0 ? '+' : ''}${diff}h`}</div>
      </div>
    );
  };
  return (
    <div className="stack">
      <div className="panel row" style={{ flexWrap: 'wrap', gap: 12 }}>
        <form className="row" style={{ flex: 1, minWidth: 260 }} onSubmit={(e) => { e.preventDefault(); if (!add.trim()) return; const z = CITY[add.trim().toLowerCase()] ?? all.find((x) => x.toLowerCase() === add.toLowerCase()) ?? all.find((x) => zoneCity(x).toLowerCase() === add.trim().toLowerCase()) ?? all.find((x) => x.toLowerCase().includes(add.trim().toLowerCase().replace(/ /g, '_'))); if (z && !zones.includes(z)) setZones((zs) => [...zs, z]); else if (!z) toast('No matching time zone'); setAdd(''); }}>
          <input className="field" aria-label="City or time zone" list="tz-list" placeholder="Add a city or time zone (e.g. Paris, Asia/Dubai)" value={add} onChange={(e) => setAdd(e.target.value)} />
          <datalist id="tz-list">{all.map((z) => <option key={z} value={z}>{zoneCity(z)}</option>)}</datalist>
          <button className="btn btn-primary"><Plus size={14} />Add</button>
        </form>
        <label className="check"><input type="checkbox" checked={h24} onChange={(e) => setH24(e.target.checked)} />24-hour</label>
        <button className="btn btn-secondary" onClick={() => setZones(DEFAULT_ZONES)}>Reset list</button>
      </div>
      <div className="panel">
        <div className="row" style={{ justifyContent: 'space-between' }}><b>Meeting planner</b><span className="muted">{shift ? `${shift > 0 ? '+' : '−'}${Math.floor(Math.abs(shift) / 60)}h ${Math.abs(shift) % 60 ? (Math.abs(shift) % 60) + 'm' : ''} from now` : 'Now'} {shift !== 0 && <button className="btn btn-sm btn-secondary" onClick={() => setShift(0)}>Back to now</button>}</span></div>
        <input type="range" min={-720} max={1440} step={15} value={shift} onChange={(e) => setShift(+e.target.value)} style={{ width: '100%' }} aria-label="Shift time" />
        <div className="muted" style={{ fontSize: 12 }}>Drag to see what time it will be everywhere. Green = working hours (9–18), blue = night.</div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
        {card(local, true)}
        {zones.filter((z) => canon(z) !== canon(local)).map((z) => card(z))}
      </div>
    </div>
  );
}

/* ==================== Countdown to a date ==================== */
const nextNewYear = () => `${new Date().getFullYear() + 1}-01-01T00:00`;
export function CountdownTimer() {
  const [items, setItems] = useStored('countdowns', [{ id: 1, title: 'New Year', at: nextNewYear() }]);
  const [title, setTitle] = useState(''); const [at, setAt] = useState('');
  useTick(1000);
  const main = items[0];
  const parts = (target) => { const d = new Date(target) - Date.now(); const a = Math.abs(d); return { past: d < 0, d: Math.floor(a / 864e5), h: Math.floor(a / 36e5) % 24, m: Math.floor(a / 6e4) % 60, s: Math.floor(a / 1000) % 60 }; };
  const p = main && parts(main.at);
  useTitle(main && p ? `${p.past ? '+' : ''}${p.d}d ${pad2(p.h)}:${pad2(p.m)}:${pad2(p.s)} · ${main.title}` : null);
  return (
    <div className="stack">
      {main && (
        <div className="panel" style={{ textAlign: 'center', padding: '28px 12px' }}>
          <div className="muted">{p.past ? 'Time since' : 'Time until'} <b>{main.title}</b> · {new Date(main.at).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })}</div>
          <div className="row" style={{ justifyContent: 'center', gap: 'clamp(10px, 3vw, 32px)', marginTop: 14 }}>
            {[['days', p.d], ['hours', p.h], ['minutes', p.m], ['seconds', p.s]].map(([k, v]) => <div key={k}><div style={big}>{k === 'days' ? v : pad2(v)}</div><div className="muted">{k}</div></div>)}
          </div>
        </div>
      )}
      <form className="panel row" style={{ flexWrap: 'wrap' }} onSubmit={(e) => { e.preventDefault(); if (!at) return toast('Pick a date and time'); setItems((xs) => [{ id: Date.now(), title: title || 'My event', at }, ...xs]); setTitle(''); setAt(''); return undefined; }}>
        <input className="field" style={{ flex: 1, minWidth: 180 }} aria-label="Event name" placeholder="Event name" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className="field" type="datetime-local" style={{ width: 230 }} value={at} onChange={(e) => setAt(e.target.value)} aria-label="Date and time" />
        <button className="btn btn-primary"><Plus size={14} />Add countdown</button>
      </form>
      {items.length > 1 && <div className="panel"><b>Saved countdowns</b>
        {items.map((it, i) => { const q = parts(it.at); return (
          <div key={it.id} className="file-row">
            <span className="name">{it.title}</span><span className="muted">{q.past ? 'since ' : ''}{q.d}d {pad2(q.h)}h {pad2(q.m)}m</span>
            {i > 0 && <button className="btn btn-sm btn-secondary" onClick={() => setItems((xs) => [it, ...xs.filter((x) => x !== it)])}>Show</button>}
            <button className="icon-btn" aria-label="Delete" onClick={() => setItems((xs) => xs.filter((x) => x !== it))}><X size={14} /></button>
          </div>); })}
      </div>}
    </div>
  );
}

/* ==================== Stopwatch ==================== */
export function Stopwatch() {
  const [run, setRun] = useState(false); const [base, setBase] = useState(0); const [start, setStart] = useState(0); const [laps, setLaps] = useState([]);
  const [, tick] = useState(0);
  useEffect(() => { if (!run) return undefined; let raf; const f = () => { tick((x) => x + 1); raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf); }, [run]);
  const now = base + (run ? performance.now() - start : 0);
  const toggle = useCallback(() => { if (run) { setBase((b) => b + performance.now() - start); setRun(false); } else { setStart(performance.now()); setRun(true); } }, [run, start]);
  const lap = useCallback(() => { if (!run) return; setLaps((l) => [{ t: now, d: now - (l[0]?.t ?? 0) }, ...l]); }, [run, now]);
  const reset = () => { setRun(false); setBase(0); setLaps([]); };
  useEffect(() => { const h = (e) => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; if (e.code === 'Space') { e.preventDefault(); toggle(); } else if (e.key === 'l' || e.key === 'L') lap(); else if (e.key === 'r' || e.key === 'R') { if (!run) reset(); } }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [toggle, lap, run]);
  useTitle(run ? `⏱ ${fmtMs(now, false)}` : null);
  const ds = laps.map((l) => l.d); const best = Math.min(...ds), worst = Math.max(...ds);
  return (
    <div className="stack">
      <div className="panel" style={{ textAlign: 'center', padding: '30px 10px' }}>
        <div style={{ ...big, fontSize: 'clamp(48px, 12vw, 88px)' }}>{fmtMs(now)}</div>
        {laps.length > 0 && <div className="muted" style={{ marginTop: 6 }}>Lap {laps.length + 1}: {fmtMs(now - laps[0].t)}</div>}
        <div className="row" style={{ justifyContent: 'center', marginTop: 20 }}>
          <button className="btn btn-lg btn-primary" onClick={toggle} style={{ minWidth: 130 }}>{run ? <><Pause size={16} />Pause</> : <><Play size={16} />{now ? 'Resume' : 'Start'}</>}</button>
          <button className="btn btn-lg btn-secondary" onClick={lap} disabled={!run}><Flag size={16} />Lap</button>
          <button className="btn btn-lg btn-secondary" onClick={reset} disabled={run || !now}><RotateCcw size={16} />Reset</button>
        </div>
        <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>Space start/pause · L lap · R reset</div>
      </div>
      {laps.length > 0 && (
        <div className="panel">
          <div className="row" style={{ justifyContent: 'space-between' }}><b>{laps.length} laps</b>
            <button className="btn btn-sm btn-secondary" onClick={() => downloadBlob(new Blob(['lap,lap_time,total\n' + [...laps].reverse().map((l, i) => `${i + 1},${(l.d / 1000).toFixed(3)},${(l.t / 1000).toFixed(3)}`).join('\n')], { type: 'text/csv' }), 'laps.csv')}><Download size={13} />CSV</button></div>
          <table className="dtable" style={{ width: '100%', marginTop: 8 }}><thead><tr><th>Lap</th><th>Lap time</th><th>Total</th></tr></thead>
            <tbody>{laps.map((l, i) => <tr key={laps.length - i} style={{ color: laps.length > 1 && l.d === best ? '#2fbf71' : laps.length > 1 && l.d === worst ? '#e5484d' : undefined }}><td>{laps.length - i}</td><td style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtMs(l.d)}</td><td style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtMs(l.t)}</td></tr>)}</tbody></table>
        </div>
      )}
    </div>
  );
}

/* ==================== Countdown timer (minutes & seconds) ==================== */
function useCountdown(onDone) {
  const [total, setTotal] = useState(0); const [left, setLeft] = useState(0); const [run, setRun] = useState(false);
  const end = useRef(0); const done = useRef(onDone); done.current = onDone;
  useEffect(() => {
    if (!run) return undefined;
    const id = setInterval(() => { const l = end.current - Date.now(); if (l <= 0) { setLeft(0); setRun(false); done.current?.(); } else setLeft(l); }, 100);
    return () => clearInterval(id);
  }, [run]);
  return {
    total, left, run,
    set: (ms) => { setRun(false); setTotal(ms); setLeft(ms); },
    start: (ms) => { const l = ms ?? left; if (l <= 0) return; if (ms != null) setTotal(ms); end.current = Date.now() + l; setLeft(l); setRun(true); },
    pause: () => { setRun(false); setLeft(Math.max(0, end.current - Date.now())); },
    add: (ms) => { if (run) end.current += ms; setLeft((l) => l + ms); setTotal((t) => t + ms); },
  };
}
export function Timer() {
  const [mins, setMins] = useStored('timer-m', 5); const [secs, setSecs] = useStored('timer-s', 0); const [sound, setSound] = useStored('timer-sound', true);
  const [ring, setRing] = useState(false);
  const t = useCountdown(() => { setRing(true); if (sound) alarm(); try { navigator.vibrate?.([300, 150, 300]); } catch { /* unsupported */ } });
  const ms = (Math.max(0, +mins || 0) * 60 + Math.max(0, +secs || 0)) * 1000;
  const idle = !t.run && (t.left === 0 || t.left === t.total) && !ring;
  useTitle(t.run || (t.left > 0 && t.left < t.total) ? `⏲ ${fmtMs(t.left, false)}` : ring ? '⏰ Time’s up!' : null);
  return (
    <div className="stack">
      <div className="panel" style={{ textAlign: 'center' }}>
        <Ring frac={t.total ? t.left / t.total : 1} color={ring ? '#e5484d' : undefined}>
          <div style={big}>{ring ? '00:00' : fmtMs(idle ? ms : t.left, false)}</div>
          {ring && <div style={{ color: '#e5484d', fontWeight: 700, marginTop: 6 }}>Time’s up!</div>}
        </Ring>
        {idle && (
          <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
            <label className="row" style={{ gap: 6 }}><input className="field" type="number" min={0} max={999} value={mins} onChange={(e) => setMins(e.target.value)} style={{ width: 90, textAlign: 'center', fontSize: 20 }} aria-label="Minutes" />min</label>
            <label className="row" style={{ gap: 6 }}><input className="field" type="number" min={0} max={59} value={secs} onChange={(e) => setSecs(e.target.value)} style={{ width: 90, textAlign: 'center', fontSize: 20 }} aria-label="Seconds" />sec</label>
          </div>
        )}
        {idle && <div className="row" style={{ justifyContent: 'center', marginTop: 10 }}>{[1, 3, 5, 10, 15, 25, 30, 60].map((m) => <button key={m} className="btn btn-sm btn-secondary" onClick={() => { setMins(m); setSecs(0); }}>{m}m</button>)}</div>}
        <div className="row" style={{ justifyContent: 'center', marginTop: 18 }}>
          {ring ? <button className="btn btn-lg btn-primary" onClick={() => { setRing(false); t.set(0); }}>Dismiss</button>
            : t.run ? <button className="btn btn-lg btn-primary" onClick={t.pause}><Pause size={16} />Pause</button>
              : <button className="btn btn-lg btn-primary" disabled={idle && !ms} onClick={() => { audio(); if (idle) t.start(ms); else t.start(); }}><Play size={16} />{idle ? 'Start' : 'Resume'}</button>}
          {!idle && !ring && <button className="btn btn-lg btn-secondary" onClick={() => t.add(60000)}>+1 min</button>}
          {!idle && !ring && <button className="btn btn-lg btn-secondary" onClick={() => t.set(0)}><RotateCcw size={16} />Reset</button>}
          <button className="btn btn-lg btn-secondary" onClick={() => { setSound((s) => !s); if (!sound) beep(); }} aria-label="Toggle sound">{sound ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>
        </div>
        <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>Keep this tab open: browsers may delay timers in background tabs, but the remaining time is always computed from the clock, so it stays accurate.</p>
      </div>
    </div>
  );
}

/* ==================== Pomodoro ==================== */
const PHASE = { focus: ['Focus', '#e5484d'], short: ['Short break', '#2fbf71'], long: ['Long break', '#3e8ef7'] };
export function Pomodoro() {
  const [cfg, setCfg] = useStored('pomo-cfg', { focus: 25, short: 5, long: 15, every: 4, auto: true, sound: true });
  const [phase, setPhase] = useState('focus'); const [done, setDone] = useStored('pomo-done', { day: new Date().toDateString(), n: 0 });
  const [count, setCount] = useState(0);
  const today = done.day === new Date().toDateString() ? done.n : 0;
  const next = useRef(null);
  const t = useCountdown(() => next.current?.());
  const len = (p) => cfg[p] * 60000;
  next.current = () => {
    if (cfg.sound) { beep({ freq: 660, dur: 0.25 }); beep({ freq: 880, dur: 0.25, when: 0.3 }); beep({ freq: 1100, dur: 0.4, when: 0.6 }); }
    let np;
    if (phase === 'focus') { const c = count + 1; setCount(c); setDone({ day: new Date().toDateString(), n: today + 1 }); np = c % cfg.every === 0 ? 'long' : 'short'; } else np = 'focus';
    setPhase(np); toast(`${PHASE[np][0]} time`);
    if (cfg.auto) setTimeout(() => t.start(len(np)), 300); else t.set(len(np));
  };
  const idle = !t.run && t.left === 0;
  const showLeft = idle ? len(phase) : t.left;
  useTitle(!idle ? `${fmtMs(t.left, false)} · ${PHASE[phase][0]}` : null);
  const go = (p) => { setPhase(p); t.set(0); };
  return (
    <div className="stack">
      <div className="panel" style={{ textAlign: 'center' }}>
        <div className="tabs" style={{ maxWidth: 420, margin: '0 auto 16px' }}>{Object.entries(PHASE).map(([k, [n]]) => <button key={k} className={phase === k ? 'on' : ''} onClick={() => go(k)}>{n}</button>)}</div>
        <Ring frac={idle ? 1 : t.left / len(phase)} color={PHASE[phase][1]}>
          <div style={big}>{fmtMs(showLeft, false)}</div>
          <div className="muted" style={{ marginTop: 8 }}>{PHASE[phase][0]} · round {(count % cfg.every) + 1} of {cfg.every}</div>
        </Ring>
        <div className="row" style={{ justifyContent: 'center', marginTop: 18 }}>
          {t.run ? <button className="btn btn-lg btn-primary" onClick={t.pause}><Pause size={16} />Pause</button>
            : <button className="btn btn-lg btn-primary" onClick={() => { audio(); if (idle) t.start(len(phase)); else t.start(); }}><Play size={16} />{idle ? 'Start' : 'Resume'}</button>}
          <button className="btn btn-lg btn-secondary" onClick={() => next.current()} disabled={idle}>Skip</button>
          <button className="btn btn-lg btn-secondary" onClick={() => { t.set(0); setCount(0); setPhase('focus'); }}><RotateCcw size={16} />Reset</button>
        </div>
        <div className="muted" style={{ marginTop: 14 }}>🍅 {today} focus session{today === 1 ? '' : 's'} completed today</div>
      </div>
      <div className="panel row" style={{ flexWrap: 'wrap', gap: 14 }}>
        {[['focus', 'Focus (min)'], ['short', 'Short break'], ['long', 'Long break'], ['every', 'Long break every']].map(([k, l]) => (
          <label key={k} style={{ display: 'grid', gap: 4 }}><span className="label" style={{ margin: 0 }}>{l}</span><input className="field" type="number" min={1} max={180} value={cfg[k]} style={{ width: 110 }} onChange={(e) => setCfg((c) => ({ ...c, [k]: Math.max(1, +e.target.value || 1) }))} /></label>))}
        <label className="check"><input type="checkbox" checked={cfg.auto} onChange={(e) => setCfg((c) => ({ ...c, auto: e.target.checked }))} />Auto-start next</label>
        <label className="check"><input type="checkbox" checked={cfg.sound} onChange={(e) => setCfg((c) => ({ ...c, sound: e.target.checked }))} />Sound</label>
      </div>
    </div>
  );
}

/* ==================== QR scanner ==================== */
function describeQr(t) {
  if (/^https?:\/\//i.test(t)) return ['Link', t];
  if (/^WIFI:/i.test(t)) { const g = (k) => t.match(new RegExp(`[;:]${k}:((?:\\\\.|[^;])*)`, 'i'))?.[1]?.replace(/\\(.)/g, '$1') ?? ''; return ['Wi-Fi network', `Network: ${g('S')}\nSecurity: ${g('T') || 'none'}\nPassword: ${g('P') || '(none)'}${/H:true/i.test(t) ? '\nHidden network' : ''}`]; }
  if (/^BEGIN:VCARD/i.test(t)) return ['Contact card (vCard)', t];
  if (/^MECARD:/i.test(t)) return ['Contact card (MeCard)', t];
  if (/^mailto:/i.test(t)) return ['Email address', t.slice(7)];
  if (/^tel:/i.test(t)) return ['Phone number', t.slice(4)];
  if (/^(sms|smsto):/i.test(t)) return ['Text message', t];
  if (/^geo:/i.test(t)) return ['Location', t.slice(4)];
  if (/^otpauth:\/\//i.test(t)) return ['2FA setup (otpauth)', t];
  if (/^BEGIN:VEVENT|^BEGIN:VCALENDAR/i.test(t)) return ['Calendar event', t];
  return ['Text', t];
}
async function decodeImageData(id) { const jsQR = (await import('jsqr')).default; return jsQR(id.data, id.width, id.height, { inversionAttempts: 'attemptBoth' }); }
async function scanImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error('Could not read that image.')); img.src = url; });
    for (const max of [1600, 800, 2800]) {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)); const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      const r = await decodeImageData(g.getImageData(0, 0, c.width, c.height)); if (r) return r.data;
    }
    return null;
  } finally { URL.revokeObjectURL(url); }
}
export function QrScanner() {
  const [results, setResults] = useState([]); const [err, setErr] = useState(''); const [cam, setCam] = useState(false); const [busy, setBusy] = useState(false);
  const video = useRef(null); const stream = useRef(null);
  const addResult = useCallback((text, source) => setResults((r) => (r[0]?.text === text ? r : [{ text, source, at: new Date() }, ...r].slice(0, 20))), []);
  const files = async (fs) => {
    setErr(''); setBusy(true);
    for (const f of fs) { try { const t = await scanImage(f); if (t != null) addResult(t, f.name); else setErr(`No QR code found in ${f.name}. Try a sharper or tighter crop.`); } catch (e) { setErr(e.message); } }
    setBusy(false);
  };
  useEffect(() => { const h = (e) => { const fs = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/')); if (fs.length) files(fs); }; window.addEventListener('paste', h); return () => window.removeEventListener('paste', h); }); // eslint-disable-line react-hooks/exhaustive-deps
  const stop = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setCam(false); };
  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), []);
  useEffect(() => {
    if (!cam) return undefined; let alive = true; const c = document.createElement('canvas'); const g = c.getContext('2d', { willReadFrequently: true });
    const loop = async () => {
      if (!alive) return; const v = video.current;
      if (v && v.readyState >= 2 && v.videoWidth) { const k = Math.min(1, 720 / v.videoWidth); c.width = v.videoWidth * k; c.height = v.videoHeight * k; g.drawImage(v, 0, 0, c.width, c.height); const r = await decodeImageData(g.getImageData(0, 0, c.width, c.height)); if (r && alive) { addResult(r.data, 'Camera'); beep({ freq: 1200, dur: 0.08 }); navigator.vibrate?.(60); stop(); return; } }
      setTimeout(loop, 150);
    };
    loop(); return () => { alive = false; };
  }, [cam, addResult]);
  const startCam = async () => {
    setErr('');
    if (!navigator.mediaDevices?.getUserMedia) return setErr('Camera access is not available in this browser.');
    try { stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); setCam(true); setTimeout(() => { if (video.current) { video.current.srcObject = stream.current; video.current.play().catch(() => {}); } }, 0); }
    catch (e) { setErr(e.name === 'NotAllowedError' ? 'Camera permission was denied. Allow it in your browser’s site settings, or scan an image instead.' : `Could not start the camera: ${e.message}`); }
    return undefined;
  };
  return (
    <div className="stack">
      <DropZone accept="image/*" multiple onFiles={files} hint="Drop, choose or paste (Ctrl/⌘+V) a screenshot or photo with a QR code" />
      <div className="row" style={{ justifyContent: 'center' }}>
        {cam ? <button className="btn btn-lg btn-secondary" onClick={stop}><X size={16} />Stop camera</button> : <button className="btn btn-lg btn-primary" onClick={startCam}><Camera size={16} />Scan with camera</button>}
        {busy && <span className="muted">Scanning…</span>}
      </div>
      {cam && <div className="panel" style={{ textAlign: 'center' }}><video ref={video} playsInline muted style={{ width: '100%', maxWidth: 520, borderRadius: 12, background: '#000' }} /><div className="muted">Point the camera at a QR code. Video stays on this device.</div></div>}
      {err && <div className="err">{err}</div>}
      {results.map((r, i) => { const [kind, shown] = describeQr(r.text); return (
        <div key={i} className="panel stack">
          <div className="row" style={{ justifyContent: 'space-between' }}><b>{kind}</b><span className="muted" style={{ fontSize: 12 }}>{r.source} · {r.at.toLocaleTimeString()}</span></div>
          <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all', margin: 0 }}>{shown}</pre>
          <div className="row"><CopyBtn text={r.text} />{kind === 'Link' && <a className="btn btn-secondary" href={r.text} target="_blank" rel="noopener noreferrer nofollow">Open link</a>}</div>
          {kind === 'Link' && <div className="muted" style={{ fontSize: 12 }}>Check the address before opening: QR codes can point anywhere.</div>}
        </div>); })}
    </div>
  );
}

/* ==================== TOTP ==================== */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32decode(s) { const c = s.toUpperCase().replace(/[\s=-]/g, ''); let bits = 0, val = 0; const out = []; for (const ch of c) { const i = B32.indexOf(ch); if (i < 0) throw new Error(`“${ch}” is not a valid Base32 character.`); val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } } return new Uint8Array(out); }
function b32encode(b) { let bits = 0, val = 0, s = ''; for (const x of b) { val = (val << 8) | x; bits += 8; while (bits >= 5) { s += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) s += B32[(val << (5 - bits)) & 31]; return s; }
async function hotp(key, counter, algo = 'SHA-1', digits = 6) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: algo }, false, ['sign']);
  const msg = new ArrayBuffer(8); const dv = new DataView(msg); dv.setUint32(0, Math.floor(counter / 2 ** 32)); dv.setUint32(4, counter >>> 0);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, msg)); const o = mac[mac.length - 1] & 15;
  const bin = ((mac[o] & 0x7f) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}
function parseOtpAuth(s) {
  const u = new URL(s.trim()); if (u.protocol !== 'otpauth:') throw new Error('Not an otpauth:// link.');
  const p = u.searchParams; const label = decodeURIComponent(u.pathname.replace(/^\/+/, ''));
  return { secret: p.get('secret') ?? '', algo: ({ SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' })[(p.get('algorithm') ?? 'SHA1').toUpperCase()] ?? 'SHA-1', digits: +(p.get('digits') ?? 6), period: +(p.get('period') ?? 30), issuer: p.get('issuer') ?? label.split(':')[0] ?? '', account: label.includes(':') ? label.split(':').slice(1).join(':').trim() : label, type: u.host };
}
export function TotpGenerator() {
  const [input, setInput] = useState(''); const [algo, setAlgo] = useState('SHA-1'); const [digits, setDigits] = useState(6); const [period, setPeriod] = useState(30);
  const [issuer, setIssuer] = useState('Krudex'); const [account, setAccount] = useState('me'); const [codes, setCodes] = useState(null); const [err, setErr] = useState(''); const [qr, setQr] = useState('');
  useTick(250);
  const secret = useMemo(() => { if (/^otpauth:/i.test(input.trim())) { try { return parseOtpAuth(input).secret; } catch { return ''; } } return input.replace(/\s/g, ''); }, [input]);
  useEffect(() => { if (!/^otpauth:/i.test(input.trim())) return; try { const p = parseOtpAuth(input); setAlgo(p.algo); setDigits(p.digits); setPeriod(p.period); setIssuer(p.issuer); setAccount(p.account); setErr(p.type === 'hotp' ? 'This is an HOTP (counter-based) link; codes below assume time-based TOTP.' : ''); } catch (e) { setErr(e.message); } }, [input]);
  const step = Math.floor(Date.now() / 1000 / period); const left = period - (Math.floor(Date.now() / 1000) % period);
  useEffect(() => {
    let alive = true; if (!secret) { setCodes(null); return undefined; }
    (async () => { try { const k = b32decode(secret); if (k.length < 10) throw new Error('Secret is too short (needs at least 16 Base32 characters).'); const [p, c, n] = await Promise.all([hotp(k, step - 1, algo, digits), hotp(k, step, algo, digits), hotp(k, step + 1, algo, digits)]); if (alive) { setCodes({ p, c, n }); if (!/^otpauth/i.test(input.trim())) setErr(''); } } catch (e) { if (alive) { setCodes(null); setErr(e.message); } } })();
    return () => { alive = false; };
  }, [secret, step, algo, digits, input]);
  const uri = secret ? `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret.toUpperCase()}&issuer=${encodeURIComponent(issuer)}${algo !== 'SHA-1' ? `&algorithm=${algo.replace('-', '')}` : ''}${+digits !== 6 ? `&digits=${digits}` : ''}${+period !== 30 ? `&period=${period}` : ''}` : '';
  useEffect(() => { let alive = true; if (!uri || !codes) { setQr(''); return undefined; } import('qrcode').then(({ default: Q }) => Q.toString(uri, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' })).then((s) => alive && setQr(s)); return () => { alive = false; }; }, [uri, codes]);
  const fmt = (c) => (c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c.length === 8 ? `${c.slice(0, 4)} ${c.slice(4)}` : c);
  return (
    <div className="stack">
      <div className="panel stack">
        <label className="label" htmlFor="totp-in" style={{ margin: 0 }}>Secret key (Base32) or otpauth:// link</label>
        <div className="row"><input id="totp-in" className="field" style={{ flex: 1, fontFamily: 'monospace' }} value={input} onChange={(e) => setInput(e.target.value)} placeholder="JBSW Y3DP EHPK 3PXP or otpauth://totp/…" autoComplete="off" spellCheck={false} />
          <button className="btn btn-secondary" onClick={() => { const b = crypto.getRandomValues(new Uint8Array(20)); setInput(b32encode(b)); }}><RefreshCw size={14} />New secret</button></div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <label className="row" style={{ gap: 6 }}>Algorithm <select className="field" value={algo} onChange={(e) => setAlgo(e.target.value)}>{['SHA-1', 'SHA-256', 'SHA-512'].map((a) => <option key={a}>{a}</option>)}</select></label>
          <label className="row" style={{ gap: 6 }}>Digits <select className="field" value={digits} onChange={(e) => setDigits(+e.target.value)}>{[6, 7, 8].map((a) => <option key={a}>{a}</option>)}</select></label>
          <label className="row" style={{ gap: 6 }}>Period <select className="field" value={period} onChange={(e) => setPeriod(+e.target.value)}>{[15, 30, 60, 90].map((a) => <option key={a} value={a}>{a}s</option>)}</select></label>
        </div>
        <div className="muted" style={{ fontSize: 12 }}>The secret never leaves this page and is not saved. Codes are computed with the Web Crypto API (RFC 6238).</div>
      </div>
      {err && <div className="err">{err}</div>}
      {codes && (
        <div className="grid2" style={{ alignItems: 'start' }}>
          <div className="panel" style={{ textAlign: 'center' }}>
            <Ring frac={left / period} size={220} color={left <= 5 ? '#e5484d' : undefined}>
              <div style={{ ...big, fontSize: 44, fontFamily: 'ui-monospace, Menlo, monospace' }}>{fmt(codes.c)}</div>
              <div className="muted" style={{ marginTop: 6 }}>{left}s left</div>
            </Ring>
            <div className="row" style={{ justifyContent: 'center', marginTop: 10 }}><CopyBtn text={codes.c} label="Copy code" /></div>
            <div className="muted" style={{ marginTop: 10, fontFamily: 'monospace' }}>previous {fmt(codes.p)} · next {fmt(codes.n)}</div>
          </div>
          <div className="panel stack">
            <b>Setup QR code</b>
            <div className="row"><input className="field" value={issuer} onChange={(e) => setIssuer(e.target.value)} placeholder="Issuer" aria-label="Issuer" /><input className="field" value={account} onChange={(e) => setAccount(e.target.value)} placeholder="Account" aria-label="Account" /></div>
            {qr && <div style={{ background: '#fff', borderRadius: 10, maxWidth: 220, margin: '0 auto' }} dangerouslySetInnerHTML={{ __html: qr }} />}
            <div className="muted" style={{ fontSize: 12 }}>Scan with Google Authenticator, Authy, 1Password and similar apps.</div>
            <div className="row"><CopyBtn text={uri} label="Copy otpauth link" /></div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ==================== Keyboard inspector ==================== */
const KB = [
  [['Escape', 'Esc', 1.2], ['F1'], ['F2'], ['F3'], ['F4'], ['F5'], ['F6'], ['F7'], ['F8'], ['F9'], ['F10'], ['F11'], ['F12']],
  [['Backquote', '`'], ['Digit1', '1'], ['Digit2', '2'], ['Digit3', '3'], ['Digit4', '4'], ['Digit5', '5'], ['Digit6', '6'], ['Digit7', '7'], ['Digit8', '8'], ['Digit9', '9'], ['Digit0', '0'], ['Minus', '-'], ['Equal', '='], ['Backspace', '⌫', 2]],
  [['Tab', 'Tab', 1.5], ...'QWERTYUIOP'.split('').map((c) => [`Key${c}`, c]), ['BracketLeft', '['], ['BracketRight', ']'], ['Backslash', '\\', 1.5]],
  [['CapsLock', 'Caps', 1.8], ...'ASDFGHJKL'.split('').map((c) => [`Key${c}`, c]), ['Semicolon', ';'], ['Quote', "'"], ['Enter', 'Enter', 2.2]],
  [['ShiftLeft', 'Shift', 2.3], ...'ZXCVBNM'.split('').map((c) => [`Key${c}`, c]), ['Comma', ','], ['Period', '.'], ['Slash', '/'], ['ShiftRight', 'Shift', 2.7]],
  [['ControlLeft', 'Ctrl', 1.4], ['MetaLeft', 'Meta', 1.3], ['AltLeft', 'Alt', 1.3], ['Space', '', 6.2], ['AltRight', 'Alt', 1.3], ['MetaRight', 'Meta', 1.3], ['ArrowLeft', '←'], ['ArrowUp', '↑'], ['ArrowDown', '↓'], ['ArrowRight', '→']],
];
const SHORTCUTS = [['Ctrl/⌘ + K', 'Open search on this site'], ['Ctrl/⌘ + C / V / X', 'Copy / paste / cut'], ['Ctrl/⌘ + Z', 'Undo (Shift for redo)'], ['Ctrl/⌘ + F', 'Find on page'], ['Ctrl/⌘ + L', 'Focus the address bar'], ['Ctrl/⌘ + T / W', 'New tab / close tab'], ['Ctrl/⌘ + Shift + T', 'Reopen closed tab'], ['Ctrl/⌘ + Shift + N', 'Private window (Chrome)'], ['Ctrl/⌘ + + / − / 0', 'Zoom in / out / reset'], ['Alt + ← / →', 'Back / forward (⌘ [ ] on Mac)'], ['F5 / Ctrl/⌘ + R', 'Reload'], ['F11', 'Full screen (Windows/Linux)'], ['F12 / Ctrl+Shift+I', 'Developer tools']];
export function KeyboardTester() {
  const [last, setLast] = useState(null); const [down, setDown] = useState(new Set()); const [seen, setSeen] = useState(new Set()); const [log, setLog] = useState([]); const [capture, setCapture] = useState(true);
  useEffect(() => {
    const kd = (e) => {
      if (capture && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !(e.metaKey && /^[rwtqln]$/i.test(e.key))) e.preventDefault();
      setLast({ key: e.key, code: e.code, keyCode: e.keyCode, which: e.which, location: ['Standard', 'Left', 'Right', 'Numpad'][e.location] ?? e.location, repeat: e.repeat, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, meta: e.metaKey, caps: e.getModifierState?.('CapsLock'), num: e.getModifierState?.('NumLock') });
      setDown((d) => new Set(d).add(e.code)); setSeen((s) => (s.has(e.code) ? s : new Set(s).add(e.code)));
      if (!e.repeat) setLog((l) => [`${[e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Meta'].filter(Boolean).concat(/^(Control|Alt|Shift|Meta)$/.test(e.key) ? [] : [e.key === ' ' ? 'Space' : e.key]).join(' + ')}  (${e.code})`, ...l].slice(0, 40));
    };
    const ku = (e) => setDown((d) => { const n = new Set(d); n.delete(e.code); return n; });
    const blur = () => setDown(new Set());
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', blur); };
  }, [capture]);
  const row = (k, v) => <tr key={k}><td className="muted">{k}</td><td style={{ fontFamily: 'monospace' }}>{String(v)}</td></tr>;
  return (
    <div className="stack">
      <div className="panel" style={{ textAlign: 'center', padding: '26px 10px' }}>
        {last ? <><div style={{ ...big, fontSize: 56 }}>{last.key === ' ' ? 'Space' : last.key}</div><div className="muted" style={{ marginTop: 8 }}>code <b>{last.code}</b> · keyCode <b>{last.keyCode}</b></div></>
          : <div className="muted" style={{ fontSize: 20 }}>Press any key…</div>}
      </div>
      <div className="panel" style={{ overflowX: 'auto' }}>
        <div style={{ minWidth: 640 }}>
          {KB.map((r, i) => <div key={i} style={{ display: 'flex', gap: 4, marginBottom: 4 }}>{r.map(([code, lab = code, w = 1]) => (
            <div key={code} style={{ flex: `${w} 1 0`, height: 38, borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 600, border: '1px solid rgba(127,127,127,.3)', transition: 'background .08s',
              background: down.has(code) ? 'var(--accent, #ffd400)' : seen.has(code) ? 'rgba(47,191,113,.25)' : 'transparent', color: down.has(code) ? '#000' : undefined }}>{lab}</div>))}</div>)}
        </div>
        <div className="row" style={{ justifyContent: 'space-between', marginTop: 6 }}>
          <span className="muted" style={{ fontSize: 12 }}>Green = keys that worked at least once ({seen.size} tested). Yellow = held now{down.size > 1 ? ` (${down.size} at once)` : ''}.</span>
          <span className="row"><label className="check"><input type="checkbox" checked={capture} onChange={(e) => setCapture(e.target.checked)} />Block browser shortcuts while testing</label><button className="btn btn-sm btn-secondary" onClick={() => { setSeen(new Set()); setLog([]); setLast(null); }}>Reset</button></span>
        </div>
      </div>
      <div className="grid2" style={{ alignItems: 'start' }}>
        <div className="panel"><b>Event details</b>{last ? <table className="dtable" style={{ width: '100%', marginTop: 8 }}><tbody>
          {row('event.key', JSON.stringify(last.key))}{row('event.code', last.code)}{row('keyCode / which', `${last.keyCode} / ${last.which}`)}{row('location', last.location)}{row('repeat', last.repeat)}
          {row('Modifiers', ['ctrl', 'shift', 'alt', 'meta'].filter((m) => last[m]).join(' + ') || 'none')}{row('Caps Lock', last.caps ? 'on' : 'off')}{row('Num Lock', last.num ? 'on' : 'off')}
        </tbody></table> : <p className="muted">Waiting for a key press.</p>}</div>
        <div className="panel"><b>History</b><div style={{ maxHeight: 260, overflow: 'auto', fontFamily: 'monospace', fontSize: 13, marginTop: 8 }}>{log.map((l, i) => <div key={i}>{l}</div>)}</div></div>
      </div>
      <div className="panel"><b>Handy shortcuts</b><table className="dtable" style={{ width: '100%', marginTop: 8 }}><tbody>{SHORTCUTS.map(([k, v]) => <tr key={k}><td style={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{k}</td><td>{v}</td></tr>)}</tbody></table></div>
    </div>
  );
}

/* ==================== Metronome ==================== */
export function Metronome() {
  const [bpm, setBpm] = useStored('metro-bpm', 100); const [beats, setBeats] = useStored('metro-beats', 4); const [sub, setSub] = useStored('metro-sub', 1);
  const [accent, setAccent] = useStored('metro-accent', true); const [sound, setSound] = useStored('metro-sound', 'click'); const [vol, setVol] = useStored('metro-vol', 0.7);
  const [on, setOn] = useState(false); const [beat, setBeat] = useState(-1);
  const st = useRef({}); const taps = useRef([]);
  st.current.cfg = { bpm, beats, sub, accent, sound, vol };
  useEffect(() => {
    if (!on) { setBeat(-1); return undefined; }
    const a = audio(); if (a.state === 'suspended') a.resume();
    let next = a.currentTime + 0.06, n = 0; const timers = [];
    const tick = () => {
      const { bpm: B, beats: N, sub: S, accent: A, sound: snd, vol: V } = st.current.cfg;
      while (next < a.currentTime + 0.12) {
        const pos = n % (N * S), isBeat = pos % S === 0, first = pos === 0;
        const f = snd === 'beep' ? (first && A ? 1320 : isBeat ? 880 : 660) : snd === 'wood' ? (first && A ? 1800 : isBeat ? 1200 : 900) : (first && A ? 2000 : isBeat ? 1500 : 1000);
        beep({ freq: f, dur: snd === 'beep' ? 0.08 : 0.03, vol: V * (isBeat ? (first && A ? 1 : 0.7) : 0.4), type: snd === 'wood' ? 'triangle' : snd === 'beep' ? 'sine' : 'square', when: next - a.currentTime });
        if (isBeat) { const b = pos / S; timers.push(setTimeout(() => setBeat(b), Math.max(0, (next - a.currentTime) * 1000))); }
        next += 60 / B / S; n++;
      }
    };
    const id = setInterval(tick, 25); tick();
    return () => { clearInterval(id); timers.forEach(clearTimeout); };
  }, [on]);
  useEffect(() => { const h = (e) => { if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; if (e.code === 'Space') { e.preventDefault(); setOn((o) => !o); } else if (e.key === 'ArrowUp') setBpm((b) => Math.min(260, b + 1)); else if (e.key === 'ArrowDown') setBpm((b) => Math.max(30, b - 1)); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [setBpm]);
  const tap = () => { const t = performance.now(); taps.current = [...taps.current.filter((x) => t - x < 2500), t].slice(-6); if (taps.current.length >= 2) { const d = taps.current.slice(1).map((x, i) => x - taps.current[i]); setBpm(Math.max(30, Math.min(260, Math.round(60000 / (d.reduce((s, x) => s + x, 0) / d.length))))); } };
  const tempo = bpm < 60 ? 'Largo' : bpm < 76 ? 'Adagio' : bpm < 108 ? 'Andante' : bpm < 120 ? 'Moderato' : bpm < 156 ? 'Allegro' : bpm < 176 ? 'Vivace' : 'Presto';
  return (
    <div className="stack">
      <div className="panel" style={{ textAlign: 'center', padding: '26px 10px' }}>
        <div style={{ ...big, fontSize: 80 }}>{bpm}</div><div className="muted">BPM · {tempo}</div>
        <div className="row" style={{ justifyContent: 'center', gap: 10, margin: '18px 0' }}>{Array.from({ length: beats }, (_, i) => <div key={i} style={{ width: 22, height: 22, borderRadius: '50%', border: '2px solid rgba(127,127,127,.5)', background: beat === i ? (i === 0 && accent ? '#e5484d' : 'var(--accent, #ffd400)') : 'transparent', transform: beat === i ? 'scale(1.25)' : 'none', transition: 'transform .06s' }} />)}</div>
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn btn-lg btn-secondary" onClick={() => setBpm((b) => Math.max(30, b - 5))}>−5</button>
          <button className="btn btn-lg btn-primary" style={{ minWidth: 130 }} onClick={() => setOn((o) => !o)}>{on ? <><Pause size={16} />Stop</> : <><Play size={16} />Start</>}</button>
          <button className="btn btn-lg btn-secondary" onClick={() => setBpm((b) => Math.min(260, b + 5))}>+5</button>
          <button className="btn btn-lg btn-secondary" onClick={tap}>Tap tempo</button>
        </div>
        <input type="range" min={30} max={260} value={bpm} onChange={(e) => setBpm(+e.target.value)} style={{ width: '100%', maxWidth: 520, marginTop: 16 }} aria-label="Tempo" />
        <div className="muted" style={{ fontSize: 12 }}>Space start/stop · ↑ ↓ adjust · sample-accurate Web Audio scheduling</div>
      </div>
      <div className="panel row" style={{ flexWrap: 'wrap', gap: 16 }}>
        <label className="row" style={{ gap: 6 }}>Beats per bar <select className="field" value={beats} onChange={(e) => setBeats(+e.target.value)}>{[1, 2, 3, 4, 5, 6, 7, 8, 9, 12].map((n) => <option key={n}>{n}</option>)}</select></label>
        <label className="row" style={{ gap: 6 }}>Subdivision <select className="field" value={sub} onChange={(e) => setSub(+e.target.value)}>{[[1, 'Quarter'], [2, 'Eighths'], [3, 'Triplets'], [4, 'Sixteenths']].map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select></label>
        <label className="row" style={{ gap: 6 }}>Sound <select className="field" value={sound} onChange={(e) => setSound(e.target.value)}><option value="click">Click</option><option value="wood">Woodblock</option><option value="beep">Beep</option></select></label>
        <label className="check"><input type="checkbox" checked={accent} onChange={(e) => setAccent(e.target.checked)} />Accent first beat</label>
        <label className="row" style={{ gap: 6 }}>Volume <input type="range" min={0} max={1} step={0.05} value={vol} onChange={(e) => setVol(+e.target.value)} /></label>
      </div>
    </div>
  );
}

