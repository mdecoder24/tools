// LaTeX Editor: a built-in LaTeX subset (article-style documents + math via native MathML) rendered live; PDF via the browser's print engine.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Printer, FileText, Upload } from 'lucide-react';
import { downloadBlob } from '../lib/util.js';
import { texToMathML } from '../lib/texmath.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SAMPLE = String.raw`\documentclass{article}
\title{A Short Note on Series}
\author{Ada Example}
\date{\today}

\begin{document}
\maketitle

\begin{abstract}
We collect a few classical results and show how \LaTeX{} typesets them, all inside your browser.
\end{abstract}

\section{Introduction}
The \textbf{Basel problem} asks for the value of $\sum_{n=1}^{\infty} \frac{1}{n^2}$.
Euler showed\footnote{In 1734, to the surprise of his contemporaries.} that
\begin{equation}\label{eq:basel}
  \sum_{n=1}^{\infty} \frac{1}{n^2} = \frac{\pi^2}{6}.
\end{equation}
Equation~\eqref{eq:basel} is one of the most \emph{celebrated} identities in analysis.

\subsection{Other results}
\begin{itemize}
  \item The Gaussian integral: $\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}$.
  \item Euler's identity: $e^{i\pi} + 1 = 0$.
  \item The quadratic formula $x = \frac{-b \pm \sqrt{b^2-4ac}}{2a}$.
\end{itemize}

\section{Linear algebra}
For $A = \begin{pmatrix} a & b \\ c & d \end{pmatrix}$ we have
\[ \det A = ad - bc, \qquad A^{-1} = \frac{1}{\det A}\begin{bmatrix} d & -b \\ -c & a \end{bmatrix}. \]

\begin{align}
  f(x) &= (x+1)^2 \\
       &= x^2 + 2x + 1
\end{align}

\section{A table}
\begin{center}
\begin{tabular}{|l|c|r|}
\hline
Series & Converges & Sum \\
\hline
$\sum 1/n$ & no & $\infty$ \\
$\sum 1/n^2$ & yes & $\pi^2/6$ \\
$\sum 1/2^n$ & yes & $1$ \\
\hline
\end{tabular}
\end{center}

Piecewise functions use \texttt{cases}:
$$ |x| = \begin{cases} x & \text{if } x \ge 0 \\ -x & \text{otherwise} \end{cases} $$

