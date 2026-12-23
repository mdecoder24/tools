// Safe math expression evaluator (no eval). Recursive-descent parser with implicit multiplication.
// Supports + − × ÷ ^ %, postfix !, functions, constants, ans, variables, degrees/radians.

const FACT_CACHE = [1];
export function factorial(n) {
  if (!Number.isFinite(n) || n < 0) return NaN;
  if (Number.isInteger(n)) { if (n > 170) return Infinity; for (let i = FACT_CACHE.length; i <= n; i++) FACT_CACHE[i] = FACT_CACHE[i - 1] * i; return FACT_CACHE[n]; }
  return gamma(n + 1);
}
function gamma(z) { // Lanczos
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  z -= 1; let x = c[0]; for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
  const t = z + g + 0.5; return Math.sqrt(2 * Math.PI) * t ** (z + 0.5) * Math.exp(-t) * x;
}
const nCr = (n, r) => { if (r < 0 || r > n || !Number.isInteger(n) || !Number.isInteger(r)) return NaN; r = Math.min(r, n - r); let v = 1; for (let i = 1; i <= r; i++) v = (v * (n - r + i)) / i; return Math.round(v); };
const nPr = (n, r) => { if (r < 0 || r > n || !Number.isInteger(n) || !Number.isInteger(r)) return NaN; let v = 1; for (let i = 0; i < r; i++) v *= n - i; return v; };
const gcd = (a, b) => { a = Math.abs(Math.round(a)); b = Math.abs(Math.round(b)); while (b) [a, b] = [b, a % b]; return a; };

export function makeEnv({ angle = 'deg', ans = 0, vars = {} } = {}) {
  const toR = (x) => (angle === 'deg' ? (x * Math.PI) / 180 : angle === 'grad' ? (x * Math.PI) / 200 : x);
  const fromR = (x) => (angle === 'deg' ? (x * 180) / Math.PI : angle === 'grad' ? (x * 200) / Math.PI : x);
  const clean = (v) => (Math.abs(v) < 1e-15 ? 0 : v);
  return {
    consts: { pi: Math.PI, 'π': Math.PI, e: Math.E, tau: 2 * Math.PI, phi: (1 + Math.sqrt(5)) / 2, ans, inf: Infinity, ...vars },
    fns: {
      sin: (x) => clean(Math.sin(toR(x))), cos: (x) => clean(Math.cos(toR(x))), tan: (x) => { const r = toR(x); return Math.abs(Math.cos(r)) < 1e-15 ? NaN : clean(Math.tan(r)); },
      asin: (x) => fromR(Math.asin(x)), acos: (x) => fromR(Math.acos(x)), atan: (x) => fromR(Math.atan(x)), atan2: (y, x) => fromR(Math.atan2(y, x)),
      sec: (x) => 1 / Math.cos(toR(x)), csc: (x) => 1 / Math.sin(toR(x)), cot: (x) => 1 / Math.tan(toR(x)),
      sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
      ln: Math.log, log: (x, b) => (b === undefined ? Math.log10(x) : Math.log(x) / Math.log(b)), log10: Math.log10, log2: Math.log2, exp: Math.exp,
      sqrt: Math.sqrt, '√': Math.sqrt, cbrt: Math.cbrt, root: (x, n) => (x < 0 && n % 2 === 1 ? -((-x) ** (1 / n)) : x ** (1 / n)),
      abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d, trunc: Math.trunc, sign: Math.sign,
      min: Math.min, max: Math.max, mod: (a, b) => ((a % b) + b) % b, gcd, lcm: (a, b) => Math.abs(a * b) / gcd(a, b),
      fact: factorial, gamma, nCr, nPr, C: nCr, P: nPr, hypot: Math.hypot, rand: () => Math.random(),
      deg: (x) => (x * 180) / Math.PI, rad: (x) => (x * Math.PI) / 180,
    },
  };
}

export function evaluate(src, env = makeEnv()) {
  const s = String(src).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\*\*/g, '^');
  let i = 0;
  const peek = () => { while (s[i] === ' ') i++; return s[i]; };
  const fail = (m) => { throw new Error(m); };
  const expr = () => { let v = term(); for (;;) { const c = peek(); if (c === '+') { i++; v += term(); } else if (c === '-') { i++; v -= term(); } else return v; } };
  const term = () => {
    let v = unary();
    for (;;) {
      const c = peek();
      if (c === '*') { i++; v *= unary(); } else if (c === '/') { i++; const d = unary(); v /= d; }
      else if (c && (/[(a-zA-Zπ√]/.test(c) || (/[\d.]/.test(c) && s[i - 1] !== ' '))) v *= unary(); // implicit multiplication: 2pi, 3(4), (2)(3)
      else return v;
    }
  };
  const unary = () => { const c = peek(); if (c === '-') { i++; return -unary(); } if (c === '+') { i++; return unary(); } return power(); };
  const power = () => { const b = postfix(); if (peek() === '^') { i++; return b ** unary(); } return b; };
  const postfix = () => {
    let v = atom();
    for (;;) {
      const c = peek();
      if (c === '!') { i++; v = factorial(v); } else if (c === '%') { i++; v /= 100; } else if (c === '²') { i++; v **= 2; } else if (c === '³') { i++; v **= 3; }
      else return v;
    }
  };
  const atom = () => {
    const c = peek();
    if (c === '(') { i++; const v = expr(); if (peek() !== ')') fail('Missing )'); i++; return v; }
    if (c === '|') { i++; const v = expr(); if (peek() !== '|') fail('Missing |'); i++; return Math.abs(v); }
    const num = s.slice(i).match(/^(0x[0-9a-f]+|0b[01]+|0o[0-7]+|(\d+\.?\d*|\.\d+)(e[+-]?\d+)?)/i);
    if (num) { i += num[0].length; return /^0[xbo]/i.test(num[0]) ? Number(num[0]) : parseFloat(num[0]); }
    const id = s.slice(i).match(/^([a-zA-Z_][a-zA-Z_0-9]*|π|√)/);
    if (id) {
      let name = id[1]; i += name.length;
      if (peek() === '(' && env.fns[name]) {
        i++; const args = []; if (peek() !== ')') { args.push(expr()); while (peek() === ',' || peek() === ';') { i++; args.push(expr()); } }
        if (peek() !== ')') fail('Missing )'); i++; return env.fns[name](...args);
      }
      if (name === '√' || (env.fns[name] && !(name in env.consts))) { return env.fns[name](power()); } // sqrt 9, sin 30
      if (name in env.consts) return env.consts[name];
      // split juxtaposed constants like "pie" → pi*e is ambiguous; only try known prefixes
      for (const k of Object.keys(env.consts).sort((a, b) => b.length - a.length)) if (name.startsWith(k) && k.length < name.length) { i -= name.length - k.length; return env.consts[k]; }
      fail(`Unknown name “${name}”`);
    }
    fail(c == null ? 'Incomplete expression' : `Unexpected “${c}”`);
    return NaN;
  };
  if (!s.trim()) return NaN;
  const v = expr(); if (peek() != null) fail(`Unexpected “${peek()}”`);
  return v;
}

export function fmtResult(v, { sig = 12 } = {}) {
  if (typeof v !== 'number') return String(v);
  if (Number.isNaN(v)) return 'Not a number';
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
  if (Number.isInteger(v) && Math.abs(v) < 1e21) return v.toLocaleString('en-US', { useGrouping: false });
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e15 || a < 1e-9)) return v.toExponential(sig - 3).replace(/\.?0+e/, 'e');
  return String(parseFloat(v.toPrecision(sig)));
}
