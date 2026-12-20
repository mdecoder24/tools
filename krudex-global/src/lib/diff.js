import { escHtml } from './util.js';

/** Myers-style LCS diff on arrays of strings. Returns [[op, line], ...] with op in ' ', '+', '-'. */
export function diffArrays(a, b) {
  const n = a.length, m = b.length;
  // Trim common prefix/suffix to keep the DP table small.
  let pre = 0; while (pre < n && pre < m && a[pre] === b[pre]) pre++;
  let suf = 0; while (suf < n - pre && suf < m - pre && a[n - 1 - suf] === b[m - 1 - suf]) suf++;
  const A = a.slice(pre, n - suf), B = b.slice(pre, m - suf);
  if (A.length * B.length > 6e6) throw new Error('These inputs are too large to diff in the browser.');
  const dp = Array.from({ length: A.length + 1 }, () => new Uint32Array(B.length + 1));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = a.slice(0, pre).map((x) => [' ', x]);
  let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) { out.push([' ', A[i]]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push(['-', A[i++]]);
    else out.push(['+', B[j++]]);
  }
  while (i < A.length) out.push(['-', A[i++]]);
  while (j < B.length) out.push(['+', B[j++]]);
  return out.concat(a.slice(n - suf).map((x) => [' ', x]));
}

export function diffHtml(d) {
  return '<div class="diff">' + d.map(([t, l]) => `<div class="diff-line ${t === '+' ? 'add' : t === '-' ? 'del' : ''}">${t} ${escHtml(l)}</div>`).join('') + '</div>';
}

export function lineDiff(a, b, { ignoreWs = false, ignoreCase = false } = {}) {
  const norm = (s) => s.split(/\r?\n/).map((l) => { let x = ignoreWs ? l.trim().replace(/\s+/g, ' ') : l; return ignoreCase ? x.toLowerCase() : x; });
  const d = diffArrays(norm(a), norm(b));
  const adds = d.filter((x) => x[0] === '+').length, dels = d.filter((x) => x[0] === '-').length;
  const patch = d.map(([t, l]) => `${t}${l}`).join('\n');
  return { stats: [['Added', `+${adds}`], ['Removed', `−${dels}`], ['Unchanged', d.length - adds - dels], ['Identical', adds + dels ? 'No' : 'Yes']], html: diffHtml(d), downloads: [[new Blob([patch], { type: 'text/plain' }), 'changes.diff', 'Download diff']] };
}

export function wordDiff(a, b) {
  const tok = (s) => s.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? [];
  const d = diffArrays(tok(a), tok(b));
  return d.map(([t, w]) => (t === ' ' ? escHtml(w) : `<span class="${t === '+' ? 'w-add' : 'w-del'}">${escHtml(w)}</span>`)).join('');
}