\end{document}`;

const MACROS0 = { LaTeX: '<span class="tex">L<sup>a</sup>T<sub>e</sub>X</span>', TeX: '<span class="tex">T<sub>e</sub>X</span>', today: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }), ldots: '…', dots: '…', textbackslash: '\\', S: '§', P: '¶', copyright: '©', dag: '†', ddag: '‡', pounds: '£', euro: '€', textendash: '–', textemdash: '—', quad: '&emsp;', qquad: '&emsp;&emsp;', noindent: '', centering: '', par: '<br><br>', newline: '<br>', linebreak: '<br>', smallskip: '<div style="height:.5em"></div>', medskip: '<div style="height:1em"></div>', bigskip: '<div style="height:1.6em"></div>', hfill: '<span style="display:inline-block;flex:1"></span>', vfill: '', clearpage: '<div class="pb"></div>', newpage: '<div class="pb"></div>', pagebreak: '<div class="pb"></div>', maketitle: '\u0001MAKETITLE\u0001', tableofcontents: '\u0001TOC\u0001', item: '' };
const IGNORE_ARG = new Set(['usepackage', 'documentclass', 'pagestyle', 'thispagestyle', 'bibliographystyle', 'setlength', 'setcounter', 'geometry', 'hypersetup', 'graphicspath', 'vspace', 'vspace*', 'hspace', 'hspace*', 'addtolength', 'pagenumbering', 'definecolor']);
const STYLE = {
  textbf: ['<b>', '</b>'], bf: ['<b>', '</b>'], textit: ['<i>', '</i>'], it: ['<i>', '</i>'], emph: ['<em>', '</em>'], texttt: ['<code>', '</code>'], underline: ['<u>', '</u>'], textsc: ['<span style="font-variant:small-caps">', '</span>'], textsf: ['<span style="font-family:sans-serif">', '</span>'], textrm: ['<span>', '</span>'], textup: ['<span>', '</span>'], textsl: ['<i>', '</i>'], sout: ['<s>', '</s>'], textsuperscript: ['<sup>', '</sup>'], textsubscript: ['<sub>', '</sub>'], mbox: ['<span style="white-space:nowrap">', '</span>'],
  tiny: ['<span style="font-size:.5em">', '</span>'], scriptsize: ['<span style="font-size:.7em">', '</span>'], footnotesize: ['<span style="font-size:.8em">', '</span>'], small: ['<span style="font-size:.9em">', '</span>'], normalsize: ['<span>', '</span>'], large: ['<span style="font-size:1.2em">', '</span>'], Large: ['<span style="font-size:1.44em">', '</span>'], LARGE: ['<span style="font-size:1.73em">', '</span>'], huge: ['<span style="font-size:2.07em">', '</span>'], Huge: ['<span style="font-size:2.49em">', '</span>'],
};

/* Convert a LaTeX source to an HTML document body. Returns { html, title, warnings, errors }. */
export function latexToHtml(src) {
  const warnings = new Set(); const errors = [];
  const meta = { title: '', author: '', date: MACROS0.today };
  const macros = { ...MACROS0 };
  const user = {};
  const labels = {}; const counters = { section: 0, subsection: 0, subsubsection: 0, equation: 0, figure: 0, table: 0, footnote: 0 }; const footnotes = []; const toc = [];
  // strip comments (not \%)
  let s = src.replace(/(^|[^\\])%[^\n]*/g, '$1');
  // \newcommand / \renewcommand / \def
  s = s.replace(/\\(?:re)?newcommand\*?\s*\{?\\(\w+)\}?\s*(?:\[(\d)\])?\s*(?:\[[^\]]*\])?\s*\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\}/g, (_, n, a, body) => { user[n] = { n: +(a || 0), body }; return ''; });
  s = s.replace(/\\def\\(\w+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_, n, body) => { user[n] = { n: 0, body }; return ''; });
  s = s.replace(/\\DeclareMathOperator\*?\s*\{\\(\w+)\}\s*\{([^}]*)\}/g, (_, n, body) => { user[n] = { n: 0, body: `\\operatorname{${body}}` }; return ''; });
  for (let pass = 0; pass < 6 && Object.keys(user).length; pass++) {
    let changed = false;
    for (const [n, { n: argc, body }] of Object.entries(user)) {
      const re = new RegExp(`\\\\${n}(?![A-Za-z])${'\\s*\\{((?:[^{}]|\\{[^{}]*\\})*)\\}'.repeat(argc)}`, 'g');
      s = s.replace(re, (...m) => { changed = true; let b = body; for (let i = 1; i <= argc; i++) b = b.split(`#${i}`).join(m[i]); return b; });
    }
    if (!changed) break;
  }
  // preamble metadata
  const grab = (cmd) => { const m = s.match(new RegExp(`\\\\${cmd}\\s*(?:\\[[^\\]]*\\])?\\s*\\{((?:[^{}]|\\{(?:[^{}]|\\{[^{}]*\\})*\\})*)\\}`)); return m ? m[1] : null; };
  const t = grab('title'), a = grab('author'), d = grab('date'); if (t != null) meta.title = t; if (a != null) meta.author = a; if (d != null) meta.date = d;
  const bd = s.indexOf('\\begin{document}'); const ed = s.lastIndexOf('\\end{document}');
  if (bd >= 0) s = s.slice(bd + 16, ed >= 0 ? ed : undefined); else if (/\\documentclass/.test(s)) errors.push('Missing \\begin{document}.');
  if (bd >= 0 && ed < 0) warnings.add('Missing \\end{document}');
  s = s.replace(/\\(title|author|date)\s*\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\}/g, '');

  const mathStore = [];
  const math = (tex, display, numbered, envName) => {
    let tag = '';
    let body = tex;
    const lm = body.match(/\\label\{([^}]*)\}/);
    if (numbered && !/\\nonumber|\\notag/.test(body)) { counters.equation++; tag = String(counters.equation); if (lm) labels[lm[1]] = tag; }
    else if (lm) labels[lm[1]] = '?';
    body = body.replace(/\\label\{[^}]*\}/g, '');
    let html;
    if (envName && /^(align|gather|multline|eqnarray)/.test(envName)) {
      const rows = body.split(/\\\\(?:\[[^\]]*\])?/).filter((r) => r.trim());
      const star = envName.endsWith('*');
      html = rows.map((r, i) => {
        let rt = ''; const rl = r.match(/\\label\{([^}]*)\}/); const no = /\\nonumber|\\notag/.test(r);
        if (!star && !no) { if (i > 0 || !tag) counters.equation++; rt = String(i === 0 && tag ? tag : counters.equation); if (rl) labels[rl[1]] = rt; }
        const env = /^gather|multline/.test(envName) ? 'gathered' : 'aligned';
        const { html: m, warnings: w } = texToMathML(`\\begin{${env}}${r.replace(/\\label\{[^}]*\}/g, '')}\\end{${env}}`, true); w.forEach((x) => warnings.add(x));
        return `<div class="eqrow">${m}${rt ? `<span class="eqno">(${rt})</span>` : ''}</div>`;
      }).join('');
      return `\u0002${mathStore.push(`<div class="eq">${html}</div>`) - 1}\u0002`;
    }
    const { html: m, warnings: w } = texToMathML(body, display); w.forEach((x) => warnings.add(x));
    html = display ? `<div class="eq"><div class="eqrow">${m}${tag ? `<span class="eqno">(${tag})</span>` : ''}</div></div>` : m;
    return `\u0002${mathStore.push(html) - 1}\u0002`;
  };
  // verbatim first
  const verb = [];
  s = s.replace(/\\begin\{(verbatim|lstlisting|minted)\}(?:\[[^\]]*\])?(?:\{[^}]*\})?([\s\S]*?)\\end\{\1\}/g, (_, e, body) => `\u0003${verb.push(`<pre class="verb">${esc(body.replace(/^\n/, ''))}</pre>`) - 1}\u0003`);
  s = s.replace(/\\verb([^A-Za-z\s])(.*?)\1/g, (_, d2, body) => `\u0003${verb.push(`<code>${esc(body)}</code>`) - 1}\u0003`);
  // math (order matters)
  s = s.replace(/\\begin\{(equation\*?|align\*?|gather\*?|multline\*?|eqnarray\*?|displaymath)\}([\s\S]*?)\\end\{\1\}/g, (_, e, body) => math(body, true, /^(equation|align|gather|multline|eqnarray)$/.test(e), /^(align|gather|multline|eqnarray)/.test(e) ? e : null));
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => math(m, true));
  s = s.replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => math(m, true));
  s = s.replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => math(m, false));
  s = s.replace(/(^|[^\\])\$((?:\\\$|[^$])+?)\$/g, (_, pre, m) => pre + math(m, false));
  if (/(^|[^\\])\$/.test(s)) errors.push('Unbalanced $: a math expression is not closed.');

  // ---- text-mode parser over the remaining source ----
  let i = 0;
  const readGroup = () => { while (s[i] === ' ' || s[i] === '\n') i++; if (s[i] !== '{') { const c = s[i] ?? ''; i++; if (c === '\\') { const m = s.slice(i).match(/^[A-Za-z]+|^./); i += m ? m[0].length : 0; return `\\${m?.[0] ?? ''}`; } return c; } let d = 0; const st = i; for (; i < s.length; i++) { if (s[i] === '\\') { i++; continue; } if (s[i] === '{') d++; else if (s[i] === '}' && !--d) { i++; return s.slice(st + 1, i - 1); } } errors.push('Missing closing brace }.'); return s.slice(st + 1); };
  const readOpt = () => { const save = i; while (s[i] === ' ') i++; if (s[i] !== '[') { i = save; return null; } let d = 0; const st = i; for (; i < s.length; i++) { if (s[i] === '[') d++; else if (s[i] === ']' && !--d) { i++; return s.slice(st + 1, i - 1); } } return null; };
  const sub = (str) => latexInline(str);
  function latexInline(str) { const save = [s, i]; const out = run(str); [s, i] = save; return out; }
  function run(str) {
    s = str; i = 0; const N = str.length; let out = '';
    const stack = [];
    while (i < N) {
      const c = s[i];
      if (c === '\\') {
        const m = s.slice(i + 1).match(/^([A-Za-z]+\*?|.)/); if (!m) { i++; continue; }
        const cmd = m[1]; i += 1 + cmd.length;
        if (/^[A-Za-z]/.test(cmd) && s[i] === ' ' && !['item'].includes(cmd)) { /* swallow one space */ while (s[i] === ' ') i++; }
        out += command(cmd, stack);
        continue;
      }
      if (c === '{') { i++; stack.push('}'); out += '<span>'; continue; }
      if (c === '}') { i++; const close = stack.pop(); out += close === '}' ? '</span>' : (close ?? ''); continue; }
      if (c === '~') { i++; out += '&nbsp;'; continue; }
      if (c === '&') { i++; out += '\u0004'; continue; }
      if (c === '`' && s[i + 1] === '`') { i += 2; out += '“'; continue; }
      if (c === "'" && s[i + 1] === "'") { i += 2; out += '”'; continue; }
      if (c === '`') { i++; out += '‘'; continue; }
      if (c === "'") { i++; out += '’'; continue; }
      if (c === '-' && s[i + 1] === '-' && s[i + 2] === '-') { i += 3; out += '—'; continue; }
      if (c === '-' && s[i + 1] === '-') { i += 2; out += '–'; continue; }
      if (c === '\n' && /^\n[ \t]*\n/.test(s.slice(i))) { i++; while (/\s/.test(s[i] ?? '')) i++; out += listStack.some((x) => ['itemize', 'enumerate', 'description'].includes(x.kind)) ? '<br>' : '\u0005'; continue; }
      out += c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '&' ? '&amp;' : c; i++;
    }
    while (stack.length) { const close = stack.pop(); out += close === '}' ? '</span>' : close; }
    return out;
  }
  const listStack = [];
  const beginEnv = () => command('__begin', []); const endEnv = () => command('__end', []);
  function command(cmd, stack) {
    if (cmd === '\\') { readOpt(); return '\u0006'; }
    if ('{}%$&#_ '.includes(cmd)) return cmd === ' ' ? ' ' : esc(cmd);
    if (cmd === ',') return '&thinsp;'; if (cmd === '@') return ''; if (cmd === '/') return '';
    if (cmd === "'" || cmd === '`' || cmd === '"' || cmd === '^' || cmd === '~' || cmd === 'c') { const ch = readGroup(); const map = { "'": '\u0301', '`': '\u0300', '"': '\u0308', '^': '\u0302', '~': '\u0303', c: '\u0327' }; return (ch + map[cmd]).normalize('NFC'); }
    if (macros[cmd] != null) return macros[cmd];
    if (IGNORE_ARG.has(cmd)) { readOpt(); readGroup(); if (cmd === 'setlength' || cmd === 'setcounter' || cmd === 'addtolength' || cmd === 'definecolor') { readGroup(); if (cmd === 'definecolor') readGroup(); } return ''; }
    if (STYLE[cmd]) {
      // declaration form ({\bf x}) vs command form (\textbf{x})
      if (/^(bf|it|tiny|scriptsize|footnotesize|small|normalsize|large|Large|LARGE|huge|Huge)$/.test(cmd) && s[i] !== '{') { if (stack.length) { const top = stack.pop(); stack.push(STYLE[cmd][1] + (top === '}' ? '</span>' : top)); } else stack.push(STYLE[cmd][1]); return STYLE[cmd][0]; }
      return STYLE[cmd][0] + sub(readGroup()) + STYLE[cmd][1];
    }
    switch (cmd) {
      case 'section': case 'subsection': case 'subsubsection': case 'section*': case 'subsection*': case 'subsubsection*': case 'paragraph': case 'chapter': case 'chapter*': {
        const star = cmd.endsWith('*'); const base = cmd.replace('*', '').replace('chapter', 'section'); readOpt(); const title = sub(readGroup());
        if (base === 'paragraph') return `<b class="para">${title}</b> `;
        let num = '';
        if (!star) { counters[base]++; if (base === 'section') { counters.subsection = 0; counters.subsubsection = 0; num = `${counters.section}`; } else if (base === 'subsection') { counters.subsubsection = 0; num = `${counters.section}.${counters.subsection}`; } else num = `${counters.section}.${counters.subsection}.${counters.subsubsection}`; }
        const id = `s-${toc.length}`; if (!star) toc.push({ lvl: base, num, title, id });
        const lm = s.slice(i).match(/^\s*\\label\{([^}]*)\}/); if (lm) { labels[lm[1]] = num; i += lm[0].length; }
        const tag = { section: 'h2', subsection: 'h3', subsubsection: 'h4' }[base];
        return `\u0005<${tag} id="${id}">${num ? `<span class="num">${num}</span>` : ''}${title}</${tag}>\u0005`;
      }
      case 'label': { const k = readGroup(); labels[k] = labels[k] ?? (counters.section ? String(counters.section) : '?'); return ''; }
      case 'ref': case 'eqref': case 'autoref': case 'cref': case 'pageref': { const k = readGroup(); return `\u0007${cmd === 'eqref' ? 'E' : 'R'}${k}\u0007`; }
      case 'footnote': { const body = sub(readGroup()); counters.footnote++; footnotes.push(body); return `<sup class="fn">${counters.footnote}</sup>`; }
      case 'href': { const url = readGroup(); const txt = sub(readGroup()); return `<a href="${esc(url)}">${txt}</a>`; }
      case 'url': { const url = readGroup(); return `<a href="${esc(url)}"><code>${esc(url)}</code></a>`; }
      case 'cite': { readOpt(); const k = readGroup(); warnings.add('\\cite (bibliographies are not supported)'); return `[${esc(k)}]`; }
      case 'includegraphics': { readOpt(); const f = readGroup(); return `<span class="ph">[image: ${esc(f)}]</span>`; }
      case 'caption': { const env = listStack.at(-1); const kind = env === 'table' ? 'table' : 'figure'; counters[kind]++; const cap = sub(readGroup()); return `<div class="caption"><b>${kind === 'table' ? 'Table' : 'Figure'} ${counters[kind]}:</b> ${cap}</div>`; }
      case 'item': { const lbl = readOpt(); const env = listStack.at(-1); const close = env?.open ? '</li>' : ''; if (env) env.open = true; return env?.kind === 'description' ? `${close}<li class="desc"><b>${lbl ? sub(lbl) : ''}</b> ` : `${close}<li${lbl != null ? ` class="custom" data-l="${esc(lbl)}"` : ''}>${lbl != null ? `<span class="lbl">${sub(lbl)}</span> ` : ''}`; }
      case 'begin': { const r = beginEnv(); return r.startsWith('\u0008') ? r : `\u0005${r}\u0005`; }
      case 'end': { const r = endEnv(); return r.startsWith('\u0008') ? r : `\u0005${r}\u0005`; }
      case '__begin': {
        const env = readGroup();
        if (['itemize', 'enumerate', 'description'].includes(env)) { readOpt(); listStack.push({ kind: env, open: false }); return `<${env === 'enumerate' ? 'ol' : env === 'description' ? 'ul class="dl"' : 'ul'}>`; }
        if (env === 'abstract') { listStack.push({ kind: env }); return '<div class="abstract"><div class="abs-h">Abstract</div>'; }
        if (['quote', 'quotation'].includes(env)) { listStack.push({ kind: env }); return '<blockquote>'; }
        if (env === 'center') { listStack.push({ kind: env }); return '<div class="center">'; }
        if (env === 'flushright' || env === 'flushleft') { listStack.push({ kind: env }); return `<div style="text-align:${env === 'flushright' ? 'right' : 'left'}">`; }
        if (['figure', 'figure*', 'table', 'table*'].includes(env)) { readOpt(); listStack.push({ kind: env.replace('*', '') }); return '<div class="float">'; }
        if (['theorem', 'lemma', 'proposition', 'corollary', 'definition', 'remark', 'example', 'proof'].includes(env)) { const o = readOpt(); listStack.push({ kind: env }); if (env !== 'proof') { counters[env] = (counters[env] ?? 0) + 1; } return `<div class="thm ${env}"><b>${env[0].toUpperCase() + env.slice(1)}${env === 'proof' ? '' : ` ${counters[env]}`}${o ? ` (${sub(o)})` : ''}.</b> `; }
        if (env === 'tabular' || env === 'tabular*' || env === 'tabularx') { if (env !== 'tabular') readGroup(); const spec = readGroup(); listStack.push({ kind: 'tabular', spec }); return `\u0008T${esc(spec)}\u0008`; }
        if (env === 'minipage') { readOpt(); readGroup(); listStack.push({ kind: env }); return '<div>'; }
        listStack.push({ kind: env }); warnings.add(`\\begin{${env}}`); return '<div>';
      }
      case '__end': {
        const env = readGroup(); const top = listStack.pop();
        if (top && top.kind !== env.replace('*', '') && top.kind !== env) errors.push(`\\end{${env}} does not match \\begin{${top.kind}}.`);
        if (['itemize', 'enumerate', 'description'].includes(env)) return `${top?.open ? '</li>' : ''}</${env === 'enumerate' ? 'ol' : 'ul'}>`;
        if (env === 'abstract' || env === 'center' || env.startsWith('flush') || env.startsWith('figure') || env.startsWith('table') && !env.startsWith('tabular') || env === 'minipage') return '</div>';
        if (['quote', 'quotation'].includes(env)) return '</blockquote>';
        
        if (env === 'proof') return '<span style="float:right">∎</span></div>';
        if (env.startsWith('tabular')) return '\u0008E\u0008';
        return '</div>';
      }
      case 'hline': case 'toprule': case 'midrule': case 'bottomrule': return '\u0008H\u0008';
      case 'cline': readGroup(); return '';
      case 'multicolumn': { const span = readGroup(); readGroup(); return `\u0008M${span}\u0008${sub(readGroup())}`; }
      case 'textcolor': case 'color': { const col = readGroup(); return cmd === 'textcolor' ? `<span style="color:${esc(col)}">${sub(readGroup())}</span>` : ''; }
      case 'fbox': case 'framebox': return `<span style="border:1px solid;padding:1px 4px">${sub(readGroup())}</span>`;
      case 'bibliography': readGroup(); return '';
      case 'input': case 'include': warnings.add(`\\${cmd} (only a single file is supported)`); readGroup(); return '';
      default:
        warnings.add(`\\${cmd}`);
        return `<span class="unk">\\${esc(cmd)}</span>`;
    }
  }
  let body = run(s);
  // tables
  body = body.replace(/\u0008T([^\u0008]*)\u0008([\s\S]*?)\u0008E\u0008/g, (_, spec, inner) => {
    const cols = spec.replace(/[|@{}\s]|p\{[^}]*\}/g, (m) => (m.startsWith('p') ? 'l' : '')).split(''); const borders = spec.includes('|');
    const rows = inner.split('\u0006'); let html = '<table class="tab">'; let topLine = false;
    for (const r of rows) {
      let row = r; const hl = (row.match(/\u0008H\u0008/g) ?? []).length; row = row.replace(/\u0008H\u0008/g, '');
      if (!row.trim()) { if (hl) topLine = true; continue; }
      const cells = row.split('\u0004');
      html += `<tr${topLine ? ' class="tl"' : ''}>${cells.map((c, j) => { const mc = c.match(/\u0008M(\d+)\u0008/); return `<td${mc ? ` colspan="${mc[1]}"` : ''} style="text-align:${{ l: 'left', c: 'center', r: 'right' }[cols[j]] ?? 'left'}">${c.replace(/\u0008M\d+\u0008/, '').trim()}</td>`; }).join('')}</tr>`;
      topLine = hl > 0;
    }
    if (topLine) html = html.replace(/<tr(?: class="tl")?>(?![\s\S]*<tr)/, (m) => m).replace(/(<tr[^>]*>)(?![\s\S]*<tr)/, (m) => m.replace('<tr', '<tr data-bl="1"'));
    return `${html}</table>`.replace('<table class="tab">', `<table class="tab${borders ? ' bd' : ''}">`);
  });
  body = body.replace(/\u0006/g, '<br>').replace(/\u0004/g, '&amp;');
  // paragraphs
  body = body.split('\u0005').map((p) => p.trim()).filter(Boolean).map((p) => (/^<\/?(h\d|div|ul|ol|li|blockquote|table|pre)/.test(p) || /^\u0002\d+\u0002$/.test(p) ? p : `<div class="p">${p}</div>`)).join('\n');
  body = body.replace(/\u0002(\d+)\u0002/g, (_, k) => mathStore[k]).replace(/\u0003(\d+)\u0003/g, (_, k) => verb[k]);
  body = body.replace(/\u0007([ER])([^\u0007]*)\u0007/g, (_, kind, k) => { const v = labels[k]; if (v == null) warnings.add(`undefined reference “${k}”`); return kind === 'E' ? `(${v ?? '??'})` : v ?? '<b>??</b>'; });
  const titleHtml = `<div class="titleblock"><h1>${sub(meta.title)}</h1>${meta.author ? `<div class="author">${sub(meta.author).replace(/\u0006|\\and/g, '<br>')}</div>` : ''}${meta.date ? `<div class="date">${sub(meta.date)}</div>` : ''}</div>`;
  body = body.replace(/<div class="p">\u0001MAKETITLE\u0001<\/div>|\u0001MAKETITLE\u0001/, titleHtml);
  body = body.replace(/<div class="p">\u0001TOC\u0001<\/div>|\u0001TOC\u0001/, `<div class="toc"><h2>Contents</h2>${toc.map((x) => `<div class="toc-${x.lvl}"><a href="#${x.id}">${x.num}&ensp;${x.title}</a></div>`).join('')}</div>`);
  if (footnotes.length) body += `<div class="footnotes">${footnotes.map((f, k) => `<div><sup>${k + 1}</sup> ${f}</div>`).join('')}</div>`;
  const plainTitle = meta.title.replace(/\\[A-Za-z]+|[{}$]/g, '').trim();
  return { html: body, title: plainTitle, warnings: [...warnings], errors };
}

