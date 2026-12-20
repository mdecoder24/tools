// TeX math → MathML (a practical subset: fractions, roots, scripts, big operators, matrices, accents, fonts, delimiters).
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', varpi: 'ϖ', rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω' };
const OPS = { pm: '±', mp: '∓', times: '×', div: '÷', cdot: '⋅', ast: '∗', star: '⋆', circ: '∘', bullet: '∙', oplus: '⊕', ominus: '⊖', otimes: '⊗', odot: '⊙', cap: '∩', cup: '∪', wedge: '∧', land: '∧', vee: '∨', lor: '∨', setminus: '∖', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', equiv: '≡', sim: '∼', simeq: '≃', cong: '≅', propto: '∝', ll: '≪', gg: '≫', prec: '≺', succ: '≻', in: '∈', notin: '∉', ni: '∋', subset: '⊂', supset: '⊃', subseteq: '⊆', supseteq: '⊇', perp: '⊥', parallel: '∥', mid: '∣', to: '→', rightarrow: '→', leftarrow: '←', gets: '←', leftrightarrow: '↔', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', implies: '⟹', iff: '⟺', mapsto: '↦', uparrow: '↑', downarrow: '↓', longrightarrow: '⟶', longleftarrow: '⟵', hookrightarrow: '↪', colon: ':', vdots: '⋮', cdots: '⋯', ldots: '…', dots: '…', ddots: '⋱', forall: '∀', exists: '∃', nexists: '∄', neg: '¬', lnot: '¬', partial: '∂', nabla: '∇', infty: '∞', emptyset: '∅', varnothing: '∅', angle: '∠', triangle: '△', square: '□', prime: '′', degree: '°', hbar: 'ℏ', ell: 'ℓ', Re: 'ℜ', Im: 'ℑ', aleph: 'ℵ', wp: '℘', top: '⊤', bot: '⊥', vdash: '⊢', models: '⊨', therefore: '∴', because: '∵', langle: '⟨', rangle: '⟩', lceil: '⌈', rceil: '⌉', lfloor: '⌊', rfloor: '⌋', lvert: '|', rvert: '|', vert: '|', Vert: '‖', lbrace: '{', rbrace: '}', backslash: '\\', '|': '‖', '{': '{', '}': '}', '%': '%', '$': '$', '#': '#', '&': '&', _: '_', dagger: '†', checkmark: '✓', heartsuit: '♡', clubsuit: '♣' };
const BIG = { sum: '∑', prod: '∏', coprod: '∐', int: '∫', iint: '∬', iiint: '∭', oint: '∮', bigcup: '⋃', bigcap: '⋂', bigoplus: '⨁', bigotimes: '⨂', bigvee: '⋁', bigwedge: '⋀' };
const FUNCS = ['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'coth', 'log', 'ln', 'lg', 'exp', 'det', 'dim', 'ker', 'deg', 'gcd', 'hom', 'arg', 'Pr'];
const LIMFUNCS = ['lim', 'liminf', 'limsup', 'max', 'min', 'sup', 'inf', 'argmax', 'argmin'];
const ACCENTS = { hat: '^', widehat: '^', bar: '¯', overline: '¯', vec: '→', overrightarrow: '→', dot: '˙', ddot: '¨', tilde: '~', widetilde: '~', check: 'ˇ', breve: '˘', acute: '´', grave: '`' };
const FONTS = { mathbb: 'double-struck', mathbf: 'bold', boldsymbol: 'bold-italic', bm: 'bold-italic', mathit: 'italic', mathrm: 'normal', mathsf: 'sans-serif', mathtt: 'monospace', mathcal: 'script', mathscr: 'script', mathfrak: 'fraktur', operatorname: 'normal', textbf: 'bold', textit: 'italic', textrm: 'normal' };
const SPACES = { ',': '0.1667em', ':': '0.2222em', ';': '0.2778em', '!': '-0.1667em', quad: '1em', qquad: '2em', ' ': '0.25em', enspace: '0.5em' };
const ENV_DELIM = { pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['{', '}'], vmatrix: ['|', '|'], Vmatrix: ['‖', '‖'], matrix: null, smallmatrix: null, cases: ['{', ''], aligned: null, align: null, 'align*': null, gathered: null, array: null, split: null };

function tokenize(src) {
  const t = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '\\') { const m = src.slice(i + 1).match(/^([A-Za-z]+\*?|.)/); if (!m) { i++; continue; } t.push({ k: 'cmd', v: m[1] }); i += 1 + m[1].length; if (/^[A-Za-z]/.test(m[1])) while (src[i] === ' ') i++; }
    else if (/\s/.test(c)) i++;
    else if (c === '%') { while (i < src.length && src[i] !== '\n') i++; }
    else if (/[0-9]/.test(c)) { const m = src.slice(i).match(/^[0-9]+(\.[0-9]+)?/); t.push({ k: 'num', v: m[0] }); i += m[0].length; }
    else { t.push({ k: 'ch', v: c }); i++; }
  }
  return t;
}

