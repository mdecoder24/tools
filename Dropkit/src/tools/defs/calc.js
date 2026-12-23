// Calc-engine definitions: form fields → computed results.
import { fmtNum, pct, parseNumbers, stats, parseDuration, fmtDuration, localISO } from '../../lib/util.js';

const n = (v) => (v === '' || v == null ? NaN : +v);
const cur = { k: 'cur', type: 'select', label: 'Currency', options: ['USD', 'EUR', 'GBP', 'INR', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY', 'BRL', 'MXN', 'ZAR', 'SGD', 'AED'], dropdown: true };
const M = (v, c = 'USD') => (Number.isFinite(v) ? v.toLocaleString(c === 'INR' ? 'en-IN' : undefined, { style: 'currency', currency: c, maximumFractionDigits: c === 'JPY' ? 0 : 2 }) : '—');
const need = (...v) => { if (v.some((x) => !Number.isFinite(x))) throw new Error('Fill in all the numbers.'); };
const today = () => localISO();
/** Stops runaway loops: a stray extra zero in a "years" box used to lock up the page. */
const upTo = (v, max, what) => { if (v > max) throw new Error(`Use ${max.toLocaleString()} ${what} or fewer.`); return v; };
const above0 = (v, what) => { if (!(v > 0)) throw new Error(`${what} must be more than 0.`); return v; };
const pc = (v, d = 4) => (Number.isFinite(v) ? `${fmtNum(v, d)}%` : '—');
const D = (s) => { const d = new Date(s + (s.length === 10 ? 'T00:00:00' : '')); if (isNaN(d)) throw new Error('Enter a valid date.'); return d; };
const dayMs = 864e5;
/** Adds calendar months, keeping to the end of short months (31 Jan + 1 month = 28/29 Feb). */
const addMonths = (d, k) => { const r = new Date(d.getFullYear(), d.getMonth() + k, 1); r.setDate(Math.min(d.getDate(), new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate())); return r; };
/** Whole years, months and days between two dates, earliest first. */
const ymd = (a, b) => { if (a > b) [a, b] = [b, a]; let m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth(); if (addMonths(a, m) > b) m--; return [Math.floor(m / 12), m % 12, Math.round((b - addMonths(a, m)) / dayMs)]; };
const daysBetween = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / dayMs);

/* ---------- unit converters ---------- */
const UNITS = {
  length: { m: 1, km: 1000, cm: 0.01, mm: 0.001, µm: 1e-6, mi: 1609.344, yd: 0.9144, ft: 0.3048, in: 0.0254, nmi: 1852, ly: 9.4607e15 },
  weight: { kg: 1, g: 0.001, mg: 1e-6, t: 1000, lb: 0.45359237, oz: 0.028349523125, st: 6.35029318, ct: 0.0002, 'US ton': 907.18474, 'UK ton': 1016.0469 },
  speed: { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704, knot: 0.514444, 'ft/s': 0.3048, mach: 343 },
  area: { 'm²': 1, 'km²': 1e6, 'cm²': 1e-4, 'ft²': 0.09290304, 'in²': 0.00064516, 'yd²': 0.83612736, acre: 4046.8564224, ha: 1e4, 'mi²': 2589988.110336 },
  volume: { L: 1, mL: 0.001, 'm³': 1000, 'cm³': 0.001, 'US gal': 3.785411784, 'UK gal': 4.54609, 'US qt': 0.946352946, 'US pt': 0.473176473, 'US cup': 0.2365882365, 'fl oz': 0.0295735295625, tbsp: 0.01478676, tsp: 0.00492892, 'ft³': 28.316846592 },
  bytes: { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, PB: 1e15, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3, TiB: 1024 ** 4, bit: 0.125, Kb: 125, Mb: 125000, Gb: 1.25e8 },
};
const converter = (kind, from, to) => {
  const u = Object.keys(UNITS[kind]);
  return {
    fields: [{ k: 'v', type: 'number', label: 'Value', def: 1 }, { k: 'from', type: 'select', label: 'From', options: u, def: from, dropdown: true }, { k: 'to', type: 'select', label: 'To', options: u, def: to, dropdown: true }],
    calc: (o) => { const v = n(o.v); need(v); const U = UNITS[kind]; const base = v * U[o.from];
      return { big: [`${o.v} ${o.from} =`, `${+(base / U[o.to]).toPrecision(10)} ${o.to}`], table: { head: ['Unit', 'Value'], rows: u.map((k) => [k, +(base / U[k]).toPrecision(10)]) } }; },
  };
};
const TEMP = { '°C': [(v) => v, (v) => v], '°F': [(v) => (v - 32) * 5 / 9, (v) => v * 9 / 5 + 32], K: [(v) => v - 273.15, (v) => v + 273.15], '°R': [(v) => (v - 491.67) * 5 / 9, (v) => (v + 273.15) * 9 / 5] };

/* ---------- loans ---------- */
function amortize(P, annual, months, extra = 0) {
  above0(P, 'The loan amount'); above0(months, 'The term'); upTo(months, 1200, 'months');
  if (annual < 0 || extra < 0) throw new Error('Interest and extra payments can’t be negative.');
  const r = annual / 100 / 12;
  const pay = r ? (P * r) / (1 - (1 + r) ** -months) : P / months;
  let bal = P, totalInt = 0; const rows = []; let m = 0;
  while (bal > 0.005 && m < months * 2) {
    m++; const int = bal * r; let princ = pay - int + extra; if (princ > bal) princ = bal;
    bal -= princ; totalInt += int; rows.push([m, int, princ, Math.max(0, bal)]);
  }
  return { pay, totalInt, rows, months: m };
}
const yearly = (rows, c) => { const y = []; rows.forEach(([m, i, p, b]) => { const k = Math.ceil(m / 12) - 1; y[k] ??= [k + 1, 0, 0, 0]; y[k][1] += i; y[k][2] += p; y[k][3] = b; }); return y.map(([yr, i, p, b]) => [yr, M(i, c), M(p, c), M(b, c)]); };

/* ---------- number words ---------- */
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion'];
function words3(x) { const h = Math.floor(x / 100), r = x % 100; const parts = []; if (h) parts.push(`${ONES[h]} hundred`); if (r) parts.push(r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? `-${ONES[r % 10]}` : '')); return parts.join(' and '); }
export function numberToWords(big) {
  let s = BigInt(big); if (s === 0n) return 'zero'; const neg = s < 0n; if (neg) s = -s;
  const parts = []; let i = 0;
  while (s > 0n) { const chunk = Number(s % 1000n); if (chunk) parts.unshift(`${words3(chunk)}${SCALES[i] ? ' ' + SCALES[i] : ''}`); s /= 1000n; i++; if (i >= SCALES.length && s > 0n) throw new Error('Number too large.'); }
  return (neg ? 'minus ' : '') + parts.join(', ').replace(/, (?=[^,]*$)/, parts.length > 1 && !/hundred/.test(parts.at(-1)) && parts.at(-1).split(' ').length <= 2 ? ' and ' : ', ');
}
/** Indian numbering: thousand, lakh (1,00,000), crore (1,00,00,000). */
export function numberToWordsIN(big) {
  let s = BigInt(big); if (s === 0n) return 'zero'; if (s < 0n) return `minus ${numberToWordsIN(-s)}`;
  const parts = []; const crore = s / 10000000n; s %= 10000000n;
  if (crore) parts.push(`${numberToWordsIN(crore)} crore`);
  for (const [div, name] of [[100000n, ' lakh'], [1000n, ' thousand']]) { const q = Number(s / div); s %= div; if (q) parts.push(words3(q) + name); }
  const rest = Number(s); if (rest) parts.push((parts.length && rest < 100 ? 'and ' : '') + words3(rest));
  return parts.join(' ');
}
const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
const bgcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
const isPrime = (x) => { if (x < 2) return false; if (x < 4) return true; if (x % 2 === 0 || x % 3 === 0) return false; for (let i = 5; i * i <= x; i += 6) if (x % i === 0 || x % (i + 2) === 0) return false; return true; };
function parseFrac(s) {
  s = String(s).trim(); let m;
  if ((m = s.match(/^(-?\d+)\s+(\d+)\/(\d+)$/))) { const w = +m[1]; return [w * +m[3] + Math.sign(w || 1) * +m[2], +m[3]]; }
  if ((m = s.match(/^(-?\d+)\/(-?\d+)$/))) return [+m[1], +m[2]];
  if ((m = s.match(/^-?\d*\.?\d+$/))) { const d = 10 ** ((s.split('.')[1] ?? '').length); return [Math.round(+s * d), d]; }
  throw new Error(`Can’t read “${s}” as a fraction (try 3/4 or 1 1/2).`);
}
const fracStr = ([a, b]) => { if (!b) throw new Error('Division by zero.'); if (b < 0) { a = -a; b = -b; } const g = gcd(a, b) || 1; a /= g; b /= g; if (b === 1) return `${a}`; const w = Math.trunc(a / b); return Math.abs(a) > b ? `${a}/${b}  (= ${w} ${Math.abs(a % b)}/${b})` : `${a}/${b}`; };
const isoWeek = (d) => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return [t.getUTCFullYear(), Math.ceil(((t - y) / dayMs + 1) / 7)]; };
const TZS = ['UTC', 'America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'America/Sao_Paulo', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Istanbul', 'Africa/Lagos', 'Africa/Johannesburg', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Bangkok', 'Asia/Singapore', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland'];
const tzOffset = (tz, d) => { const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(d).reduce((a, x) => ((a[x.type] = x.value), a), {}); return (Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - (d - d.getMilliseconds())) / 60000; };
const rel = (d) => { const s = (d - Date.now()) / 1000; const a = Math.abs(s); const [v, u] = a < 60 ? [s, 'second'] : a < 3600 ? [s / 60, 'minute'] : a < 86400 ? [s / 3600, 'hour'] : a < 86400 * 30 ? [s / 86400, 'day'] : a < 86400 * 365 ? [s / 86400 / 30.44, 'month'] : [s / 86400 / 365.25, 'year']; return new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(Math.round(v), u); };
const workdays = (a, b, holidays = new Set()) => { let c = 0; const d = new Date(Math.min(a, b)), end = new Date(Math.max(a, b)); while (d <= end) { const w = d.getDay(); if (w && w !== 6 && !holidays.has(localISO(d))) c++; d.setDate(d.getDate() + 1); } return c; };