const DOC_CSS = `
@page { size: A4; margin: 25mm 25mm 28mm; }
html { background: #fff; }
body { font-family: "Latin Modern Roman", "CMU Serif", "Computer Modern", "STIX Two Text", "Times New Roman", Georgia, serif; font-size: 11pt; line-height: 1.42; color: #111; max-width: 160mm; margin: 0 auto; padding: 18mm 0 24mm; hyphens: auto; text-align: justify; }
math { font-family: "Latin Modern Math", "STIX Two Math", "Cambria Math", math; font-size: 1.06em; }
.p { margin: 0; text-indent: 1.5em; } h2 + .p, h3 + .p, h4 + .p, .titleblock + .p, .abstract + .p, .abstract .p, .center .p, li .p { text-indent: 0; }
.thm:not(.proof) { font-style: italic; } .thm b { font-style: normal; }
h2 { font-size: 14.4pt; margin: 1.4em 0 .6em; } h3 { font-size: 12pt; margin: 1.2em 0 .5em; } h4 { font-size: 11pt; margin: 1em 0 .4em; }
.num { margin-right: 1em; }
.titleblock { text-align: center; margin: 1em 0 2em; } .titleblock h1 { font-size: 17pt; font-weight: 400; margin: 0 0 .8em; } .author, .date { font-size: 12pt; margin: .3em 0; }
.abstract { margin: 1.2em 3em; font-size: 10pt; } .abs-h { text-align: center; font-weight: 700; margin-bottom: .4em; }
.eq { margin: .8em 0; } .eqrow { display: flex; align-items: center; justify-content: center; position: relative; } .eqrow math { display: block; } .eqno { position: absolute; right: 0; }
ul, ol { margin: .5em 0; padding-left: 2.2em; } li { margin: .2em 0; text-align: left; } li.custom { list-style: none; } li.custom .lbl { margin-left: -1.6em; display: inline-block; min-width: 1.4em; } ul.dl { list-style: none; padding-left: 1.5em; } li.desc > b:first-child { margin-left: -1.5em; }
blockquote { margin: .8em 2.5em; } .center { text-align: center; } .center .p { text-align: center; }
.tab { border-collapse: collapse; margin: .6em auto; } .tab td { padding: .2em .6em; } .tab.bd td { border-left: 1px solid #111; border-right: 1px solid #111; } .tab tr.tl td { border-top: 1px solid #111; } .tab tr[data-bl] td, .tab tr:last-child td { }
.float { margin: 1.2em 0; text-align: center; } .caption { font-size: 10pt; margin-top: .4em; }
.thm { margin: .8em 0; } .fn { font-size: .75em; } .footnotes { margin-top: 2.5em; border-top: 1px solid #999; width: 40%; padding-top: .4em; font-size: 9pt; } .footnotes div { width: 250%; }
code, pre.verb { font-family: "Latin Modern Mono", "CMU Typewriter Text", Menlo, Consolas, monospace; font-size: .92em; } pre.verb { margin: .6em 0; white-space: pre-wrap; text-align: left; }
a { color: inherit; text-decoration: none; } .toc h2 { margin-top: 0; } .toc-subsection { padding-left: 1.5em; } .toc-subsubsection { padding-left: 3em; } .toc div { margin: .15em 0; }
.tex sup { font-size: .75em; vertical-align: .25em; margin-left: -.36em; margin-right: -.15em; } .tex sub { font-size: 1em; vertical-align: -.5ex; margin-left: -.1667em; margin-right: -.125em; text-transform: uppercase; }
.unk { color: #c00; font-family: monospace; font-size: .9em; } .ph { display: inline-block; border: 1px dashed #999; padding: 2em 3em; color: #777; font-size: .9em; }
.pb { break-after: page; } .para { margin-right: .5em; }
@media print { body { padding: 0; max-width: none; } .unk { color: inherit; } }
@media screen { body { padding-left: 4mm; padding-right: 4mm; } }
`;
const fullDoc = (r) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(r.title || 'document')}</title><style>${DOC_CSS}</style></head><body>${r.html}</body></html>`;

export default function LatexEditor() {
  const [src, setSrc] = useState(() => { try { return localStorage.getItem('kx:latex') ?? SAMPLE; } catch { return SAMPLE; } });
  const [deb, setDeb] = useState(src); const frame = useRef(null); const ta = useRef(null);
  useEffect(() => { const t = setTimeout(() => { setDeb(src); try { localStorage.setItem('kx:latex', src); } catch { /* full */ } }, 250); return () => clearTimeout(t); }, [src]);
  const res = useMemo(() => { try { return latexToHtml(deb); } catch (e) { return { html: `<p style="color:#c00">${esc(e.message)}</p>`, title: '', warnings: [], errors: [e.message] }; } }, [deb]);
  const doc = useMemo(() => fullDoc(res), [res]);
  useEffect(() => { const f = frame.current; if (!f) return; const y = f.contentWindow?.scrollY ?? 0; f.srcdoc = doc; const onl = () => f.contentWindow?.scrollTo(0, y); f.addEventListener('load', onl, { once: true }); }, [doc]);
  const name = (res.title || 'document').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'document';
  const print = () => { const w = frame.current?.contentWindow; if (!w) return; w.focus(); w.print(); };
  const insert = (before, after = '') => { const el = ta.current; const a = el.selectionStart, b = el.selectionEnd; const v = src.slice(0, a) + before + src.slice(a, b) + after + src.slice(b); setSrc(v); requestAnimationFrame(() => { el.focus(); el.selectionStart = a + before.length; el.selectionEnd = b + before.length; }); };
  const snippets = [['B', '\\textbf{', '}'], ['I', '\\emph{', '}'], ['§', '\\section{', '}'], ['$x$', '$', '$'], ['\\[ \\]', '\\[\n  ', '\n\\]'], ['a/b', '\\frac{', '}{}'], ['√', '\\sqrt{', '}'], ['∑', '\\sum_{i=1}^{n} ', ''], ['∫', '\\int_{a}^{b} ', '\\,dx'], ['• list', '\\begin{itemize}\n  \\item ', '\n\\end{itemize}'], ['1. list', '\\begin{enumerate}\n  \\item ', '\n\\end{enumerate}'], ['matrix', '\\begin{pmatrix} ', ' & b \\\\ c & d \\end{pmatrix}'], ['table', '\\begin{tabular}{|l|c|}\n\\hline\n', 'A & B \\\\\n\\hline\n\\end{tabular}']];
  return (
    <div className="stack">
      <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
        {snippets.map(([l, a, b]) => <button key={l} className="btn btn-sm btn-secondary" style={{ fontFamily: l.length < 6 ? 'serif' : undefined }} onClick={() => insert(a, b)}>{l}</button>)}
        <span style={{ flex: 1 }} />
        <label className="btn btn-sm btn-secondary" style={{ cursor: 'pointer' }}><Upload size={13} />Open .tex<input type="file" hidden accept=".tex,.txt,text/x-tex" onChange={async (e) => { const f = e.target.files[0]; if (f) setSrc(await f.text()); e.target.value = ''; }} /></label>
        <button className="btn btn-sm btn-secondary" onClick={() => setSrc(SAMPLE)}>Sample</button>
      </div>
      <div className="grid2" style={{ alignItems: 'stretch' }}>
        <textarea ref={ta} className="field" value={src} onChange={(e) => setSrc(e.target.value)} spellCheck={false} onKeyDown={(e) => { if (e.key === 'Tab') { e.preventDefault(); insert('  '); } if ((e.metaKey || e.ctrlKey) && e.key === 'b') { e.preventDefault(); insert('\\textbf{', '}'); } if ((e.metaKey || e.ctrlKey) && e.key === 'i') { e.preventDefault(); insert('\\emph{', '}'); } }} style={{ minHeight: 640, fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 13, lineHeight: 1.5, tabSize: 2 }} aria-label="LaTeX source" />
        <iframe ref={frame} title="PDF preview" sandbox="allow-same-origin allow-modals" style={{ width: '100%', minHeight: 640, border: '1px solid rgba(127,127,127,.3)', borderRadius: 10, background: '#fff' }} />
      </div>
      {res.errors.length > 0 && <div className="err">{res.errors.join(' ')}</div>}
      {res.warnings.length > 0 && <div className="muted" style={{ fontSize: 12 }}>Not supported here (shown in red or ignored): {res.warnings.slice(0, 14).join(', ')}{res.warnings.length > 14 ? ` and ${res.warnings.length - 14} more` : ''}.</div>}
      <div className="row">
        <button className="btn btn-lg btn-primary" onClick={print}><Printer size={16} />Save as PDF</button>
        <button className="btn btn-lg btn-secondary" onClick={() => downloadBlob(new Blob([src], { type: 'text/x-tex' }), `${name}.tex`)}><FileText size={16} />.tex</button>
        <button className="btn btn-lg btn-secondary" onClick={() => downloadBlob(new Blob([doc], { type: 'text/html' }), `${name}.html`)}><Download size={16} />HTML</button>
      </div>
      <p className="muted" style={{ fontSize: 12 }}>This editor runs a built-in LaTeX engine for article-style documents: sections, lists, tables, footnotes, references, \newcommand and most of amsmath (rendered as MathML). It is not a full TeX Live installation, so custom packages, TikZ and bibliographies are not available. “Save as PDF” opens your browser’s print dialog; choose “Save as PDF” as the destination. Your source is kept in this browser only.</p>
    </div>
  );
}