export function texToMathML(src, display = false) {
  const toks = tokenize(src); let p = 0; const warn = new Set();
  const peek = () => toks[p];
  const isCh = (v) => peek()?.k === 'ch' && peek().v === v;
  const isCmd = (v) => peek()?.k === 'cmd' && peek().v === v;
  const group = () => { if (isCh('{')) { p++; const r = list(['}']); p++; return r; } return atom(); };
  const rawGroup = () => { if (!isCh('{')) { const t = toks[p++]; return t ? t.v : ''; } p++; let d = 1, s = ''; while (p < toks.length) { const t = toks[p++]; if (t.k === 'ch' && t.v === '{') d++; if (t.k === 'ch' && t.v === '}' && !--d) break; s += t.k === 'cmd' ? `\\${t.v}${/^[A-Za-z]/.test(t.v) ? ' ' : ''}` : t.v; } return s; };
  const textGroup = () => { // keep spaces: re-read from source is hard, so join tokens with best-effort spacing
    if (!isCh('{')) return esc(toks[p++]?.v ?? ''); p++; let d = 1, s = ''; while (p < toks.length) { const t = toks[p++]; if (t.k === 'ch' && t.v === '{') { d++; continue; } if (t.k === 'ch' && t.v === '}') { if (!--d) break; continue; } s += t.k === 'cmd' ? (OPS[t.v] ?? GREEK[t.v] ?? (t.v === ' ' ? ' ' : '')) : t.v; } return esc(s);
  };
  const delim = () => { const t = toks[p++]; if (!t) return ''; if (t.k === 'ch') return t.v === '.' ? '' : t.v; return OPS[t.v] ?? { lbrace: '{', rbrace: '}', '{': '{', '}': '}', '|': '‖' }[t.v] ?? ''; };
  const mo = (v, attrs = '') => `<mo${attrs}>${esc(v)}</mo>`;
  function env(name) {
    const delims = ENV_DELIM[name]; if (name === 'array') rawGroup();
    const rows = [[[]]];
    while (p < toks.length && !(isCmd('end'))) {
      if (isCh('&')) { p++; rows.at(-1).push([]); continue; }
      if (isCmd('\\')) { p++; if (isCh('[')) { while (p < toks.length && !isCh(']')) p++; p++; } rows.push([[]]); continue; }
      if (isCmd('hline')) { p++; continue; }
      rows.at(-1).at(-1).push(item());
    }
    p++; rawGroup();
    if (rows.length > 1 && rows.at(-1).length === 1 && !rows.at(-1)[0].length) rows.pop();
    const al = /align|aligned|split/.test(name);
    const table = `<mtable${al ? ' columnalign="right left right left" columnspacing="0 1em"' : name === 'cases' ? ' columnalign="left left"' : ''}${name === 'smallmatrix' ? ' displaystyle="false"' : ''}>${rows.map((r) => `<mtr>${r.map((c) => `<mtd>${c.join('')}</mtd>`).join('')}</mtr>`).join('')}</mtable>`;
    if (!delims) return `<mrow>${table}</mrow>`;
    return `<mrow>${delims[0] ? mo(delims[0], ' stretchy="true"') : ''}${table}${delims[1] ? mo(delims[1], ' stretchy="true"') : ''}</mrow>`;
  }
  function atom() {
    const t = toks[p++]; if (!t) return '';
    if (t.k === 'num') return `<mn>${t.v}</mn>`;
    if (t.k === 'ch') {
      if (t.v === '{') { const r = list(['}']); p++; return `<mrow>${r.join('')}</mrow>`; }
      if (/[A-Za-z]/.test(t.v)) return `<mi>${t.v}</mi>`;
      if (t.v === "'") return mo('′');
      if (t.v === '~') return '<mspace width="0.33em"/>';
      if (t.v === '-') return mo('−');
      if ('()[]|'.includes(t.v)) return mo(t.v, ' stretchy="false"');
      return mo(t.v);
    }
    const c = t.v;
    if (GREEK[c]) return `<mi${/^[A-Z]/.test(c) ? ' mathvariant="normal"' : ''}>${GREEK[c]}</mi>`;
    if (BIG[c]) return `<mo largeop="${display}" movablelimits="${c.includes('int') ? 'false' : 'true'}">${BIG[c]}</mo>`;
    if (OPS[c]) return mo(OPS[c]);
    if (FUNCS.includes(c)) return `<mi>${c}</mi><mo>&#x2061;</mo>${/^[({[|]$/.test(peek()?.v ?? '') || peek()?.v === 'left' || isCh('^') || isCh('_') ? '' : '<mspace width="0.1667em"/>'}`;
    if (LIMFUNCS.includes(c)) return `<mo movablelimits="true" form="prefix">${c.replace('arg', 'arg ')}</mo>`;
    if (SPACES[c]) return `<mspace width="${SPACES[c]}"/>`;
    switch (c) {
      case 'frac': case 'dfrac': case 'tfrac': { const a = group(), b = group(); return `<mfrac${c === 'dfrac' ? ' displaystyle="true"' : ''}><mrow>${a}</mrow><mrow>${b}</mrow></mfrac>`; }
      case 'binom': case 'tbinom': case 'dbinom': { const a = group(), b = group(); return `<mrow>${mo('(')}<mfrac linethickness="0"><mrow>${a}</mrow><mrow>${b}</mrow></mfrac>${mo(')')}</mrow>`; }
      case 'sqrt': { if (isCh('[')) { p++; const n = list([']']); p++; const b = group(); return `<mroot><mrow>${b}</mrow><mrow>${n.join('')}</mrow></mroot>`; } return `<msqrt>${group()}</msqrt>`; }
      case 'left': { const l = delim(); const inner = list([], ['right']); p++; const r = delim(); return `<mrow>${l ? mo(l, ' fence="true" stretchy="true"') : ''}${inner.join('')}${r ? mo(r, ' fence="true" stretchy="true"') : ''}</mrow>`; }
      case 'big': case 'Big': case 'bigg': case 'Bigg': case 'bigl': case 'bigr': case 'Bigl': case 'Bigr': case 'biggl': case 'biggr': { const d = delim(); const sz = { big: '1.2em', Big: '1.6em', bigg: '2.1em', Bigg: '2.6em' }[c.replace(/[lr]$/, '')]; return `<mo minsize="${sz}" maxsize="${sz}" stretchy="true">${esc(d)}</mo>`; }
      case 'text': case 'textrm': case 'mbox': case 'textnormal': return `<mtext>${textGroup()}</mtext>`;
      case 'textbf': return `<mtext mathvariant="bold">${textGroup()}</mtext>`;
      case 'textit': case 'emph': return `<mtext mathvariant="italic">${textGroup()}</mtext>`;
      case 'operatorname': case 'operatorname*': return `<mi mathvariant="normal">${textGroup()}</mi><mo>&#x2061;</mo>`;
      case 'overbrace': case 'underbrace': { const b = group(); return c === 'overbrace' ? `<mover><mrow>${b}</mrow>${mo('⏞', ' stretchy="true"')}</mover>` : `<munder><mrow>${b}</mrow>${mo('⏟', ' stretchy="true"')}</munder>`; }
      case 'underline': return `<munder><mrow>${group()}</mrow>${mo('_', ' stretchy="true"')}</munder>`;
      case 'stackrel': case 'overset': { const a = group(), b = group(); return `<mover><mrow>${b}</mrow><mrow>${a}</mrow></mover>`; }
      case 'underset': { const a = group(), b = group(); return `<munder><mrow>${b}</mrow><mrow>${a}</mrow></munder>`; }
      case 'not': { const n = atom(); return n.replace(/<mo>(.*?)<\/mo>/, (_, x) => `<mo>${x}&#x338;</mo>`); }
      case 'begin': { const name = rawGroup(); if (!(name in ENV_DELIM)) warn.add(`\\begin{${name}}`); return env(name); }
      case 'displaystyle': return `<mstyle displaystyle="true">${list(['}'], ['right', 'end', '\\']).join('')}</mstyle>`;
      case 'color': case 'textcolor': { const col = rawGroup().replace(/[^#\w]/g, ''); return `<mstyle mathcolor="${col}">${group()}</mstyle>`; }
      case 'boxed': return `<menclose notation="box"><mrow>${group()}</mrow></menclose>`;
      case 'cancel': return `<menclose notation="updiagonalstrike"><mrow>${group()}</mrow></menclose>`;
      case 'pmod': return `<mspace width="0.5em"/>${mo('(')}<mi mathvariant="normal">mod</mi><mspace width="0.3em"/>${group()}${mo(')')}`;
      case 'bmod': case 'mod': return `<mspace width="0.3em"/><mi mathvariant="normal">mod</mi><mspace width="0.3em"/>`;
      case 'limits': case 'nolimits': case 'nonumber': case 'notag': case 'label': if (c === 'label') rawGroup(); return '';
      case 'tag': return `<mspace width="2em"/><mtext>(${textGroup()})</mtext>`;
      case '\\': return '<mspace linebreak="newline"/>';
      default:
        if (ACCENTS[c]) { const b = group(); return `<mover accent="true"><mrow>${b}</mrow>${mo(ACCENTS[c], /wide|over/.test(c) ? ' stretchy="true"' : ' stretchy="false"')}</mover>`; }
        if (FONTS[c]) { const g = group(); return `<mstyle mathvariant="${FONTS[c]}">${g.replace(/<mi>/g, `<mi mathvariant="${FONTS[c]}">`)}</mstyle>`; }
        warn.add(`\\${c}`); return `<mtext mathcolor="#c00">\\${esc(c)}</mtext>`;
    }
  }
  function item() {
    let base = atom();
    for (;;) {
      if (isCh('^') || isCh('_')) {
        let sub = null, sup = null;
        while (isCh('^') || isCh('_')) { const ch = toks[p++].v; const g = group(); if (ch === '^') sup = g; else sub = g; }
        const under = /movablelimits="true"/.test(base) || /^<mo movablelimits/.test(base);
        const b = base.includes('<mo>&#x2061;</mo>') ? base.replace('<mo>&#x2061;</mo>', '') : base; const fa = b !== base ? '<mo>&#x2061;</mo>' : '';
        if (under) base = sub && sup ? `<munderover>${b}<mrow>${sub}</mrow><mrow>${sup}</mrow></munderover>` : sub ? `<munder>${b}<mrow>${sub}</mrow></munder>` : `<mover>${b}<mrow>${sup}</mrow></mover>`;
        else base = (sub && sup ? `<msubsup><mrow>${b}</mrow><mrow>${sub}</mrow><mrow>${sup}</mrow></msubsup>` : sub ? `<msub><mrow>${b}</mrow><mrow>${sub}</mrow></msub>` : `<msup><mrow>${b}</mrow><mrow>${sup}</mrow></msup>`) + fa;
        continue;
      }
      if (isCh("'")) { p++; base = `<msup><mrow>${base}</mrow><mo>′</mo></msup>`; continue; }
      return base;
    }
  }
  function list(endChars, endCmds = []) { const out = []; while (p < toks.length) { const t = peek(); if (t.k === 'ch' && endChars.includes(t.v)) break; if (t.k === 'cmd' && endCmds.includes(t.v)) break; if (t.k === 'ch' && t.v === '}') { p++; continue; } out.push(item()); } return out; }
  const body = list([]).join('');
  return { html: `<math xmlns="http://www.w3.org/1998/Math/MathML"${display ? ' display="block"' : ''}><mrow>${body}</mrow></math>`, warnings: [...warn] };
}