export const defs = {
  'length-converter': converter('length', 'm', 'ft'), 'weight-converter': converter('weight', 'kg', 'lb'), 'speed-converter': converter('speed', 'km/h', 'mph'),
  'area-converter': converter('area', 'm²', 'ft²'), 'volume-converter': converter('volume', 'L', 'US gal'), 'bytes-converter': converter('bytes', 'MB', 'MiB'),
  'temperature-converter': {
    fields: [{ k: 'v', type: 'number', label: 'Value', def: 20 }, { k: 'from', type: 'select', label: 'From', options: Object.keys(TEMP) }],
    calc: (o) => { const v = n(o.v); need(v); const c = TEMP[o.from][0](v); return { table: { head: ['Scale', 'Value'], rows: Object.entries(TEMP).map(([k, f]) => [k, +f[1](c).toFixed(4)]) }, note: c < -273.15 ? 'Below absolute zero!' : null }; },
  },
  'compound-interest': {
    fields: [{ k: 'p', type: 'number', label: 'Starting amount', def: 10000 }, { k: 'pmt', type: 'number', label: 'Monthly contribution', def: 200 }, { k: 'r', type: 'number', label: 'Annual interest rate', def: 7, suffix: '%' },
      { k: 'y', type: 'number', label: 'Years', def: 20 }, { k: 'f', type: 'select', label: 'Compounding', options: [['12', 'Monthly'], ['4', 'Quarterly'], ['1', 'Yearly'], ['365', 'Daily']] }, cur],
    calc: (o) => { const P = n(o.p), C = n(o.pmt) || 0, r = n(o.r) / 100, Y = n(o.y), f = +o.f; need(P, r, Y); upTo(Y, 200, 'years');
      const rm = (1 + r / f) ** (f / 12) - 1; let bal = P, contrib = P; const rows = [];
      for (let m = 1; m <= Y * 12; m++) { bal = bal * (1 + rm) + C; contrib += C; if (m % 12 === 0) rows.push([m / 12, M(contrib, o.cur), M(bal - contrib, o.cur), M(bal, o.cur)]); }
      return { stats: [['Final balance', M(bal, o.cur)], ['Total contributed', M(contrib, o.cur)], ['Interest earned', M(bal - contrib, o.cur)], ['Growth', `${fmtNum(bal / contrib, 2)}×`]], table: { head: ['Year', 'Contributed', 'Interest', 'Balance'], rows } }; },
  },
  'simple-interest': {
    fields: [{ k: 'p', type: 'number', label: 'Principal', def: 5000 }, { k: 'r', type: 'number', label: 'Annual rate', def: 5, suffix: '%' }, { k: 't', type: 'number', label: 'Time (years)', def: 3 }, cur],
    calc: (o) => { const P = n(o.p), r = n(o.r) / 100, t = n(o.t); need(P, r, t); const I = P * r * t; return { stats: [['Interest', M(I, o.cur)], ['Total', M(P + I, o.cur)], ['Per year', M(P * r, o.cur)]] }; },
  },
  'cagr-calculator': {
    fields: [{ k: 'a', type: 'number', label: 'Beginning value', def: 10000 }, { k: 'b', type: 'number', label: 'Ending value', def: 25000 }, { k: 'y', type: 'number', label: 'Years', def: 5 }],
    calc: (o) => { const a = n(o.a), b = n(o.b), y = n(o.y); need(a, b, y); if (a <= 0 || y <= 0) throw new Error('Beginning value and years must be positive.'); const c = (b / a) ** (1 / y) - 1;
      return { big: ['CAGR', pct(c)], rows: [['Total growth', pct(b / a - 1)], ['Doubling time at this rate', c > 0 ? `${fmtNum(Math.log(2) / Math.log(1 + c), 1)} years` : '—']] }; },
  },
  'rule-of-72': {
    fields: [{ k: 'r', type: 'number', label: 'Annual return', def: 8, suffix: '%' }],
    calc: (o) => { const r = n(o.r); need(r); if (r <= 0) throw new Error('Rate must be positive.'); return { stats: [['Rule of 72', `${fmtNum(72 / r, 1)} years`], ['Exact', `${fmtNum(Math.log(2) / Math.log(1 + r / 100), 2)} years`], ['Tripling (rule of 114)', `${fmtNum(114 / r, 1)} years`]] }; },
  },
  'loan-calculator': {
    fields: [{ k: 'p', type: 'number', label: 'Loan amount', def: 25000 }, { k: 'r', type: 'number', label: 'Annual interest rate', def: 6.5, suffix: '%' }, { k: 'y', type: 'number', label: 'Term (years)', def: 5 },
      { k: 'extra', type: 'number', label: 'Extra monthly payment', def: 0 }, cur],
    calc: (o) => { const P = n(o.p), r = n(o.r), y = n(o.y); need(P, r, y); const a = amortize(P, r, Math.round(y * 12), n(o.extra) || 0); const base = amortize(P, r, Math.round(y * 12));
      return { stats: [['Monthly payment', M(a.pay + (n(o.extra) || 0), o.cur)], ['Total interest', M(a.totalInt, o.cur)], ['Total paid', M(P + a.totalInt, o.cur)], ['Payoff', `${Math.floor(a.months / 12)}y ${a.months % 12}m`]],
        note: n(o.extra) > 0 ? `Extra payments save ${M(base.totalInt - a.totalInt, o.cur)} in interest and ${base.months - a.months} months.` : null, table: { title: 'Yearly schedule', head: ['Year', 'Interest', 'Principal', 'Balance'], rows: yearly(a.rows, o.cur) } }; },
  },
  'mortgage-calculator': {
    fields: [{ k: 'price', type: 'number', label: 'Home price', def: 450000 }, { k: 'down', type: 'number', label: 'Down payment', def: 20, suffix: '%' }, { k: 'r', type: 'number', label: 'Interest rate', def: 6.25, suffix: '%' },
      { k: 'y', type: 'select', label: 'Term', options: [['30', '30 years'], ['20', '20 years'], ['15', '15 years'], ['10', '10 years']] }, { k: 'tax', type: 'number', label: 'Property tax / year', def: 4500 }, { k: 'ins', type: 'number', label: 'Insurance / year', def: 1500 }, { k: 'hoa', type: 'number', label: 'HOA / month', def: 0 }, cur],
    calc: (o) => { const price = n(o.price), dp = price * n(o.down) / 100, P = price - dp; need(price, P, n(o.r)); const a = amortize(P, n(o.r), +o.y * 12);
      const extra = (n(o.tax) || 0) / 12 + (n(o.ins) || 0) / 12 + (n(o.hoa) || 0);
      return { stats: [['Monthly total', M(a.pay + extra, o.cur)], ['Principal & interest', M(a.pay, o.cur)], ['Taxes, insurance, HOA', M(extra, o.cur)], ['Loan amount', M(P, o.cur)], ['Total interest', M(a.totalInt, o.cur)], ['Down payment', M(dp, o.cur)]],
        note: n(o.down) < 20 ? 'With less than 20% down, lenders often add mortgage insurance (PMI).' : null, table: { title: 'Yearly schedule', head: ['Year', 'Interest', 'Principal', 'Balance'], rows: yearly(a.rows, o.cur) } }; },
  },
  'emi-calculator': {
    fields: [{ k: 'p', type: 'number', label: 'Loan amount', def: 500000 }, { k: 'r', type: 'number', label: 'Interest rate (p.a.)', def: 9, suffix: '%' }, { k: 'm', type: 'number', label: 'Tenure (months)', def: 60 }, { ...cur, def: 'INR' }],
    calc: (o) => { const P = n(o.p), m = n(o.m); need(P, n(o.r), m); const a = amortize(P, n(o.r), m); return { big: ['EMI', M(a.pay, o.cur)], stats: [['Total interest', M(a.totalInt, o.cur)], ['Total payment', M(P + a.totalInt, o.cur)], ['Interest share', pct(a.totalInt / (P + a.totalInt), 1)]], table: { title: 'Yearly breakdown', head: ['Year', 'Interest', 'Principal', 'Balance'], rows: yearly(a.rows, o.cur) } }; },
  },
  'sip-calculator': {
    fields: [{ k: 'pmt', type: 'number', label: 'Monthly investment', def: 5000 }, { k: 'r', type: 'number', label: 'Expected return (p.a.)', def: 12, suffix: '%' }, { k: 'y', type: 'number', label: 'Years', def: 10 }, { k: 'step', type: 'number', label: 'Annual step-up', def: 0, suffix: '%' }, { ...cur, def: 'INR' }],
    calc: (o) => { const r = n(o.r) / 100 / 12, Y = n(o.y); need(n(o.pmt), r, Y); upTo(Y, 200, 'years'); let bal = 0, inv = 0, p = n(o.pmt); const rows = [];
      for (let m = 1; m <= Y * 12; m++) { bal = (bal + p) * (1 + r); inv += p; if (m % 12 === 0) { rows.push([m / 12, M(inv, o.cur), M(bal, o.cur)]); p *= 1 + (n(o.step) || 0) / 100; } }
      return { stats: [['Future value', M(bal, o.cur)], ['Invested', M(inv, o.cur)], ['Gains', M(bal - inv, o.cur)]], table: { head: ['Year', 'Invested', 'Value'], rows } }; },
  },
  'inflation-calculator': {
    fields: [{ k: 'a', type: 'number', label: 'Amount today', def: 1000 }, { k: 'r', type: 'number', label: 'Inflation rate', def: 3, suffix: '%' }, { k: 'y', type: 'number', label: 'Years', def: 10 }, cur],
    calc: (o) => { const a = n(o.a), r = n(o.r) / 100, y = n(o.y); need(a, r, y); const f = (1 + r) ** y;
      return { stats: [['Future cost of the same things', M(a * f, o.cur)], [`Buying power of ${M(a, o.cur)} then`, M(a / f, o.cur)], ['Value lost', pct(1 - 1 / f, 1)]] }; },
  },
  'savings-goal': {
    fields: [{ k: 'goal', type: 'number', label: 'Target', def: 20000 }, { k: 'start', type: 'number', label: 'Saved so far', def: 2000 }, { k: 'pmt', type: 'number', label: 'Monthly saving', def: 500 }, { k: 'r', type: 'number', label: 'Annual interest', def: 4, suffix: '%' }, cur],
    calc: (o) => { const g = n(o.goal), p = n(o.pmt), r = (n(o.r) || 0) / 100 / 12; need(g, p); let b = n(o.start) || 0, m = 0; while (b < g && m < 1200) { b = b * (1 + r) + p; m++; }
      if (m >= 1200) throw new Error('At this rate the goal takes more than 100 years.'); const d = new Date(); d.setMonth(d.getMonth() + m);
      return { stats: [['Time to goal', `${Math.floor(m / 12)}y ${m % 12}m`], ['Reached around', d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })], ['Interest earned', M(b - (n(o.start) || 0) - p * m, o.cur)]] }; },
  },
  'percentage-calculator': {
    fields: [{ k: 'a', type: 'number', label: 'A', def: 15 }, { k: 'b', type: 'number', label: 'B', def: 240 }],
    calc: (o) => { const a = n(o.a), b = n(o.b); need(a, b);
      return { rows: [[`${a}% of ${b}`, fmtNum((a / 100) * b, 6)], [`${a} is what % of ${b}`, pc((a / b) * 100, 6)], [`Change from ${a} to ${b}`, pc(((b - a) / Math.abs(a)) * 100)],
        [`${b} increased by ${a}%`, fmtNum(b * (1 + a / 100), 6)], [`${b} decreased by ${a}%`, fmtNum(b * (1 - a / 100), 6)], [`Difference between ${a} and ${b}`, pc((Math.abs(a - b) / (Math.abs(a + b) / 2)) * 100)], [`${a} is ${b}% of what`, fmtNum((a / b) * 100, 6)]] }; },
  },
  'percentage-change': {
    fields: [{ k: 'a', type: 'number', label: 'Old value', def: 80 }, { k: 'b', type: 'number', label: 'New value', def: 100 }],
    calc: (o) => { const a = n(o.a), b = n(o.b); need(a, b); if (!a) throw new Error('Percentage change from 0 isn’t defined. Use an old value other than 0.'); const c = ((b - a) / Math.abs(a)) * 100;
      return { big: [c >= 0 ? 'Increase' : 'Decrease', `${c >= 0 ? '+' : ''}${fmtNum(c, 4)}%`], rows: [['Absolute change', fmtNum(b - a, 6)], ['Ratio', `${fmtNum(b / a, 4)}×`], ['Percentage points (if %)', fmtNum(b - a, 4)]] }; },
  },
  'ratio-calculator': {
    fields: [{ k: 'a', type: 'number', label: 'A', def: 16 }, { k: 'b', type: 'number', label: 'B', def: 9 }, { k: 'c', type: 'number', label: 'C (solve A:B = C:x)', def: 1920 }],
    calc: (o) => { const a = n(o.a), b = n(o.b), c = n(o.c); need(a, b); const g = Number.isInteger(a) && Number.isInteger(b) ? gcd(a, b) : 1;
      return { rows: [['Simplified', `${a / g} : ${b / g}`], ['As decimal', fmtNum(a / b, 6)], ['As percentage (A of total)', `${fmtNum((a / (a + b)) * 100, 3)}%`], Number.isFinite(c) ? [`${a}:${b} = ${c}:x`, `x = ${fmtNum((c * b) / a, 6)}`] : null] }; },
  },
  'proportion-calculator': {
    fields: [{ k: 'a', type: 'number', label: 'a', def: 3 }, { k: 'b', type: 'number', label: 'b', def: 4 }, { k: 'c', type: 'number', label: 'c', def: 9 }],
    calc: (o) => { const a = n(o.a), b = n(o.b), c = n(o.c); need(a, b, c); if (!a) throw new Error('a can’t be zero.'); return { big: [`${a} : ${b} = ${c} : x`, `x = ${fmtNum((b * c) / a, 8)}`], rows: [['Cross-multiplication', `x = (${b} × ${c}) ÷ ${a}`]] }; },
  },
  'aspect-ratio': {
    fields: [{ k: 'w', type: 'number', label: 'Width', def: 1920 }, { k: 'h', type: 'number', label: 'Height', def: 1080 }, { k: 'nw', type: 'number', label: 'New width (optional)', def: 1280 }, { k: 'nh', type: 'number', label: 'Or new height' }],
    calc: (o) => { const w = n(o.w), h = n(o.h); need(w, h); const g = gcd(Math.round(w), Math.round(h)); const r = w / h;
      return { big: ['Aspect ratio', `${Math.round(w) / g}:${Math.round(h) / g}`], rows: [['Decimal', fmtNum(r, 4)], Number.isFinite(n(o.nw)) ? [`Height at width ${o.nw}`, fmtNum(n(o.nw) / r, 2)] : null, Number.isFinite(n(o.nh)) ? [`Width at height ${o.nh}`, fmtNum(n(o.nh) * r, 2)] : null, ['CSS', `aspect-ratio: ${Math.round(w) / g} / ${Math.round(h) / g};`],
        ['Common sizes', [[16, 9], [4, 3], [1, 1], [21, 9], [3, 2], [9, 16]].filter(([a, b]) => Math.abs(a / b - r) < 0.02).map(([a, b]) => `${a}:${b}`).join(', ') || 'none']] }; },
  },
  'discount-calculator': {
    fields: [{ k: 'p', type: 'number', label: 'Original price', def: 120 }, { k: 'd1', type: 'number', label: 'Discount', def: 25, suffix: '%' }, { k: 'd2', type: 'number', label: 'Extra discount (stacked)', def: 10, suffix: '%' }, { k: 'tax', type: 'number', label: 'Sales tax', def: 0, suffix: '%' }, cur],
    calc: (o) => { const p = n(o.p); need(p); const after1 = p * (1 - (n(o.d1) || 0) / 100), after2 = after1 * (1 - (n(o.d2) || 0) / 100), total = after2 * (1 + (n(o.tax) || 0) / 100);
      return { stats: [['Final price', M(total, o.cur)], ['You save', M(p - after2, o.cur)], ['Effective discount', pct(1 - after2 / p, 2)]], rows: [['After first discount', M(after1, o.cur)], ['After second discount', M(after2, o.cur)], ['Tax', M(total - after2, o.cur)]] }; },
  },
  'tip-calculator': {
    fields: [{ k: 'bill', type: 'number', label: 'Bill', def: 86.4 }, { k: 'tip', type: 'range', label: 'Tip', min: 0, max: 30, def: 18, suffix: '%' }, { k: 'people', type: 'number', label: 'People', def: 3 }, { k: 'round', type: 'check', label: 'Round up per person' }, cur],
    calc: (o) => { const b = n(o.bill), p = Math.max(1, n(o.people) || 1); need(b); const tip = b * o.tip / 100; let each = (b + tip) / p; if (o.round) each = Math.ceil(each);
      return { stats: [['Tip', M(tip, o.cur)], ['Total', M(o.round ? each * p : b + tip, o.cur)], ['Per person', M(each, o.cur)]] }; },
  },
  'split-bill': {
    fields: [{ k: 'bill', type: 'number', label: 'Bill (before tip)', def: 150 }, { k: 'tip', type: 'number', label: 'Tip', def: 15, suffix: '%' }, { k: 'tax', type: 'number', label: 'Tax (if not included)', def: 0, suffix: '%' },
      { k: 'shares', type: 'textarea', label: 'People and shares (name weight, one per line)', def: 'Ana 1\nBen 1\nChloe 2', rows: 4, wide: true }, cur],
    calc: (o) => { const b = n(o.bill); need(b); const total = b * (1 + (n(o.tax) || 0) / 100) * (1 + (n(o.tip) || 0) / 100);
      const ppl = o.shares.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const m = l.match(/^(.*?)\s+([\d.]+)$/); return m ? [m[1], +m[2]] : [l, 1]; });
      const w = ppl.reduce((a, [, x]) => a + x, 0) || 1;
      return { stats: [['Total with tip & tax', M(total, o.cur)], ['People', ppl.length]], table: { head: ['Person', 'Share', 'Pays'], rows: ppl.map(([nm, x]) => [nm, `${fmtNum((x / w) * 100, 1)}%`, M((total * x) / w, o.cur)]) } }; },
  },
  'vat-calculator': {
    fields: [{ k: 'a', type: 'number', label: 'Amount', def: 100 }, { k: 'r', type: 'number', label: 'Tax rate', def: 20, suffix: '%' }, { k: 'mode', type: 'select', label: 'Amount is', options: [['net', 'Net (add tax)'], ['gross', 'Gross (remove tax)']] }, cur],
    calc: (o) => { const a = n(o.a), r = n(o.r) / 100; need(a, r); const net = o.mode === 'net' ? a : a / (1 + r), gross = net * (1 + r);
      return { stats: [['Net', M(net, o.cur)], ['Tax', M(gross - net, o.cur)], ['Gross', M(gross, o.cur)]] }; },
  },
  'unit-price': {
    fields: [{ k: 'p1', type: 'number', label: 'Pack A price', def: 3.49 }, { k: 'q1', type: 'number', label: 'Pack A quantity', def: 500 }, { k: 'p2', type: 'number', label: 'Pack B price', def: 5.99 }, { k: 'q2', type: 'number', label: 'Pack B quantity', def: 1000 },
      { k: 'p3', type: 'number', label: 'Pack C price (optional)' }, { k: 'q3', type: 'number', label: 'Pack C quantity' }, { k: 'unit', label: 'Unit', def: 'g' }, cur],
    calc: (o) => { const packs = [['A', n(o.p1), n(o.q1)], ['B', n(o.p2), n(o.q2)], ['C', n(o.p3), n(o.q3)]].filter(([, p, q]) => p > 0 && q > 0); if (packs.length < 2) throw new Error('Enter at least two packs.');
      const per = packs.map(([k, p, q]) => [k, p / q]); const best = per.reduce((a, b) => (b[1] < a[1] ? b : a));
      return { big: ['Best value', `Pack ${best[0]}`], table: { head: ['Pack', `Per ${o.unit}`, `Per 100 ${o.unit}`, 'vs best'], rows: per.map(([k, u]) => [k, M(u, o.cur), M(u * 100, o.cur), u === best[1] ? 'best' : `+${pct(u / best[1] - 1, 1)}`]) } }; },
  },
  'average-calculator': {
    fields: [{ k: 'v', type: 'textarea', label: 'Numbers', def: '12, 7, 19, 4, 23, 11', wide: true }],
    calc: (o) => { const st = stats(parseNumbers(o.v)); if (!st) throw new Error('Enter some numbers.'); const geo = st.min > 0 ? Math.exp(st.sorted.reduce((a, x) => a + Math.log(x), 0) / st.n) : NaN;
      return { stats: [['Mean', fmtNum(st.mean, 6)], ['Sum', fmtNum(st.sum, 6)], ['Count', st.n], ['Median', fmtNum(st.median, 6)], ['Geometric mean', fmtNum(geo, 6)], ['Harmonic mean', st.min > 0 ? fmtNum(st.n / st.sorted.reduce((a, x) => a + 1 / x, 0), 6) : '—']] }; },
  },
  'weighted-average': {
    fields: [{ k: 'v', type: 'textarea', label: 'Value weight (one pair per line)', def: '90 30\n75 20\n82 50', wide: true }],
    calc: (o) => { const pairs = o.v.split('\n').map((l) => parseNumbers(l.replace(/[,;](?=\s)/g, ' '))).filter((p) => p.length >= 2); if (!pairs.length) throw new Error('Enter value and weight pairs.');
      const W = pairs.reduce((a, [, w]) => a + w, 0); const avg = pairs.reduce((a, [v, w]) => a + v * w, 0) / W;
      return { big: ['Weighted average', fmtNum(avg, 6)], rows: [['Total weight', W], ['Plain average', fmtNum(pairs.reduce((a, [v]) => a + v, 0) / pairs.length, 6)]] }; },
  },
  'prime-checker': {
    fields: [{ k: 'x', type: 'number', label: 'Number', def: 360 }],
    calc: (o) => { const x = Math.floor(n(o.x)); need(x); if (x > 9e15) throw new Error('Use numbers below 9 quadrillion.'); const f = []; let r = x; for (let p = 2; p * p <= r; p += p === 2 ? 1 : 2) while (r % p === 0) { f.push(p); r /= p; } if (r > 1) f.push(r);
      let nx = x + 1; while (!isPrime(nx)) nx++; let pv = x - 1; while (pv > 1 && !isPrime(pv)) pv--;
      const grouped = Object.entries(f.reduce((a, p) => ((a[p] = (a[p] || 0) + 1), a), {})).map(([p, e]) => (e > 1 ? `${p}^${e}` : p)).join(' × ');
      return { big: [`${x} is`, isPrime(x) ? 'prime ✓' : 'not prime'], rows: [['Prime factorization', x > 1 ? grouped : '—'], ['Next prime', nx], ['Previous prime', pv > 1 ? pv : '—'], ['Divisors count', x > 0 ? Object.values(f.reduce((a, p) => ((a[p] = (a[p] || 0) + 1), a), {})).reduce((a, e) => a * (e + 1), 1) : '—']] }; },
  },
  'gcd-lcm': {
    fields: [{ k: 'v', label: 'Integers', def: '24, 36, 60', wide: true }],
    calc: (o) => { const v = parseNumbers(o.v).map((x) => BigInt(Math.round(x))); if (v.length < 2) throw new Error('Enter at least two integers.');
      const g = v.reduce(bgcd); const l = v.reduce((a, b) => (a === 0n || b === 0n ? 0n : (a < 0n ? -a : a) * (b < 0n ? -b : b) / bgcd(a, b)));
      return { stats: [['GCD', g.toString()], ['LCM', l.toString()]] }; },
  },
  'factorial-calculator': {
    fields: [{ k: 'x', type: 'number', label: 'n', def: 25 }],
    calc: (o) => { const x = Math.floor(n(o.x)); need(x); if (x < 0 || x > 5000) throw new Error('Use 0 to 5000.'); let r = 1n; for (let i = 2n; i <= BigInt(x); i++) r *= i; const s = r.toString();
      return { big: [`${x}!`, s.length > 60 ? `${s[0]}.${s.slice(1, 12)}e+${s.length - 1}` : s], text: s, label: `Exact value · ${s.length.toLocaleString()} digits` }; },
  },
  'exponent-calculator': {
    fields: [{ k: 'b', type: 'number', label: 'Base', def: 2 }, { k: 'e', type: 'number', label: 'Exponent / root', def: 10 }],
    calc: (o) => { const b = n(o.b), e = n(o.e); need(b, e); const big = Number.isInteger(b) && Number.isInteger(e) && e >= 0 && e <= 4000 ? (BigInt(b) ** BigInt(e)).toString() : null;
      return { rows: [[`${b}^${e}`, big && big.length > 16 ? big : fmtNum(b ** e, 10)], [`Root ${e} of ${b}`, fmtNum(b < 0 && Math.abs(e % 2) === 1 ? -((-b) ** (1 / e)) : b ** (1 / e), 10)], [`${b}^(${-e})`, b ** -e === 0 || !Number.isFinite(b ** -e) ? '—' : String(+(b ** -e).toPrecision(12))], [`√${b}`, fmtNum(Math.sqrt(b), 10)], [`∛${b}`, fmtNum(Math.cbrt(b), 10)]] }; },
  },
  'logarithm-calculator': {
    fields: [{ k: 'x', type: 'number', label: 'x', def: 1000 }, { k: 'b', type: 'number', label: 'Base', def: 10 }],
    calc: (o) => { const x = n(o.x), b = n(o.b); need(x, b); if (x <= 0) throw new Error('x must be positive.');
      return { rows: [[`log base ${b}`, fmtNum(Math.log(x) / Math.log(b), 12)], ['ln (natural)', fmtNum(Math.log(x), 12)], ['log₁₀', fmtNum(Math.log10(x), 12)], ['log₂', fmtNum(Math.log2(x), 12)], [`Check: ${b}^result`, fmtNum(b ** (Math.log(x) / Math.log(b)), 8)]] }; },
  },
  'modulo-calculator': {
    fields: [{ k: 'a', type: 'number', label: 'Dividend (a)', def: -17 }, { k: 'b', type: 'number', label: 'Divisor (n)', def: 5 }],
    calc: (o) => { const a = n(o.a), b = n(o.b); need(a, b); if (!b) throw new Error('Divisor can’t be 0.');
      return { rows: [['a mod n (math, always ≥ 0)', ((a % b) + Math.abs(b)) % Math.abs(b)], ['Remainder (JS/C/Java %)', a % b], ['Truncated quotient', Math.trunc(a / b)], ['Floored quotient (Python //)', Math.floor(a / b)], ['Exact', fmtNum(a / b, 10)]] }; },
  },
  'quadratic-solver': {
    fields: [{ k: 'a', type: 'number', label: 'a', def: 1 }, { k: 'b', type: 'number', label: 'b', def: -3 }, { k: 'c', type: 'number', label: 'c', def: -4 }],
    calc: (o) => { const a = n(o.a), b = n(o.b), c = n(o.c); need(a, b, c); if (!a) { if (!b) throw new Error('Not an equation.'); return { big: ['Linear root', `x = ${fmtNum(-c / b, 10)}`] }; }
      const D = b * b - 4 * a * c, re = -b / (2 * a), im = Math.sqrt(Math.abs(D)) / (2 * a);
      const roots = D >= 0 ? [`x₁ = ${fmtNum(re + Math.sqrt(D) / (2 * a), 10)}`, `x₂ = ${fmtNum(re - Math.sqrt(D) / (2 * a), 10)}`] : [`x₁ = ${fmtNum(re, 8)} + ${fmtNum(Math.abs(im), 8)}i`, `x₂ = ${fmtNum(re, 8)} − ${fmtNum(Math.abs(im), 8)}i`];
      return { big: [D > 0 ? 'Two real roots' : D === 0 ? 'One repeated root' : 'Complex roots', roots.join('   ')], rows: [['Discriminant', fmtNum(D, 10)], ['Vertex', `(${fmtNum(re, 6)}, ${fmtNum(c - (b * b) / (4 * a), 6)})`], ['Axis of symmetry', `x = ${fmtNum(re, 6)}`]] }; },
  },
  'fraction-calculator': {
    fields: [{ k: 'a', label: 'First fraction', def: '3/4' }, { k: 'op', type: 'select', label: 'Operation', options: [['+', '+'], ['-', '−'], ['*', '×'], ['/', '÷']] }, { k: 'b', label: 'Second fraction', def: '1 1/2' }],
    calc: (o) => { const [p, q] = parseFrac(o.a), [r, s] = parseFrac(o.b); const res = o.op === '+' ? [p * s + r * q, q * s] : o.op === '-' ? [p * s - r * q, q * s] : o.op === '*' ? [p * r, q * s] : [p * s, q * r];
      return { big: ['Result', fracStr(res)], rows: [['Decimal', fmtNum(res[0] / res[1], 10)], ['Percent', `${fmtNum((res[0] / res[1]) * 100, 6)}%`]] }; },
  },
  'time-calculator': {
    fields: [{ k: 'a', label: 'Time A (h:mm:ss or 1h 30m)', def: '2:45:30' }, { k: 'op', type: 'select', label: 'Operation', options: [['+', 'Add'], ['-', 'Subtract']] }, { k: 'b', label: 'Time B', def: '1h 20m 45s' }],
    calc: (o) => { const s = parseDuration(o.a) + (o.op === '+' ? 1 : -1) * parseDuration(o.b); const a = Math.round(Math.abs(s));
      return { big: ['Result', `${s < 0 ? '−' : ''}${Math.floor(a / 3600)}:${String(Math.floor((a % 3600) / 60)).padStart(2, '0')}:${String(Math.round(a % 60)).padStart(2, '0')}`], rows: [['Readable', fmtDuration(s)], ['Total seconds', +s.toFixed(3)], ['Total minutes', fmtNum(s / 60, 4)], ['Total hours', fmtNum(s / 3600, 4)]] }; },
  },
  'duration-calculator': {
    fields: [{ k: 'v', type: 'textarea', label: 'Durations to add (one per line, or a + b)', def: '1h 30m\n2:20:00\n45m\n90s', wide: true }],
    calc: (o) => { const s = parseDuration(o.v.split('\n').join('+')); const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = Math.round(s % 60);
      return { big: ['Total', fmtDuration(s)], rows: [['h:mm:ss', `${Math.floor(s / 3600)}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`], ['ISO 8601', `P${d ? d + 'D' : ''}T${h ? h + 'H' : ''}${m ? m + 'M' : ''}${sec || !(h || m) ? sec + 'S' : ''}`], ['Seconds', s], ['Minutes', fmtNum(s / 60, 4)], ['Hours', fmtNum(s / 3600, 4)], ['Days', fmtNum(s / 86400, 4)]] }; },
  },
  'date-difference': {
    fields: [{ k: 'a', type: 'date', label: 'Start date', def: today() }, { k: 'b', type: 'date', label: 'End date', def: `${new Date().getFullYear()}-12-31` }, { k: 'incl', type: 'check', label: 'Include end date' }],
    calc: (o) => { const a = D(o.a), b = D(o.b); const days = daysBetween(a, b) + (o.incl ? Math.sign(b - a || 1) : 0); upTo(Math.abs(days), 4e6, 'days');
      const last = a > b ? a : b; const [y, m, d] = ymd(a, o.incl ? new Date(b.getFullYear(), b.getMonth(), b.getDate() + Math.sign(b - a || 1)) : b);
      return { big: ['Difference', `${days.toLocaleString()} day${Math.abs(days) === 1 ? '' : 's'}`], rows: [['Years, months, days', `${y}y ${m}m ${d}d`], ['Weeks', `${Math.floor(Math.abs(days) / 7)} weeks ${Math.abs(days) % 7} days`], ['Business days (Mon-Fri)', workdays(a, b) - (o.incl ? 0 : (last.getDay() % 6 ? 1 : 0))], ['Hours', (days * 24).toLocaleString()], ['Months (approx.)', fmtNum(days / 30.4375, 2)]] }; },
  },
  'working-days': {
    fields: [{ k: 'a', type: 'date', label: 'Start', def: today() }, { k: 'b', type: 'date', label: 'End', def: `${new Date().getFullYear()}-12-31` }, { k: 'h', type: 'textarea', label: 'Holidays to skip (YYYY-MM-DD, one per line)', def: `${new Date().getFullYear()}-12-25\n${new Date().getFullYear()}-12-26`, rows: 3, wide: true }],
    calc: (o) => { const a = D(o.a), b = D(o.b); const hol = new Set(o.h.split(/\s+/).filter(Boolean)); const all = upTo(Math.abs(daysBetween(a, b)) + 1, 4e6, 'days'); const wd = workdays(a, b, hol);
      return { big: ['Working days (both dates included)', wd], rows: [['Calendar days', all], ['Weekend days', all - workdays(a, b)], ['Holidays on weekdays', workdays(a, b) - wd]] }; },
  },
  'add-days': {
    fields: [{ k: 'a', type: 'date', label: 'Start date', def: today() }, { k: 'd', type: 'number', label: 'Add (negative to subtract)', def: 90 }, { k: 'unit', type: 'select', label: 'Unit', options: [['d', 'Days'], ['bd', 'Business days'], ['w', 'Weeks'], ['m', 'Months'], ['y', 'Years']] }],
    calc: (o) => { const a = D(o.a), k = Math.trunc(n(o.d)); need(k); upTo(Math.abs(k), 100000, 'steps'); let r = new Date(a);
      if (o.unit === 'd') r.setDate(r.getDate() + k); else if (o.unit === 'w') r.setDate(r.getDate() + 7 * k); else if (o.unit === 'm') r = addMonths(a, k); else if (o.unit === 'y') r = addMonths(a, 12 * k);
      else { let left = Math.abs(k); while (left) { r.setDate(r.getDate() + Math.sign(k)); if (r.getDay() % 6) left--; } }
      return { big: ['Result', r.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })], rows: [['ISO date', localISO(r)], ['ISO week', `${isoWeek(r)[0]}-W${String(isoWeek(r)[1]).padStart(2, '0')}`], ['Calendar days from start', daysBetween(a, r).toLocaleString()]] }; },
  },
  'week-number': {
    fields: [{ k: 'a', type: 'date', label: 'Date', def: today() }],
    calc: (o) => { const d = D(o.a); const [y, w] = isoWeek(d); const mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7)); const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
      const doy = Math.round((d - new Date(d.getFullYear(), 0, 1)) / dayMs) + 1; const leap = new Date(d.getFullYear(), 1, 29).getMonth() === 1;
      return { big: ['ISO week', `${y}-W${String(w).padStart(2, '0')}`], rows: [['Week runs', `${mon.toDateString()} – ${sun.toDateString()}`], ['Day of year', `${doy} of ${leap ? 366 : 365}`], ['ISO week date', `${y}-W${String(w).padStart(2, '0')}-${(d.getDay() + 6) % 7 + 1}`], ['Quarter', `Q${Math.floor(d.getMonth() / 3) + 1}`], ['Days left in year', (leap ? 366 : 365) - doy]] }; },
  },
  'iso-8601-formatter': {
    fields: [{ k: 'a', type: 'datetime-local', label: 'Date and time (local)', def: new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) }],
    calc: (o) => { const d = new Date(o.a); if (isNaN(d)) throw new Error('Pick a date and time.'); const off = -d.getTimezoneOffset(); const z = `${off >= 0 ? '+' : '-'}${String(Math.floor(Math.abs(off) / 60)).padStart(2, '0')}:${String(Math.abs(off) % 60).padStart(2, '0')}`;
      const local = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 19);
      return { rows: [['ISO 8601 (UTC)', d.toISOString()], ['ISO 8601 (with offset)', `${local}${z}`], ['Date only', local.slice(0, 10)], ['RFC 2822 / HTTP', d.toUTCString()], ['RFC 3339', d.toISOString().replace('.000', '')], ['Unix seconds', Math.floor(d / 1000)], ['Unix ms', +d], ['ISO week', `${isoWeek(d)[0]}-W${String(isoWeek(d)[1]).padStart(2, '0')}`], ['SQL', `${local.replace('T', ' ')}`], ['Locale', d.toLocaleString()]] }; },
  },
  'relative-time': {
    fields: [{ k: 'a', type: 'datetime-local', label: 'Date and time', def: new Date(Date.now() - 3 * dayMs - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) }, { k: 'lang', label: 'Language', def: 'en' }],
    calc: (o) => { const d = new Date(o.a); if (isNaN(d)) throw new Error('Pick a date.'); const s = (d - Date.now()) / 1000;
      let lang = o.lang?.trim() || 'en'; try { Intl.getCanonicalLocales(lang); } catch { throw new Error('Use a language code such as en, hi, fr or pt-BR.'); }
      const f = (u, div) => new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(Math.round(s / div), u);
      return { big: ['Relative', rel(d)], rows: [['In seconds', f('second', 1)], ['In minutes', f('minute', 60)], ['In hours', f('hour', 3600)], ['In days', f('day', 86400)], ['In weeks', f('week', 604800)], ['In months', f('month', 2629800)], ['In years', f('year', 31557600)]] }; },
  },
  'timezone-converter': {
    fields: [{ k: 'a', type: 'datetime-local', label: 'Date and time', def: new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) }, { k: 'tz', type: 'select', label: 'In time zone', options: [...new Set([Intl.DateTimeFormat().resolvedOptions().timeZone, ...TZS])], dropdown: true },
      { k: 'extra', label: 'Add zones (IANA names, comma-separated)', placeholder: 'Asia/Manila, America/Phoenix' }],
    calc: (o) => { if (!/^\d{4,}-\d\d-\d\dT\d\d:\d\d/.test(o.a ?? '')) throw new Error('Pick a date and time.'); const [dp, tp] = o.a.split('T'); const [Y, Mo, Da] = dp.split('-').map(Number), [H, Mi] = (tp ?? '0:0').split(':').map(Number);
      let utc = Date.UTC(Y, Mo - 1, Da, H, Mi); utc -= tzOffset(o.tz, new Date(utc)) * 6e4; utc = Date.UTC(Y, Mo - 1, Da, H, Mi) - tzOffset(o.tz, new Date(utc)) * 6e4; const d = new Date(utc);
      const zones = [...new Set([o.tz, ...TZS, ...(o.extra ?? '').split(',').map((x) => x.trim()).filter(Boolean)])];
      return { table: { head: ['Time zone', 'Local time', 'UTC offset'], rows: zones.map((z) => { try { const off = tzOffset(z, d); return [z.replace(/_/g, ' '), d.toLocaleString(undefined, { timeZone: z, weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }), `UTC${off >= 0 ? '+' : '−'}${String(Math.floor(Math.abs(off) / 60)).padStart(2, '0')}:${String(Math.abs(off) % 60).padStart(2, '0')}`]; } catch { return [z, 'Unknown zone', '']; } }) } }; },
  },
  'age-calculator': {
    fields: [{ k: 'b', type: 'date', label: 'Date of birth', def: '1990-06-15' }, { k: 'at', type: 'date', label: 'Age at', def: today() }],
    calc: (o) => { const b = D(o.b), t = D(o.at); if (b > t) throw new Error('Birth date is after the target date.');
      const [y, m, d] = ymd(b, t); const next = addMonths(b, 12 * (y + 1)); const days = daysBetween(b, t); const s = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
      return { big: ['Age', `${s(y, 'year')}, ${s(m, 'month')}, ${s(d, 'day')}`], rows: [['Total days', days.toLocaleString()], ['Total weeks', Math.floor(days / 7).toLocaleString()], ['Total months', (y * 12 + m).toLocaleString()], ['Next birthday', `${next.toDateString()} (in ${s(daysBetween(t, next), 'day')}, turning ${y + 1})`], ['Born on a', b.toLocaleDateString(undefined, { weekday: 'long' })]] }; },
  },
  'dpi-calculator': {
    fields: [{ k: 'w', type: 'number', label: 'Width (px)', def: 3000 }, { k: 'h', type: 'number', label: 'Height (px)', def: 2000 }, { k: 'dpi', type: 'number', label: 'Print DPI', def: 300 }],
    calc: (o) => { const w = n(o.w), h = n(o.h), d = n(o.dpi); need(w, h, d); return { rows: [['Print size (inches)', `${fmtNum(w / d, 2)} × ${fmtNum(h / d, 2)} in`], ['Print size (cm)', `${fmtNum((w / d) * 2.54, 2)} × ${fmtNum((h / d) * 2.54, 2)} cm`], ['Megapixels', fmtNum((w * h) / 1e6, 2)], ['Pixels needed for A4 at this DPI', `${Math.round(8.27 * d)} × ${Math.round(11.69 * d)} px`], ['Pixels needed for 4×6 in', `${6 * d} × ${4 * d} px`]] }; },
  },
  'resolution-calculator': {
    fields: [{ k: 'w', type: 'number', label: 'Width (px)', def: 2560 }, { k: 'h', type: 'number', label: 'Height (px)', def: 1440 }, { k: 'diag', type: 'number', label: 'Screen diagonal (inches)', def: 27 }],
    calc: (o) => { const w = n(o.w), h = n(o.h), dg = n(o.diag); need(w, h); const g = gcd(Math.round(w), Math.round(h)) || 1; const ppi = dg ? Math.hypot(w, h) / dg : NaN;
      return { rows: [['Aspect ratio', `${w / g}:${h / g}`], ['Megapixels', fmtNum((w * h) / 1e6, 2)], ['Total pixels', (w * h).toLocaleString()], ['Pixel density', Number.isFinite(ppi) ? `${fmtNum(ppi, 1)} PPI` : '—'], ['Dot pitch', Number.isFinite(ppi) ? `${fmtNum(25.4 / ppi, 3)} mm` : '—'], ['Physical size', Number.isFinite(ppi) ? `${fmtNum((w / ppi) * 2.54, 1)} × ${fmtNum((h / ppi) * 2.54, 1)} cm` : '—']] }; },
  },
  'number-base-converter': {
    fields: [{ k: 'v', label: 'Number', def: '255', mono: true }, { k: 'from', type: 'number', label: 'From base (2-36)', def: 10 }, { k: 'to', type: 'number', label: 'Also show base', def: 36 }],
    calc: (o) => { const b = +o.from; if (!(b >= 2 && b <= 36 && Number.isInteger(b))) throw new Error('Base must be a whole number from 2 to 36.'); const raw = o.v.trim().toLowerCase().replace(/[_\s,]/g, ''); const pre = { 16: '0x', 2: '0b', 8: '0o' }[b]; const s = pre ? raw.replace(new RegExp(`^(-?)${pre}`), '$1') : raw; const neg = s.startsWith('-'); if (!s || s === '-') throw new Error('Enter a number.');
      const digits = '0123456789abcdefghijklmnopqrstuvwxyz'; let x = 0n; for (const c of neg ? s.slice(1) : s) { const d = digits.indexOf(c); if (d < 0 || d >= b) throw new Error(`“${c}” isn’t a valid base-${b} digit.`); x = x * BigInt(b) + BigInt(d); }
      const f = (base) => (neg ? '-' : '') + x.toString(base);
      return { rows: [['Binary (2)', f(2)], ['Octal (8)', f(8)], ['Decimal (10)', f(10)], ['Hex (16)', f(16).toUpperCase()], ['Base 32', f(32)], ['Base 36', f(36)], o.to >= 2 && o.to <= 36 && Number.isInteger(+o.to) ? [`Base ${o.to}`, f(+o.to)] : null, ['Bits needed', x.toString(2).length]] }; },
  },
  'roman-numerals': {
    fields: [{ k: 'v', label: 'Number or Roman numeral', def: '2026' }],
    calc: (o) => { const s = o.v.trim().toUpperCase();
      if (/^\d+$/.test(s)) { let x = +s; if (x < 1 || x > 3999) throw new Error('Roman numerals cover 1-3999.'); let r = ''; for (const [v, c] of ROMAN) while (x >= v) { r += c; x -= v; } return { big: [`${s} in Roman numerals`, r] }; }
      if (!/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(s) || !s) throw new Error('Not a valid Roman numeral.');
      let x = 0, i = 0; for (const [v, c] of ROMAN) while (s.startsWith(c, i)) { x += v; i += c.length; } return { big: [`${s} =`, x] }; },
  },
  'number-to-words': {
    fields: [{ k: 'v', label: 'Number', def: '1234567.89' }, { k: 'style', type: 'select', label: 'Decimals', options: [['point', 'point eight nine'], ['fraction', '89/100']] }, { k: 'sys', type: 'select', label: 'Numbering', options: [['intl', 'Million, billion'], ['in', 'Lakh, crore']] }],
    calc: (o) => { const s = o.v.trim().replace(/,/g, ''); if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error('Enter a number.'); const [i, d] = s.split('.');
      let w = (o.sys === 'in' ? numberToWordsIN : numberToWords)(i); if (/^-0+$/.test(i) && d) w = `minus ${w}`; if (d) w += o.style === 'point' ? ` point ${[...d].map((c) => ONES[+c]).join(' ')}` : ` and ${d}/${10 ** d.length}`;
      return { big: ['In words', w], rows: [['Title Case', w.replace(/\b\w/g, (c) => c.toUpperCase())], ['UPPERCASE', w.toUpperCase()]] }; },
  },
  'amount-in-words': {
    fields: [{ k: 'v', type: 'number', label: 'Amount', def: 1250.5 }, { k: 'cur', type: 'select', label: 'Currency', options: [['USD', 'Dollars / cents'], ['EUR', 'Euros / cents'], ['GBP', 'Pounds / pence'], ['INR', 'Rupees / paise'], ['generic', 'Generic']] }],
    calc: (o) => { const v = n(o.v); need(v); const [maj, min] = { USD: ['dollars', 'cents'], EUR: ['euros', 'cents'], GBP: ['pounds', 'pence'], INR: ['rupees', 'paise'], generic: ['units', 'hundredths'] }[o.cur];
      if (Math.abs(v) > 9e13) throw new Error('Use amounts below 90 trillion.'); const hundredths = Math.round(+(Math.abs(v) * 100).toPrecision(15)), whole = Math.floor(hundredths / 100), frac = hundredths % 100;
      const say = o.cur === 'INR' ? numberToWordsIN : numberToWords;
      const w = `${v < 0 ? 'minus ' : ''}${say(whole)} ${whole === 1 ? maj.replace(/s$/, '').replace('pence', 'penny') : maj}${frac ? ` and ${say(frac)} ${frac === 1 ? min.replace(/s$/, '').replace('pence', 'penny').replace('paise', 'paisa') : min}` : ''} only`;
      return { big: ['Amount in words', w[0].toUpperCase() + w.slice(1)], rows: [['Cheque style', `${say(whole).replace(/\b\w/g, (c) => c.toUpperCase())} and ${String(frac).padStart(2, '0')}/100`]] }; },
  },
  'bmi-calculator': {
    fields: [{ k: 'u', type: 'select', label: 'Units', options: [['metric', 'Metric'], ['imp', 'Imperial']] }, { k: 'h', type: 'number', label: 'Height (cm, or inches)', def: 175 }, { k: 'w', type: 'number', label: 'Weight (kg, or lb)', def: 72 }],
    calc: (o) => { let h = n(o.h), w = n(o.w); need(h, w); if (o.u === 'imp') { h *= 2.54; w *= 0.45359237; } const m = h / 100; const b = w / (m * m);
      const cat = b < 18.5 ? 'Underweight' : b < 25 ? 'Healthy weight' : b < 30 ? 'Overweight' : 'Obesity';
      const lo = 18.5 * m * m, hi = 24.9 * m * m; const f = (kg) => (o.u === 'imp' ? `${fmtNum(kg / 0.45359237, 1)} lb` : `${fmtNum(kg, 1)} kg`);
      return { big: ['BMI', `${fmtNum(b, 1)} · ${cat}`], rows: [['Healthy weight for your height', `${f(lo)} – ${f(hi)}`], ['BMI Prime', fmtNum(b / 25, 2)]], note: 'BMI is a rough screening measure; it doesn’t account for muscle, age or body shape.' }; },
  },
  'calorie-calculator': {
    fields: [{ k: 'sex', type: 'select', label: 'Sex', options: [['m', 'Male'], ['f', 'Female']] }, { k: 'age', type: 'number', label: 'Age', def: 30 }, { k: 'h', type: 'number', label: 'Height (cm)', def: 175 }, { k: 'w', type: 'number', label: 'Weight (kg)', def: 72 },
      { k: 'act', type: 'select', label: 'Activity', options: [['1.2', 'Sedentary'], ['1.375', 'Light (1-3 days/wk)'], ['1.55', 'Moderate (3-5 days/wk)'], ['1.725', 'Active (6-7 days/wk)'], ['1.9', 'Very active']], dropdown: true }],
    calc: (o) => { const a = n(o.age), h = n(o.h), w = n(o.w); need(a, h, w); const bmr = 10 * w + 6.25 * h - 5 * a + (o.sex === 'm' ? 5 : -161); const t = bmr * +o.act;
      return { big: ['Maintenance', `${Math.round(t).toLocaleString()} kcal/day`], table: { head: ['Goal', 'Calories / day'], rows: [['Lose 0.5 kg/week', Math.round(t - 550)], ['Lose 0.25 kg/week', Math.round(t - 275)], ['Maintain', Math.round(t)], ['Gain 0.25 kg/week', Math.round(t + 275)], ['Gain 0.5 kg/week', Math.round(t + 550)]] }, rows: [['BMR (Mifflin-St Jeor)', `${Math.round(bmr)} kcal`]] }; },
  },
  'fuel-cost-calculator': {
    fields: [{ k: 'd', type: 'number', label: 'Distance', def: 420 }, { k: 'u', type: 'select', label: 'Units', options: [['metric', 'km, L/100km'], ['kml', 'km, km/L'], ['us', 'miles, MPG (US)'], ['uk', 'miles, MPG (UK)']] }, { k: 'e', type: 'number', label: 'Fuel economy', def: 7 }, { k: 'p', type: 'number', label: 'Price per litre / gallon', def: 1.85 }, { k: 'ppl', type: 'number', label: 'People sharing', def: 1 }, cur],
    calc: (o) => { const d = n(o.d), e = n(o.e), p = n(o.p); need(d, e, p); above0(d, 'Distance'); above0(e, 'Fuel economy'); const km = o.u === 'metric' || o.u === 'kml'; const fuel = o.u === 'metric' ? (d * e) / 100 : d / e; const cost = fuel * p;
      return { stats: [['Trip cost', M(cost, o.cur)], ['Fuel used', `${fmtNum(fuel, 2)} ${km ? 'L' : 'gal'}`], ['Per person', M(cost / Math.max(1, n(o.ppl) || 1), o.cur)], ['Cost per ' + (km ? 'km' : 'mile'), M(cost / d, o.cur)], ['Round trip', M(cost * 2, o.cur)]] }; },
  },
  'electricity-cost-calculator': {
    fields: [{ k: 'w', type: 'number', label: 'Power (watts)', def: 150 }, { k: 'h', type: 'number', label: 'Hours per day', def: 5 }, { k: 'p', type: 'number', label: 'Price per kWh', def: 0.28 }, cur],
    calc: (o) => { const kwh = (n(o.w) * n(o.h)) / 1000; need(kwh, n(o.p)); const c = kwh * n(o.p);
      return { table: { head: ['Period', 'Energy', 'Cost'], rows: [['Per hour', `${fmtNum(n(o.w) / 1000, 3)} kWh`, M((n(o.w) / 1000) * n(o.p), o.cur)], ['Per day', `${fmtNum(kwh, 3)} kWh`, M(c, o.cur)], ['Per month', `${fmtNum(kwh * 30.42, 2)} kWh`, M(c * 30.42, o.cur)], ['Per year', `${fmtNum(kwh * 365, 1)} kWh`, M(c * 365, o.cur)]] } }; },
  },
  'pace-calculator': {
    fields: [{ k: 'd', type: 'number', label: 'Distance', def: 10 }, { k: 'u', type: 'select', label: 'Unit', options: [['km', 'km'], ['mi', 'miles']] }, { k: 't', label: 'Time (h:mm:ss)', def: '0:52:30' }],
    calc: (o) => { const d = n(o.d), t = parseDuration(o.t); need(d); above0(d, 'Distance'); if (!(t > 0)) throw new Error('Enter a time like 52:30 or 1:45:00.'); const km = o.u === 'km' ? d : d * 1.609344; const mm = (x) => { const s = Math.round(x); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
      const riegel = (dist) => t * (dist / km) ** 1.06; const hms = (x) => { const s = Math.round(x); return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
      return { stats: [['Pace per km', mm(t / km)], ['Pace per mile', mm(t / (km / 1.609344))], ['Speed', `${fmtNum(km / (t / 3600), 2)} km/h`], ['Speed (mph)', `${fmtNum(km / 1.609344 / (t / 3600), 2)} mph`]], table: { title: 'Race predictions (Riegel)', head: ['Race', 'Predicted time'], rows: [['5K', hms(riegel(5))], ['10K', hms(riegel(10))], ['Half marathon', hms(riegel(21.0975))], ['Marathon', hms(riegel(42.195))]] } }; },
  },
  /* ---------- business ---------- */
  'profit-margin': {
    fields: [{ k: 'c', type: 'number', label: 'Cost', def: 60 }, { k: 'p', type: 'number', label: 'Selling price', def: 100 }, cur],
    calc: (o) => { const c = n(o.c), p = n(o.p); need(c, p); return { stats: [['Profit', M(p - c, o.cur)], ['Gross margin', pct((p - c) / p)], ['Markup', pct((p - c) / c)]] }; },
  },
  'markup-calculator': {
    fields: [{ k: 'c', type: 'number', label: 'Cost', def: 40 }, { k: 'm', type: 'number', label: 'Markup', def: 50, suffix: '%' }, { k: 'tm', type: 'number', label: 'Or target margin', suffix: '%' }, cur],
    calc: (o) => { const c = n(o.c); need(c); const byMarkup = c * (1 + (n(o.m) || 0) / 100); const byMargin = Number.isFinite(n(o.tm)) && n(o.tm) < 100 ? c / (1 - n(o.tm) / 100) : NaN;
      return { stats: [['Price with markup', M(byMarkup, o.cur)], ['Resulting margin', pct((byMarkup - c) / byMarkup)], ['Price for target margin', M(byMargin, o.cur)]] }; },
  },
  'break-even-calculator': {
    fields: [{ k: 'f', type: 'number', label: 'Fixed costs (per period)', def: 12000 }, { k: 'p', type: 'number', label: 'Price per unit', def: 49 }, { k: 'v', type: 'number', label: 'Variable cost per unit', def: 19 }, cur],
    calc: (o) => { const f = n(o.f), p = n(o.p), v = n(o.v); need(f, p, v); if (p <= v) throw new Error('Price must be higher than variable cost.'); const u = f / (p - v);
      return { stats: [['Break-even units', Math.ceil(u).toLocaleString()], ['Break-even revenue', M(u * p, o.cur)], ['Contribution margin / unit', M(p - v, o.cur)], ['Contribution ratio', pct((p - v) / p)]] }; },
  },
  'revenue-calculator': {
    fields: [{ k: 'u', type: 'number', label: 'Units sold per month', def: 500 }, { k: 'p', type: 'number', label: 'Price per unit', def: 29 }, { k: 'g', type: 'number', label: 'Monthly growth', def: 5, suffix: '%' }, { k: 'm', type: 'number', label: 'Months to project', def: 12 }, cur],
    calc: (o) => { const u = n(o.u), p = n(o.p), g = (n(o.g) || 0) / 100; need(u, p); let total = 0; const rows = [];
      for (let i = 0; i < Math.min(120, n(o.m) || 12); i++) { const r = u * p * (1 + g) ** i; total += r; rows.push([i + 1, Math.round(u * (1 + g) ** i).toLocaleString(), M(r, o.cur), M(total, o.cur)]); }
      return { stats: [['This month', M(u * p, o.cur)], ['Annual run-rate', M(u * p * 12, o.cur)], [`Total over ${rows.length} months`, M(total, o.cur)]], table: { head: ['Month', 'Units', 'Revenue', 'Cumulative'], rows } }; },
  },
  'commission-calculator': {
    fields: [{ k: 's', type: 'number', label: 'Sales', def: 85000 }, { k: 'r', type: 'number', label: 'Commission rate', def: 6, suffix: '%' }, { k: 'base', type: 'number', label: 'Base pay', def: 3000 }, { k: 'tiers', type: 'textarea', label: 'Tiers (optional: threshold rate%, one per line)', def: '', placeholder: '50000 8\n100000 10', rows: 3 }, cur],
    calc: (o) => { const s = n(o.s); need(s); let com;
      const tiers = o.tiers.split('\n').map(parseNumbers).filter((x) => x.length === 2).sort((a, b) => a[0] - b[0]);
      if (tiers.length) { const steps = [[0, n(o.r) || 0], ...tiers]; com = steps.reduce((acc, [t, r], i) => { const next = steps[i + 1]?.[0] ?? Infinity; return acc + Math.max(0, Math.min(s, next) - t) * r / 100; }, 0); }
      else com = s * (n(o.r) || 0) / 100;
      return { stats: [['Commission', M(com, o.cur)], ['Total earnings', M(com + (n(o.base) || 0), o.cur)], ['Effective rate', pct(com / s)]] }; },
  },
  'salary-calculator': {
    fields: [{ k: 'a', type: 'number', label: 'Amount', def: 65000 }, { k: 'per', type: 'select', label: 'Per', options: [['year', 'Year'], ['month', 'Month'], ['week', 'Week'], ['day', 'Day'], ['hour', 'Hour']], dropdown: true }, { k: 'h', type: 'number', label: 'Hours per week', def: 40 }, { k: 'w', type: 'number', label: 'Weeks per year', def: 52 }, cur],
    calc: (o) => { const a = n(o.a), h = n(o.h), w = n(o.w); need(a, h, w); const days = w * 5; const year = { year: a, month: a * 12, week: a * w, day: a * days, hour: a * h * w }[o.per];
      return { table: { head: ['Period', 'Pay'], rows: [['Yearly', M(year, o.cur)], ['Monthly', M(year / 12, o.cur)], ['Bi-weekly', M(year / (w / 2), o.cur)], ['Weekly', M(year / w, o.cur)], ['Daily', M(year / days, o.cur)], ['Hourly', M(year / (h * w), o.cur)]] }, note: 'Before tax and deductions.' }; },
  },
  'roi-calculator': {
    fields: [{ k: 'i', type: 'number', label: 'Amount invested', def: 10000 }, { k: 'r', type: 'number', label: 'Amount returned', def: 14500 }, { k: 'y', type: 'number', label: 'Years held', def: 3 }, cur],
    calc: (o) => { const i = n(o.i), r = n(o.r), y = n(o.y); need(i, r); return { stats: [['ROI', pct((r - i) / i)], ['Gain', M(r - i, o.cur)], ['Annualized ROI', y > 0 ? pct((r / i) ** (1 / y) - 1) : '—']] }; },
  },
  'roas-calculator': {
    fields: [{ k: 'rev', type: 'number', label: 'Revenue from ads', def: 25000 }, { k: 'spend', type: 'number', label: 'Ad spend', def: 5000 }, { k: 'margin', type: 'number', label: 'Gross margin', def: 40, suffix: '%' }, cur],
    calc: (o) => { const r = n(o.rev), s = n(o.spend), m = (Number.isFinite(n(o.margin)) ? n(o.margin) : 100) / 100; need(r, s); return { stats: [['ROAS', `${fmtNum(r / s, 2)}× (${pct(r / s, 0)})`], ['Profit after ads', M(r * m - s, o.cur)], ['Break-even ROAS', `${fmtNum(1 / m, 2)}×`]] }; },
  },
  'conversion-rate': {
    fields: [{ k: 'v', type: 'number', label: 'Visitors', def: 12500 }, { k: 'c', type: 'number', label: 'Conversions', def: 340 }, { k: 'target', type: 'number', label: 'Target rate', def: 3.5, suffix: '%' }],
    calc: (o) => { const v = n(o.v), c = n(o.c); need(v, c); return { stats: [['Conversion rate', pct(c / v)], ['Visitors per conversion', fmtNum(v / c, 1)], ...(Number.isFinite(n(o.target)) ? [[`Conversions at ${o.target}%`, Math.round((v * n(o.target)) / 100).toLocaleString()]] : [])] }; },
  },
  'ctr-calculator': {
    fields: [{ k: 'i', type: 'number', label: 'Impressions', def: 48000 }, { k: 'c', type: 'number', label: 'Clicks', def: 960 }],
    calc: (o) => { const i = n(o.i), c = n(o.c); need(i, c); return { big: ['CTR', pct(c / i)], rows: [['Impressions per click', fmtNum(i / c, 1)]] }; },
  },
  'cpm-calculator': {
    fields: [{ k: 'cost', type: 'number', label: 'Total cost', def: 750 }, { k: 'i', type: 'number', label: 'Impressions', def: 150000 }, cur],
    calc: (o) => { const c = n(o.cost), i = n(o.i); need(c, i); return { stats: [['CPM', M((c / i) * 1000, o.cur)], ['Cost per impression', M(c / i, o.cur)]] }; },
  },
  'cpc-calculator': {
    fields: [{ k: 'cost', type: 'number', label: 'Total cost', def: 750 }, { k: 'c', type: 'number', label: 'Clicks', def: 1200 }, { k: 'conv', type: 'number', label: 'Conversions (optional)', def: 45 }, cur],
    calc: (o) => { const c = n(o.cost), k = n(o.c); need(c, k); return { stats: [['CPC', M(c / k, o.cur)], ['Cost per conversion', n(o.conv) ? M(c / n(o.conv), o.cur) : '—'], ['Click → conversion', n(o.conv) ? pct(n(o.conv) / k) : '—']] }; },
  },
  'freelance-rate-calculator': {
    fields: [{ k: 'income', type: 'number', label: 'Desired take-home per year', def: 70000 }, { k: 'costs', type: 'number', label: 'Business costs per year', def: 8000 }, { k: 'tax', type: 'number', label: 'Tax rate', def: 28, suffix: '%' },
      { k: 'weeks', type: 'number', label: 'Working weeks', def: 46 }, { k: 'hours', type: 'number', label: 'Hours per week', def: 40 }, { k: 'bill', type: 'number', label: 'Billable share', def: 65, suffix: '%' }, cur],
    calc: (o) => { const gross = (n(o.income) / (1 - upTo(n(o.tax) || 0, 99, '%') / 100)) + (n(o.costs) || 0); const hours = n(o.weeks) * n(o.hours) * n(o.bill) / 100; need(gross, hours);
      return { stats: [['Hourly rate', M(gross / hours, o.cur)], ['Day rate (8h)', M((gross / hours) * 8, o.cur)], ['Revenue needed', M(gross, o.cur)], ['Billable hours / year', Math.round(hours).toLocaleString()]] }; },
  },
  /* ---------- design math ---------- */
  'px-to-rem': {
    fields: [{ k: 'v', label: 'Values (px or rem)', def: '12, 14, 16, 18, 24, 32, 48', wide: true }, { k: 'root', type: 'number', label: 'Root font size (px)', def: 16 }, { k: 'dir', type: 'select', label: 'Direction', options: [['p2r', 'px → rem'], ['r2p', 'rem → px']] }],
    calc: (o) => { const r = n(o.root) || 16; const v = parseNumbers(o.v);
      return { table: { head: o.dir === 'p2r' ? ['px', 'rem', 'em', 'CSS'] : ['rem', 'px', 'CSS', ''], rows: v.map((x) => (o.dir === 'p2r' ? [`${x}px`, `${+(x / r).toFixed(4)}rem`, `${+(x / r).toFixed(4)}em`, `font-size: ${+(x / r).toFixed(4)}rem;`] : [`${x}rem`, `${+(x * r).toFixed(2)}px`, `${+(x * r).toFixed(2)}px`, ''])) } }; },
  },
  'viewport-calculator': {
    fields: [{ k: 'w', type: 'number', label: 'Viewport width', def: 1440 }, { k: 'h', type: 'number', label: 'Viewport height', def: 900 }, { k: 'v', type: 'number', label: 'Value', def: 5 }, { k: 'px', type: 'number', label: 'Or px to convert', def: 72 }],
    calc: (o) => { const w = n(o.w), h = n(o.h), v = n(o.v), p = n(o.px); need(w, h); const mn = Math.min(w, h), mx = Math.max(w, h);
      return { rows: [[`${v}vw`, `${fmtNum((w * v) / 100, 2)}px`], [`${v}vh`, `${fmtNum((h * v) / 100, 2)}px`], [`${v}vmin`, `${fmtNum((mn * v) / 100, 2)}px`], [`${v}vmax`, `${fmtNum((mx * v) / 100, 2)}px`], Number.isFinite(p) ? [`${p}px`, `${fmtNum((p / w) * 100, 4)}vw · ${fmtNum((p / h) * 100, 4)}vh`] : null] }; },
  },
  'grid-calculator': {
    fields: [{ k: 'v', label: 'Sizes (px)', def: '13, 22, 37, 50, 103', wide: true }, { k: 'g', type: 'number', label: 'Grid unit', def: 8 }],
    calc: (o) => { const g = n(o.g) || 8; return { table: { head: ['Input', 'Round down', 'Nearest', 'Round up', 'Units'], rows: parseNumbers(o.v).map((x) => [x, Math.floor(x / g) * g, Math.round(x / g) * g, Math.ceil(x / g) * g, `${fmtNum(x / g, 2)}×`]) }, note: `Scale: ${Array.from({ length: 12 }, (_, i) => (i + 1) * g).join(', ')}` }; },
  },
  'golden-ratio': {
    fields: [{ k: 'v', type: 'number', label: 'Size', def: 960 }, { k: 'base', type: 'number', label: 'Base font size for type scale', def: 16 }],
    calc: (o) => { const v = n(o.v), b = n(o.base) || 16, φ = (1 + Math.sqrt(5)) / 2; need(v);
      return { rows: [['Larger part (a)', fmtNum(v / φ, 2)], ['Smaller part (b)', fmtNum(v - v / φ, 2)], ['Extended (v × φ)', fmtNum(v * φ, 2)], ['φ', φ.toFixed(10)]], table: { title: 'Golden type scale', head: ['Step', 'px', 'rem'], rows: [-2, -1, 0, 1, 2, 3, 4, 5].map((s) => [s, fmtNum(b * φ ** s, 2), `${fmtNum((b * φ ** s) / 16, 3)}rem`]) } }; },
  },
  'spacing-calculator': {
    fields: [{ k: 'base', type: 'number', label: 'Base unit (px)', def: 4 }, { k: 'steps', type: 'number', label: 'Steps', def: 12 }, { k: 'root', type: 'number', label: 'Root font size', def: 16 }, { k: 'prefix', label: 'Token prefix', def: '--space' }],
    calc: (o) => { const b = n(o.base) || 4, r = n(o.root) || 16; const scale = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64].slice(0, Math.max(2, n(o.steps) || 12));
      return { table: { head: ['Token', 'px', 'rem'], rows: scale.map((s) => [`${o.prefix}-${s}`, `${s * b}px`, `${+((s * b) / r).toFixed(4)}rem`]) }, text: `:root {\n${scale.map((s) => `  ${o.prefix}-${s}: ${+((s * b) / r).toFixed(4)}rem; /* ${s * b}px */`).join('\n')}\n}`, label: 'CSS custom properties' }; },
  },
  'clamp-generator': {
    fields: [{ k: 'min', type: 'number', label: 'Min size (px)', def: 18 }, { k: 'max', type: 'number', label: 'Max size (px)', def: 32 }, { k: 'vmin', type: 'number', label: 'Min viewport (px)', def: 375 }, { k: 'vmax', type: 'number', label: 'Max viewport (px)', def: 1440 }, { k: 'root', type: 'number', label: 'Root font size', def: 16 }, { k: 'prop', label: 'Property', def: 'font-size' }],
    calc: (o) => { const [a, b, va, vb, r] = [o.min, o.max, o.vmin, o.vmax, o.root].map(n); need(a, b, va, vb, r); if (vb <= va) throw new Error('Max viewport must be larger.'); above0(r, 'The root font size'); const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
      const slope = (b - a) / (vb - va), inter = a - slope * va; const css = `clamp(${+(lo / r).toFixed(4)}rem, ${+(inter / r).toFixed(4)}rem + ${+(slope * 100).toFixed(4)}vw, ${+(hi / r).toFixed(4)}rem)`;
      return { big: [o.prop, `${o.prop}: ${css};`], table: { head: ['Viewport', 'Size'], rows: [...new Set([320, va, 768, 1024, vb, 1920])].sort((x, y) => x - y).map((w) => [`${w}px`, `${fmtNum(Math.min(hi, Math.max(lo, inter + slope * w)), 2)}px`]) } }; },
  },
  'responsive-font-calculator': {
    fields: [{ k: 'min', type: 'number', label: 'Font size on mobile (px)', def: 16 }, { k: 'max', type: 'number', label: 'Font size on desktop (px)', def: 20 }, { k: 'vmin', type: 'number', label: 'Mobile width', def: 360 }, { k: 'vmax', type: 'number', label: 'Desktop width', def: 1280 }],
    calc: (o) => { const [a, b, va, vb] = [o.min, o.max, o.vmin, o.vmax].map(n); need(a, b, va, vb); above0(va, 'Mobile width'); if (vb <= va) throw new Error('Desktop width must be larger than mobile width.'); const slope = (b - a) / (vb - va), inter = a - slope * va;
      return { big: ['CSS', `font-size: clamp(${Math.min(a, b) / 16}rem, ${+(inter / 16).toFixed(4)}rem + ${+(slope * 100).toFixed(4)}vw, ${Math.max(a, b) / 16}rem);`], rows: [['Pure vw (no clamp)', `${+((a / va) * 100).toFixed(3)}vw`], ['Line height suggestion', fmtNum(1.6 - (b - 14) * 0.012, 2)]] }; },
  },
  'type-scale': {
    fields: [{ k: 'base', type: 'number', label: 'Base size (px)', def: 16 }, { k: 'ratio', type: 'select', label: 'Scale ratio', options: [['1.067', 'Minor second 1.067'], ['1.125', 'Major second 1.125'], ['1.2', 'Minor third 1.2'], ['1.25', 'Major third 1.25'], ['1.333', 'Perfect fourth 1.333'], ['1.414', 'Augmented fourth 1.414'], ['1.5', 'Perfect fifth 1.5'], ['1.618', 'Golden ratio 1.618']], def: '1.25', dropdown: true }, { k: 'prefix', label: 'Token prefix', def: '--text' }],
    calc: (o) => { const b = n(o.base) || 16, r = +o.ratio; const names = ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl']; const steps = [-2, -1, 0, 1, 2, 3, 4, 5, 6];
      return { html: steps.map((s, i) => `<div style="font-size:${b * r ** s}px;line-height:1.2;margin:6px 0;font-weight:${s > 1 ? 800 : 500}">${names[i]} · ${fmtNum(b * r ** s, 2)}px — The quick brown fox</div>`).join(''),
        text: `:root {\n${steps.map((s, i) => `  ${o.prefix}-${names[i]}: ${+((b * r ** s) / 16).toFixed(4)}rem;`).join('\n')}\n}`, label: 'CSS' }; },
  },
};
