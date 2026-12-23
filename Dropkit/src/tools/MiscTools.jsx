import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import JSZip from 'jszip';
import { RefreshCw, Download, X, ArrowLeftRight } from 'lucide-react';
import { CopyBtn, DropZone, download, fmtBytes, toast } from '../components/ui.jsx';
import { takePending } from '../lib/handoff.js';

// Uniform random integer in [0, n) via rejection sampling.
function randInt(n) {
  const lim = Math.floor(0x100000000 / n) * n;
  const a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= lim);
  return a[0] % n;
}

const SETS = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', symbols: '!@#$%^&*()-_=+[]{};:,.<>/?~' };
const WORDS = 'able acid aged also area army away baby back ball band bank base bath bear beat bell belt best bird blow blue boat body bone book born boss both bowl burn bush busy cake call calm camp card care cart case cash cast cell chat chip city clay club coal coat code cold cook cool copy corn cost crew crop dark data date dawn deal deep deer desk dial diet dirt dish dock door dose down draw drop drum duck dust duty earn east easy edge else even ever exit face fact fair fall farm fast fear feel file film find fine fire firm fish flag flat flow folk food foot form fort four free frog fuel full fund gain game gate gear gift girl glad goal gold golf good gray grid grow hair half hall hand hard harm hawk head heat help hero high hill hint hold hole home hope horn host hour huge idea inch iron item jazz join joke jump jury keen keep kick kind king kite knee knot lake lamp land lane last lawn lead leaf lens life lift lime line lion list load loan lock long loop lord loud love luck lung mail main make many mark mask meal meat mild milk mind mine mint mist mode moon more moss most move much nail name navy near neck nest news next nice node noon nose note oven pace pack page pair palm park part path peak pear pine pink pipe plan play plot plug poem pole pond pool port post pull pump pure quiz race rail rain ramp rank rare rate read real reef rest rice rich ride ring rise road rock roof room root rope rose ruby rule safe sail salt sand seal seat seed ship shoe shop show sign silk sing site size skin slow snow soap sock soft soil song soup spot star stem step stop suit swan tail tank tape task team tent test text tide tile time tiny tone tool tour town tree trip tube tune twin unit vast vine vote wage wake walk wall warm wave weak wear west whip wide wild wind wine wing wire wise wolf wood wool word work yard year zero zone'.split(' ');

