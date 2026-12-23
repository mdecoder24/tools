import { escHtml } from './util.js';

/** Myers O(ND) diff: memory grows with the number of changes, so long files that differ a little stay fast. */
function myers(a, b) {
  const n = a.length, m = b.length, lim = Math.min(n + m, 6000); const trace = []; let v = new Int32Array(2 * lim + 3); const o = lim + 1;
  for (let d = 0; d <= lim; d++) {
    trace.push(v.slice(o - d - 1, o + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[o + k - 1] < v[o + k + 1]) ? v[o + k + 1] : v[o + k - 1] + 1, y = x - k;
      while (x < n && y < m && a[x] === b[y]) { x++; y++; }
      v[o + k] = x;
      if (x < n || y < m) continue;
      const out = []; let cx = n, cy = m;
      for (let e = d; e > 0; e--) {
        const t = trace[e], at = (q) => t[q + e + 1], kk = cx - cy; const pk = kk === -e || (kk !== e && at(kk - 1) < at(kk + 1)) ? kk + 1 : kk - 1; const px = at(pk), py = px - pk;
        while (cx > px && cy > py) { out.push([' ', a[--cx]]); cy--; }
        if (cx === px) out.push(['+', b[--cy]]); else out.push(['-', a[--cx]]);
      }
      while (cx > 0) out.push([' ', a[--cx]]);
      return out.reverse();
    }
  }
  throw new Error('These texts are too long and too different to compare in the browser.');
}

/** Myers-style LCS diff on arrays of strings. Returns [[op, line], ...] with op in ' ', '+', '-'. */
export function diffArrays(a, b) {
  const n = a.length, m = b.length;
  // Trim common prefix/suffix to keep the DP table small.
  let pre = 0; while (pre < n && pre < m && a[pre] === b[pre]) pre++;
  let suf = 0; while (suf < n - pre && suf < m - pre && a[n - 1 - suf] === b[m - 1 - suf]) suf++;
  const A = a.slice(pre, n - suf), B = b.slice(pre, m - suf);
  const wrap = (mid) => [...a.slice(0, pre).map((x) => [' ', x]), ...mid, ...a.slice(n - suf).map((x) => [' ', x])];
  if (A.length * B.length > 6e6) return wrap(myers(A, B));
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

/** Line diff that compares normalized text but reports the lines as they were written. */
export function compareLines(a, b, { ignoreWs = false, ignoreCase = false } = {}) {
  const A = a.split(/\r?\n/), B = b.split(/\r?\n/);
  const norm = (l) => { const x = ignoreWs ? l.trim().replace(/\s+/g, ' ') : l; return ignoreCase ? x.toLowerCase() : x; };
  let i = 0, j = 0;
  return diffArrays(A.map(norm), B.map(norm)).map(([t]) => { if (t === '-') return [t, A[i++]]; if (t === '+') return [t, B[j++]]; i++; return [t, B[j++]]; });
}
/** Standard unified diff, so the download works with git apply and patch. */
export function unified(d, ctx = 3, from = 'original', to = 'changed') {
  const keep = d.map(() => false); d.forEach(([t], i) => { if (t !== ' ') for (let k = Math.max(0, i - ctx); k <= Math.min(d.length - 1, i + ctx); k++) keep[k] = true; });
  const out = []; let la = 1, lb = 1;
  for (let i = 0; i < d.length;) {
    if (!keep[i]) { la++; lb++; i++; continue; }
    const body = []; const sa = la, sb = lb;
    while (i < d.length && keep[i]) { const [t, l] = d[i++]; body.push(t + l); if (t !== '+') la++; if (t !== '-') lb++; }
    out.push(`@@ -${la - sa ? sa : sa - 1},${la - sa} +${lb - sb ? sb : sb - 1},${lb - sb} @@`, ...body);
  }
  return out.length ? [`--- ${from}`, `+++ ${to}`, ...out, ''].join('\n') : '';
}

export function lineDiff(a, b, { ignoreWs = false, ignoreCase = false } = {}) {
  const d = compareLines(a, b, { ignoreWs, ignoreCase });
  const adds = d.filter((x) => x[0] === '+').length, dels = d.filter((x) => x[0] === '-').length;
  const patch = unified(d);
  return { stats: [['Added', `+${adds}`], ['Removed', `−${dels}`], ['Unchanged', d.length - adds - dels], ['Identical', adds + dels ? 'No' : 'Yes']], html: diffHtml(d), downloads: [[new Blob([patch], { type: 'text/plain' }), 'changes.diff', 'Download diff']] };
}

export function wordDiff(a, b) {
  const tok = (s) => s.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? [];
  const d = diffArrays(tok(a), tok(b));
  return d.map(([t, w]) => (t === ' ' ? escHtml(w) : `<span class="${t === '+' ? 'w-add' : 'w-del'}">${escHtml(w)}</span>`)).join('');
}