export function PasswordGenerator() {
  const [tab, setTab] = useState('password');
  const [len, setLen] = useState(20);
  const [opt, setOpt] = useState({ lower: true, upper: true, digits: true, symbols: true, noSimilar: false });
  const [words, setWords] = useState(5);
  const [sep, setSep] = useState('-');
  const [count, setCount] = useState(5);
  const [seed, setSeed] = useState(0);

  const gen = useMemo(() => {
    const one = () => {
      if (tab === 'passphrase') return Array.from({ length: words }, () => WORDS[randInt(WORDS.length)]).join(sep);
      if (tab === 'hex') return [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
      let pool = Object.keys(SETS).filter((k) => opt[k]).map((k) => SETS[k]).join('');
      if (opt.noSimilar) pool = pool.replace(/[Il1O0o]/g, '');
      if (!pool) return '';
      const sets = Object.keys(SETS).filter((k) => opt[k]).map((k) => [...SETS[k]].filter((c) => pool.includes(c)));
      let p; do p = Array.from({ length: len }, () => pool[randInt(pool.length)]).join(''); while (!sets.every((s) => s.some((c) => p.includes(c)))); // many sites insist on one of each kind
      return p;
    };
    const list = Array.from({ length: Math.max(1, Math.min(50, count)) }, one);
    let bits;
    if (tab === 'passphrase') bits = words * Math.log2(WORDS.length);
    else if (tab === 'hex') bits = 256;
    else {
      let pool = Object.keys(SETS).filter((k) => opt[k]).map((k) => SETS[k]).join('');
      if (opt.noSimilar) pool = pool.replace(/[Il1O0o]/g, ''); // count only characters that can actually appear
      bits = len * Math.log2(Math.max(1, pool.length));
    }
    return { list, bits: Math.round(bits) };
  }, [tab, len, opt, words, sep, count, seed]); // eslint-disable-line react-hooks/exhaustive-deps

  const level = gen.bits < 40 ? 1 : gen.bits < 60 ? 2 : gen.bits < 80 ? 3 : gen.bits < 100 ? 4 : 5;
  const labels = ['', 'Very weak', 'Weak', 'Fair', 'Strong', 'Excellent'];
  return (
    <div className="stack">
      <div className="tabs">{[['password', 'Password'], ['passphrase', 'Passphrase'], ['hex', 'Secret key']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      <div className="hero-out">
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <span className="val">{gen.list[0] || '—'}</span>
          <div className="row" style={{ flexWrap: 'nowrap' }}><CopyBtn text={gen.list[0]} label="" small /><button className="btn btn-sm btn-secondary" onClick={() => setSeed((s) => s + 1)}><RefreshCw size={14} />New</button></div>
        </div>
        <div className="meter">{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= level ? 'on' : ''} />)}</div>
        <span style={{ fontSize: 12.5 }}><b>{labels[level]}</b> · {gen.bits} bits of entropy</span>
      </div>
      <div className="panel">
        {tab === 'password' && (
          <div className="grid2">
            <div>
              <div className="row" style={{ justifyContent: 'space-between' }}><span className="label">Length</span><b className="mono">{len}</b></div>
              <input type="range" aria-label="Length" min="4" max="128" value={len} onChange={(e) => setLen(+e.target.value)} />
            </div>
            <div className="grid2" style={{ gap: 8 }}>
              {[['lower', 'Lowercase a-z'], ['upper', 'Uppercase A-Z'], ['digits', 'Digits 0-9'], ['symbols', 'Symbols !@#'], ['noSimilar', 'Avoid look-alikes (Il1O0)']].map(([k, l]) => (
                <label className="check" key={k}><input type="checkbox" checked={opt[k]} onChange={(e) => setOpt({ ...opt, [k]: e.target.checked })} />{l}</label>
              ))}
            </div>
          </div>
        )}
        {tab === 'passphrase' && (
          <div className="grid2">
            <div><div className="row" style={{ justifyContent: 'space-between' }}><span className="label">Words</span><b className="mono">{words}</b></div><input type="range" aria-label="Words" min="3" max="12" value={words} onChange={(e) => setWords(+e.target.value)} /></div>
            <div><span className="label">Separator</span><input className="field mono" aria-label="Separator" maxLength={3} value={sep} onChange={(e) => setSep(e.target.value)} style={{ width: 90 }} /></div>
          </div>
        )}
        {tab === 'hex' && <p className="muted">256-bit random key, hex encoded. Good for API secrets and HMAC keys.</p>}
        <div style={{ marginTop: 14 }}><span className="label">How many</span><input className="field" aria-label="How many" type="number" min="1" max="50" value={count} onChange={(e) => setCount(+e.target.value)} style={{ width: 90 }} /></div>
      </div>
      {gen.list.length > 1 && (
        <div className="panel">
          <div className="row" style={{ justifyContent: 'space-between' }}><span className="label">More</span><CopyBtn text={gen.list.join('\n')} label="Copy all" small /></div>
          <ul className="out-list">{gen.list.slice(1).map((p, i) => <li key={i}><span>{p}</span><CopyBtn text={p} label="" small /></li>)}</ul>
        </div>
      )}
      <p className="muted" style={{ fontSize: 12 }}>Generated on this device with the Web Crypto random number generator. Nothing is stored or sent.</p>
    </div>
  );
}

export function QrGenerator() {
  const [type, setType] = useState('url');
  const [text, setText] = useState('https://example.com');
  const [wifi, setWifi] = useState({ ssid: '', pass: '', enc: 'WPA' });
  const [fg, setFg] = useState('#111111');
  const [bg, setBg] = useState('#ffffff');
  const [ecl, setEcl] = useState('M');
  const [svg, setSvg] = useState('');
  const [err, setErr] = useState('');
  const payload = type === 'wifi'
    ? wifi.ssid && `WIFI:T:${wifi.enc};S:${wifi.ssid.replace(/([\\;,:"])/g, '\\$1')};${wifi.enc === 'nopass' ? '' : `P:${wifi.pass.replace(/([\\;,:"])/g, '\\$1')};`};`
    : text;
  const opts = { errorCorrectionLevel: ecl, margin: 2, color: { dark: fg, light: bg } };
  useEffect(() => {
    setErr(''); if (!payload) { setSvg(''); return undefined; }
    let live = true;
    QRCode.toString(payload, { ...opts, type: 'svg' }).then((s) => { if (live) setSvg(s); }).catch((e) => { if (live) { setSvg(''); setErr(/too big/i.test(e.message) ? 'That is too much text for one QR code. Shorten it, or use error correction L.' : e.message); } });
    return () => { live = false; };
  }, [payload, fg, bg, ecl]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="grid2" style={{ alignItems: 'start' }}>
      <div className="stack">
        <div className="tabs">{[['url', 'Link'], ['text', 'Text'], ['wifi', 'Wi-Fi']].map(([k, l]) => <button key={k} className={type === k ? 'on' : ''} onClick={() => setType(k)}>{l}</button>)}</div>
        <div className="panel">
          {type === 'wifi' ? (
            <div className="stack">
              <div><span className="label">Network name</span><input className="field" aria-label="Network name" value={wifi.ssid} onChange={(e) => setWifi({ ...wifi, ssid: e.target.value })} /></div>
              <div><span className="label">Wi-Fi password</span><input className="field" aria-label="Wi-Fi password" value={wifi.pass} onChange={(e) => setWifi({ ...wifi, pass: e.target.value })} /></div>
              <div className="tabs">{['WPA', 'WEP', 'nopass'].map((k) => <button key={k} className={wifi.enc === k ? 'on' : ''} onClick={() => setWifi({ ...wifi, enc: k })}>{k === 'nopass' ? 'Open' : k}</button>)}</div>
            </div>
          ) : (
            <><span className="label">{type === 'url' ? 'URL' : 'Text'}</span><textarea className="field" aria-label={type === 'url' ? 'URL' : 'Text'} style={{ minHeight: 100 }} value={text} onChange={(e) => setText(e.target.value)} /></>
          )}
        </div>
        <div className="panel row">
          <label className="check">Foreground <input type="color" value={fg} onChange={(e) => setFg(e.target.value)} /></label>
          <label className="check">Background <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} /></label>
          <div className="tabs" style={{ width: 200 }}>{['L', 'M', 'Q', 'H'].map((k) => <button key={k} className={ecl === k ? 'on' : ''} title="Error correction" onClick={() => setEcl(k)}>{k}</button>)}</div>
        </div>
      </div>
      <div className="panel" style={{ textAlign: 'center' }}>
        {err && <div className="err">{err}</div>}
        {svg ? <div style={{ maxWidth: 320, margin: '0 auto' }} dangerouslySetInnerHTML={{ __html: svg }} /> : <p className="muted">Enter something to encode.</p>}
        <div className="row" style={{ justifyContent: 'center', marginTop: 14 }}>
          <button className="btn btn-primary" disabled={!svg} onClick={async () => download(await (await fetch(await QRCode.toDataURL(payload, { ...opts, width: 1024 }))).blob(), 'qr-code.png')}><Download size={15} />PNG</button>
          <button className="btn btn-secondary" disabled={!svg} onClick={() => download(new Blob([svg], { type: 'image/svg+xml' }), 'qr-code.svg')}><Download size={15} />SVG</button>
        </div>
      </div>
    </div>
  );
}

const UNITS = {
  Length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, yd: 0.9144, ft: 0.3048, in: 0.0254, nmi: 1852 },
  Mass: { kg: 1, g: 0.001, mg: 1e-6, t: 1000, lb: 0.45359237, oz: 0.028349523125, st: 6.35029318 },
  Temperature: { '°C': 'c', '°F': 'f', K: 'k' },
  Data: { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, PB: 1e15, KiB: 1024, MiB: 1048576, GiB: 1073741824, TiB: 1099511627776, bit: 0.125, Kbit: 125, Mbit: 125000, Gbit: 1.25e8 },
  Speed: { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704, knot: 1852 / 3600, 'ft/s': 0.3048 },
  Area: { 'm²': 1, 'km²': 1e6, 'ft²': 0.09290304, acre: 4046.8564224, ha: 1e4, 'mi²': 2589988.110336 },
  Volume: { L: 1, mL: 0.001, 'm³': 1000, gal: 3.785411784, qt: 0.946352946, cup: 0.2365882365, 'fl oz': 0.0295735295625, pt: 0.473176473, tbsp: 0.01478676478125, tsp: 0.00492892159375, 'gal (UK)': 4.54609, 'pt (UK)': 0.56826125 },
  Pressure: { Pa: 1, kPa: 1000, bar: 1e5, atm: 101325, psi: 6894.757293168, mmHg: 133.322387415 },
  Energy: { J: 1, kJ: 1000, cal: 4.184, kcal: 4184, Wh: 3600, kWh: 3.6e6, BTU: 1055.05585262 },
  Power: { W: 1, kW: 1000, hp: 745.6998715822702, PS: 735.49875 },
  Time: { s: 1, ms: 0.001, min: 60, h: 3600, day: 86400, week: 604800, year: 31557600 },
};
const toC = { c: (v) => v, f: (v) => (v - 32) * 5 / 9, k: (v) => v - 273.15 };
const fromC = { c: (v) => v, f: (v) => v * 9 / 5 + 32, k: (v) => v + 273.15 };

export function UnitConverter() {
  const [kind, setKind] = useState('Length');
  const units = Object.keys(UNITS[kind]);
  const [from, setFrom] = useState('m');
  const [to, setTo] = useState('ft');
  const [val, setVal] = useState('1');
  const pickKind = (k) => { setKind(k); const u = Object.keys(UNITS[k]); setFrom(u[0]); setTo(u[1]); };
  const convert = (v, f, t) => {
    const U = UNITS[kind];
    if (kind === 'Temperature') return fromC[U[t]](toC[U[f]](v));
    return (v * U[f]) / U[t];
  };
  const n = parseFloat(/^\s*-?\d+,\d{1,2}\s*$/.test(val) ? val.replace(',', '.') : val.replace(/[,\s]/g, ''));
  const fmt = (x) => (Number.isFinite(x) ? +x.toPrecision(10) + '' : '—');
  return (
    <div className="stack">
      <div className="row">{Object.keys(UNITS).map((k) => <button key={k} className={`btn btn-sm ${kind === k ? 'btn-primary' : 'btn-secondary'}`} onClick={() => pickKind(k)}>{k}</button>)}</div>
      <div className="panel">
        <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-end' }}>
          <div style={{ flex: 1 }}><span className="label">From</span>
            <div className="row" style={{ flexWrap: 'nowrap' }}><input className="field mono" aria-label="Value" value={val} onChange={(e) => setVal(e.target.value)} inputMode="decimal" />
              <select className="field" aria-label="From unit" style={{ width: 110 }} value={from} onChange={(e) => setFrom(e.target.value)}>{units.map((u) => <option key={u}>{u}</option>)}</select></div>
          </div>
          <button className="icon-btn" aria-label="Swap units" onClick={() => { setFrom(to); setTo(from); }} style={{ marginBottom: 4 }}><ArrowLeftRight size={15} /></button>
          <div style={{ flex: 1 }}><span className="label">To</span>
            <div className="row" style={{ flexWrap: 'nowrap' }}><input className="field mono" aria-label="Result" readOnly value={fmt(convert(n, from, to))} />
              <select className="field" aria-label="To unit" style={{ width: 110 }} value={to} onChange={(e) => setTo(e.target.value)}>{units.map((u) => <option key={u}>{u}</option>)}</select></div>
          </div>
        </div>
      </div>
      <div className="panel"><span className="label">{val || 0} {from} in every unit</span>
        <ul className="out-list">{units.map((u) => <li key={u}><b style={{ minWidth: 70 }}>{u}</b><span>{fmt(convert(n, from, u))}</span></li>)}</ul>
      </div>
    </div>
  );
}

export function ZipCreate() {
  const [files, setFiles] = useState([]);
  const [name, setName] = useState('archive');
  const [level, setLevel] = useState(6);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const p = takePending('files'); if (p) setFiles(p.files); }, []);
  const total = files.reduce((a, f) => a + f.size, 0);
  const go = async () => {
    setBusy(true);
    const zip = new JSZip();
    const seen = new Set();
    for (const f of files) {
      const orig = f.relPath || f.webkitRelativePath || f.name;
      const dot = orig.lastIndexOf('.'); let n = orig;
      for (let c = 1; seen.has(n); c++) n = dot > 0 ? `${orig.slice(0, dot)} (${c})${orig.slice(dot)}` : `${orig} (${c})`;
      seen.add(n);
      zip.file(n, f);
    }
    try { download(await zip.generateAsync({ type: 'blob', compression: level ? 'DEFLATE' : 'STORE', compressionOptions: { level } }), `${(name || 'archive').replace(/\.zip$/i, '')}.zip`); }
    catch { toast('Could not create the ZIP. The files may be too large, or were moved after you added them.'); }
    setBusy(false);
  };
  return (
    <div className="stack">
      <DropZone multiple onFiles={(f) => setFiles((a) => [...a, ...f])} hint="Add any files, as many as you like" />
      {files.map((f, i) => (
        <div className="file-row" key={i}><span className="name">{f.name}</span><span className="muted">{fmtBytes(f.size)}</span>
          <button className="icon-btn" aria-label="Remove" onClick={() => setFiles((a) => a.filter((_, j) => j !== i))}><X size={14} /></button></div>
      ))}
      <div className="panel grid2">
        <div><span className="label">Archive name</span><input className="field" aria-label="Archive name" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><span className="label">Compression · {level === 0 ? 'store only' : `level ${level}`}</span><input type="range" aria-label="Compression level" min="0" max="9" value={level} onChange={(e) => setLevel(+e.target.value)} /></div>
      </div>
      <button className="btn btn-lg btn-primary" disabled={!files.length || busy} onClick={go}><Download size={17} />{busy ? 'Zipping…' : `Create ZIP · ${files.length} files, ${fmtBytes(total)}`}</button>
    </div>
  );
}
