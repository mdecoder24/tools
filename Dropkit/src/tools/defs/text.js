// Transform-engine definitions for text tools.
import { CASES, slugify, FANCY, fancyToPlain, mdToHtml, sanitize, ghAnchor, wordsOf, graphemes, findPhones } from '../../lib/text.js';
import { shuffle, escHtml, friendlyError } from '../../lib/util.js';

const SAMPLE = `The quick brown fox jumps over the lazy dog.
Pack my box with five dozen liquor jugs!

How vexingly quick daft zebras jump. The quick brown fox jumps again.`;
const LINES = 'banana\napple\ncherry\napple\n\nDate 10\ndate 2\nbanana';
const lines = (s) => s.split(/\r?\n/);
const words = wordsOf;
const caseDef = (k, sample = 'hello world from Dropkit by Krudex\nuser_profile-ID') => ({ sample, fn: (s) => ({ text: CASES[k](s) }) });
const fancyDef = (keys) => ({
  sample: 'Dropkit by Krudex 2026', layout: 'stack', inHeight: 90,
  fn: (s) => ({ list: keys.map((k) => FANCY[k][1](s)), listTitle: 'Click copy on any style' }),
});
const extract = (re, title, norm = (x) => x) => ({
  sample: 'Contact sales@example.com or +1 (415) 555-0132. Visit https://example.com/docs?ref=1 and www.test.org. #launch #Launch @krudex 3.14 and -42, 1,200.',
  opts: [{ k: 'unique', type: 'check', label: 'Unique only', def: true }, { k: 'sort', type: 'check', label: 'Sort' }],
  fn: (s, o) => {
    let r = (typeof re === 'function' ? re(s) : s.match(re) ?? []).map(norm);
    if (o.unique) r = [...new Map(r.map((x) => [x.toLowerCase(), x])).values()];
    if (o.sort) r.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return { list: r, listTitle: `${r.length} ${title}` };
  },
});
const readability = (s) => {
  const w = words(s), sent = Math.max(1, s.split(/[.!?]+(?:\s|$)/).filter((x) => x.trim()).length);
  const syl = w.reduce((a, x) => a + Math.max(1, (x.toLowerCase().replace(/e\b/, '').match(/[aeiouy]+/g) ?? []).length), 0);
  const fre = 206.835 - 1.015 * (w.length / sent) - 84.6 * (syl / Math.max(1, w.length));
  const fk = 0.39 * (w.length / sent) + 11.8 * (syl / Math.max(1, w.length)) - 15.59;
  return { fre, fk, sent, words: w.length, syl };
};

export const defs = {
  'text-cleaner': {
    sample: '  Hello   world  \n\nhello world\n\tTabbed line  \n“Smart” quotes\n\n\n',
    opts: [
      { k: 'trim', type: 'check', label: 'Trim lines', def: true }, { k: 'spaces', type: 'check', label: 'Collapse spaces', def: true },
      { k: 'empty', type: 'check', label: 'Remove empty lines', def: true }, { k: 'dedupe', type: 'check', label: 'Remove duplicates' },
      { k: 'ci', type: 'check', label: 'Case-insensitive dedupe' }, { k: 'quotes', type: 'check', label: 'Straighten quotes' },
      { k: 'invisible', type: 'check', label: 'Remove invisible chars', def: true },
      { k: 'sort', type: 'select', label: 'Sort', options: [['none', 'None'], ['az', 'A→Z'], ['za', 'Z→A'], ['len', 'Length']] },
      { k: 'case', type: 'select', label: 'Case', options: [['none', 'Keep'], ['lower', 'lower'], ['upper', 'UPPER'], ['sentence', 'Sentence']] },
    ],
    fn: (s, o) => {
      if (o.invisible) s = s.replace(/[\u200B\uFEFF\u00AD\u2060]/g, '').replace(/(?<![\p{M}\p{L}\p{Extended_Pictographic}\uFE0F\u{1F3FB}-\u{1F3FF}])[\u200C\u200D]|[\u200C\u200D](?![\p{L}\p{Extended_Pictographic}])/gu, '').replace(/\u00A0/g, ' '); // joiners inside emoji and Indic or Arabic words stay
      if (o.quotes) s = s.replace(/[“”„]/g, '"').replace(/[‘’‚]/g, "'");
      let l = lines(s);
      if (o.trim) l = l.map((x) => x.trim());
      if (o.spaces) l = l.map((x) => x.replace(/[ \t]{2,}/g, ' '));
      if (o.empty) l = l.filter((x) => x.trim());
      if (o.dedupe) { const seen = new Set(); l = l.filter((x) => { const k = o.ci ? x.toLowerCase() : x; if (seen.has(k)) return false; seen.add(k); return true; }); }
      if (o.sort === 'az') l.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      if (o.sort === 'za') l.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      if (o.sort === 'len') l.sort((a, b) => a.length - b.length);
      let r = l.join('\n');
      if (o.case !== 'none') r = CASES[o.case](r);
      return { text: r };
    },
  },
  'markdown-editor': {
    sample: '# Hello, Markdown\n\nWrite **bold**, _italic_ and `code`.\n\n- Lists\n- [Links](https://example.com)\n\n| Col | Value |\n| --- | ----- |\n| A | 1 |\n\n> Quotes work too.\n\n```js\nconsole.log("hi");\n```',
    inLabel: 'Markdown', inHeight: 480, layout: 'side',
    fn: async (s) => {
      const html = await mdToHtml(s);
      return { html, downloads: [[new Blob([s], { type: 'text/markdown' }), 'document.md', 'Download .md'], [new Blob([`<!doctype html><meta charset="utf-8"><title>Document</title><body style="font-family:system-ui;max-width:720px;margin:40px auto;line-height:1.6">${html}</body>`], { type: 'text/html' }), 'document.html', 'Download .html']] };
    },
  },
  'markdown-preview': { in: 'text', inLabel: 'Markdown (or drop a .md file)', layout: 'stack', inHeight: 160, sample: '# Title\n\nSome **markdown** with a [link](https://example.com).', fn: async (s) => ({ html: await mdToHtml(s) }) },
  'text-analyzer': {
    sample: SAMPLE, layout: 'stack',
    fn: (s) => {
      const w = words(s), r = readability(s);
      const para = s.split(/\n\s*\n/).filter((x) => x.trim()).length;
      const freq = {}; w.forEach((x) => { const k = x.toLowerCase(); if (k.length > 3) freq[k] = (freq[k] || 0) + 1; });
      return {
        stats: [['Words', w.length], ['Characters', graphemes(s).length], ['Sentences', r.sent], ['Paragraphs', para], ['Unique words', new Set(w.map((x) => x.toLowerCase())).size],
          ['Avg word length', (w.join('').length / Math.max(1, w.length)).toFixed(1)], ['Reading', `${Math.ceil(w.length / 238)} min`], ['Flesch ease', r.fre.toFixed(0)]],
        table: { title: 'Most frequent words (4+ letters)', head: ['Word', 'Count'], rows: Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 20) },
      };
    },
  },
  'character-counter': {
    sample: SAMPLE, layout: 'stack', allowEmpty: true,
    fn: (s) => ({ stats: [['Characters', graphemes(s).length], ['Without spaces', graphemes(s.replace(/\s/g, '')).length], ['Letters', (s.match(/\p{L}/gu) ?? []).length], ['Digits', (s.match(/\p{N}/gu) ?? []).length],
      ['Spaces', (s.match(/ /g) ?? []).length], ['Lines', s ? lines(s).length : 0], ['UTF-8 bytes', new TextEncoder().encode(s).length], ['UTF-16 units', s.length], ['Code points', [...s].length]] }),
  },
  'reading-time': {
    sample: SAMPLE, layout: 'stack',
    opts: [{ k: 'wpm', type: 'number', label: 'Reading speed (wpm)', def: 238 }, { k: 'spm', type: 'number', label: 'Speaking speed (wpm)', def: 150 }],
    fn: (s, o) => { const w = words(s).length; const f = (n) => { const sec = Math.round((w / (n || 1)) * 60); return sec < 60 ? `${sec} sec` : `${Math.floor(sec / 60)} min ${sec % 60} sec`; }; return { stats: [['Words', w], ['Reading time', f(o.wpm)], ['Speaking time', f(o.spm)]] }; },
  },
  'sentence-counter': {
    sample: SAMPLE, layout: 'stack',
    fn: (s) => {
      const sents = s.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
      const r = readability(s);
      const lens = sents.map((x) => words(x).length);
      return {
        stats: [['Sentences', sents.length], ['Avg words / sentence', (r.words / Math.max(1, sents.length)).toFixed(1)], ['Longest', Math.max(0, ...lens) + ' words'],
          ['Flesch reading ease', r.fre.toFixed(1)], ['Flesch-Kincaid grade', r.fk.toFixed(1)]],
        table: { head: ['#', 'Words', 'Sentence'], rows: sents.map((x, i) => [i + 1, lens[i], x]) },
      };
    },
  },
  'paragraph-counter': {
    sample: SAMPLE, layout: 'stack',
    fn: (s) => { const p = s.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean); const w = p.map((x) => words(x).length);
      return { stats: [['Paragraphs', p.length], ['Words', w.reduce((a, b) => a + b, 0)], ['Avg words / paragraph', (w.reduce((a, b) => a + b, 0) / Math.max(1, p.length)).toFixed(1)]],
        table: { head: ['#', 'Words', 'Starts with'], rows: p.map((x, i) => [i + 1, w[i], x.slice(0, 80)]) } }; },
  },
  'line-counter': {
    sample: LINES, layout: 'stack',
    fn: (s) => { const l = lines(s); const longest = l.reduce((m, x, i) => (x.length > l[m].length ? i : m), 0);
      return { stats: [['Lines', l.length], ['Non-blank', l.filter((x) => x.trim()).length], ['Blank', l.filter((x) => !x.trim()).length], ['Longest line', `#${longest + 1} (${l[longest].length} chars)`], ['Unique lines', new Set(l).size]] }; },
  },
  'remove-duplicate-lines': {
    sample: LINES, opts: [{ k: 'ci', type: 'check', label: 'Ignore case' }, { k: 'trim', type: 'check', label: 'Ignore surrounding spaces', def: true }, { k: 'empty', type: 'check', label: 'Drop empty lines' }],
    fn: (s, o) => { const seen = new Set(); let removed = 0; const r = lines(s).filter((x) => { if (o.empty && !x.trim()) { removed++; return false; } let k = o.trim ? x.trim() : x; if (o.ci) k = k.toLowerCase(); if (seen.has(k) && x.trim()) { removed++; return false; } seen.add(k); return true; });
      return { text: r.join('\n'), label: `Output · ${removed} removed` }; },
  },
  'sort-lines': {
    sample: LINES,
    opts: [{ k: 'mode', type: 'select', label: 'Order', options: [['alpha', 'Alphabetical'], ['natural', 'Natural'], ['length', 'Length'], ['random', 'Random']] },
      { k: 'desc', type: 'check', label: 'Descending' }, { k: 'ci', type: 'check', label: 'Ignore case', def: true }, { k: 'empty', type: 'check', label: 'Remove empty lines', def: true }],
    regen: true,
    fn: (s, o) => {
      let l = lines(s); if (o.empty) l = l.filter((x) => x.trim());
      if (o.mode === 'random') return { text: shuffle(l).join('\n') };
      const cmp = o.mode === 'length' ? (a, b) => a.length - b.length || a.localeCompare(b)
        : (a, b) => (o.ci ? a.toLowerCase() : a).localeCompare(o.ci ? b.toLowerCase() : b, undefined, { numeric: o.mode === 'natural', sensitivity: o.ci ? 'base' : 'variant' });
      l.sort(cmp); if (o.desc) l.reverse();
      return { text: l.join('\n') };
    },
  },
  'reverse-lines': { sample: LINES, fn: (s) => ({ text: lines(s).reverse().join('\n') }) },
  'shuffle-lines': { sample: LINES, regen: true, button: 'Shuffle again', fn: (s) => ({ text: shuffle(lines(s)).join('\n') }) },
  'remove-empty-lines': { sample: 'one\n\n\ntwo\n   \nthree', opts: [{ k: 'ws', type: 'check', label: 'Treat whitespace-only lines as empty', def: true }], fn: (s, o) => ({ text: lines(s).filter((x) => (o.ws ? x.trim() : x)).join('\n') }) },
  'trim-whitespace': { sample: '   padded line   \n\t tabbed \t', opts: [{ k: 'side', type: 'select', label: 'Trim', options: [['both', 'Both ends'], ['start', 'Start'], ['end', 'End']] }],
    fn: (s, o) => ({ text: lines(s).map((x) => (o.side === 'both' ? x.trim() : o.side === 'start' ? x.trimStart() : x.trimEnd())).join('\n') }) },
  'remove-extra-spaces': { sample: 'Too    many   spaces\there .  And  here !', opts: [{ k: 'punct', type: 'check', label: 'Remove space before punctuation', def: true }, { k: 'tabs', type: 'check', label: 'Tabs count as spaces', def: true }],
    fn: (s, o) => { let r = s.replace(o.tabs ? /[ \t]+/g : / +/g, ' '); if (o.punct) r = r.replace(/ +([.,!?;:])/g, '$1'); return { text: lines(r).map((x) => x.trim()).join('\n') }; } },
  'extract-urls': extract(/\b(?:https?:\/\/|www\.)[^\s<>"'()]+[^\s<>"'().,;:!?]/gi, 'URLs'),
  'extract-emails': extract(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, 'email addresses', (x) => x.toLowerCase()),
  'extract-hashtags': extract(/(?<![\w#&])#(?=[\p{N}_]*[\p{L}\p{M}])[\p{L}\p{N}\p{M}_]+/gu, 'hashtags'),
  'extract-mentions': extract(/(?<![\w@])@[\w.]+\w/g, 'mentions'),
  'extract-numbers': { ...extract(/-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?/g, 'numbers'), opts: [{ k: 'unique', type: 'check', label: 'Unique only' }, { k: 'sort', type: 'check', label: 'Sort' }] },
  'extract-phone-numbers': extract(findPhones, 'phone numbers', (x) => x.trim()),
  'camel-case': caseDef('camel'), 'pascal-case': caseDef('pascal'), 'snake-case': caseDef('snake'), 'kebab-case': caseDef('kebab'),
  'constant-case': caseDef('constant'), 'dot-case': caseDef('dot'), 'path-case': caseDef('path'),
  lowercase: caseDef('lower', 'HELLO World'), uppercase: caseDef('upper', 'hello world'),
  'title-case': caseDef('title', 'the lord of the rings: the return of the king'), 'sentence-case': caseDef('sentence', 'THIS IS LOUD. this is quiet! and i agree.'),
  'slug-generator': {
    sample: 'Ten Tips for Café Owners & Baristas (2026 Edition)!',
    opts: [{ k: 'sep', type: 'select', label: 'Separator', options: [['-', 'Hyphen'], ['_', 'Underscore'], ['.', 'Dot']] }, { k: 'lower', type: 'check', label: 'Lowercase', def: true }, { k: 'intl', type: 'check', label: 'Keep non-Latin letters (हिन्दी, 中文…)', def: true }, { k: 'max', type: 'number', label: 'Max length (0 = none)', def: 0 }],
    fn: (s, o) => ({ text: lines(s).map((x) => { let r = slugify(x, o.sep, o.lower, !o.intl); if (o.max > 0) r = r.slice(0, o.max).replace(new RegExp(`\\${o.sep}+$`), ''); return r; }).join('\n') }),
  },
  'find-replace': {
    sample: 'Colour, colour and more colour.',
    opts: [{ k: 'find', label: 'Find', def: 'colour' }, { k: 'rep', label: 'Replace with', def: 'color' }, { k: 'regex', type: 'check', label: 'Regular expression' }, { k: 'ci', type: 'check', label: 'Ignore case', def: true }, { k: 'whole', type: 'check', label: 'Whole words' }],
    fn: (s, o) => {
      if (!o.find) return { text: s };
      let src = o.regex ? o.find : o.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (o.whole) src = `\\b${src}\\b`;
      let re; try { re = new RegExp(src, `g${o.ci ? 'i' : ''}${o.regex ? 'm' : ''}`); } catch (e) { return { error: friendlyError(e) }; }
      const n = (s.match(re) ?? []).length;
      return { text: s.replace(re, o.regex ? o.rep : o.rep.replace(/\$/g, '$$$$')), label: `${n} replacement${n === 1 ? '' : 's'}` };
    },
  },
  'line-numbers': {
    sample: 'first\nsecond\nthird',
    opts: [{ k: 'mode', type: 'select', label: 'Mode', options: [['add', 'Add'], ['remove', 'Remove']] }, { k: 'start', type: 'number', label: 'Start at', def: 1 }, { k: 'fmt', label: 'Format ({n} = number)', def: '{n}. ' }, { k: 'pad', type: 'check', label: 'Zero-pad' }, { k: 'skip', type: 'check', label: 'Skip blank lines' }],
    fn: (s, o) => {
      const l = lines(s);
      if (o.mode === 'remove') return { text: l.map((x) => x.replace(/^\s*\d+[.):\]-]?\s?/, '')).join('\n') };
      let n = +o.start || 0; const w = String(n + l.length).length;
      return { text: l.map((x) => (o.skip && !x.trim() ? x : o.fmt.replace('{n}', o.pad ? String(n++).padStart(w, '0') : n++) + x)).join('\n') };
    },
  },
  'whitespace-visualizer': {
    sample: 'Tab\there, non-breaking space, zero​width, trailing   \nWindows line\r\nend', layout: 'stack',
    fn: (s) => {
      const MAP = { ' ': ['·', 'space'], '\t': ['→\t', 'tab'], ' ': ['⍽', 'nbsp'], '​': ['⟨ZWSP⟩', 'zwsp'], '‌': ['⟨ZWNJ⟩', 'zwsp'], '‍': ['⟨ZWJ⟩', 'zwsp'], '﻿': ['⟨BOM⟩', 'zwsp'], '\r': ['␍', 'cr'], ' ': ['⟨LS⟩', 'zwsp'], '　': ['⟨IDSP⟩', 'nbsp'] };
      const counts = {}; let html = '';
      for (const c of s) {
        if (MAP[c]) { counts[MAP[c][1]] = (counts[MAP[c][1]] || 0) + 1; html += `<span class="ws ws-${MAP[c][1]}">${escHtml(MAP[c][0])}</span>`; }
        else if (c === '\n') html += '<span class="ws">¶</span>\n';
        else html += escHtml(c);
      }
      return { stats: [['Spaces', counts.space || 0], ['Tabs', counts.tab || 0], ['NBSP', counts.nbsp || 0], ['Zero-width', counts.zwsp || 0], ['CR (\\r)', counts.cr || 0]],
        html: `<pre class="mono" style="white-space:pre-wrap;margin:0">${html}</pre>` };
    },
  },
  'markdown-to-html': { sample: '# Title\n\n**Bold** and [link](https://example.com)\n\n- one\n- two', fn: async (s) => ({ text: await mdToHtml(s), downloadName: 'document.html' }) },
  'html-to-markdown': {
    sample: '<h1>Title</h1><p><strong>Bold</strong> and <a href="https://example.com">a link</a>.</p><ul><li>one</li><li>two</li></ul>',
    fn: async (s) => { const [{ default: Turndown }, clean] = await Promise.all([import('turndown'), sanitize(s)]);
      return { text: new Turndown({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' }).turndown(clean), downloadName: 'document.md' }; },
  },
  'markdown-toc': {
    sample: '# Guide\n## Install\n### On macOS\n## Usage\n## FAQ & Help',
    opts: [{ k: 'min', type: 'number', label: 'From level', def: 2 }, { k: 'max', type: 'number', label: 'To level', def: 4 }, { k: 'bullet', type: 'select', label: 'Bullet', options: [['-', '-'], ['*', '*'], ['1.', '1.']] }],
    fn: (s, o) => {
      let inCode = false; const out = []; const used = {};
      for (const l of lines(s)) {
        if (/^\s*(```|~~~)/.test(l)) inCode = !inCode;
        const m = !inCode && l.match(/^(#{1,6})\s+(.+?)\s*#*$/);
        if (!m || m[1].length < o.min || m[1].length > o.max) continue;
        let a = ghAnchor(m[2]); if (used[a] != null) a = `${a}-${++used[a]}`; else used[a] = 0;
        out.push(`${(o.bullet === '1.' ? '   ' : '  ').repeat(m[1].length - o.min)}${o.bullet} [${m[2].replace(/[[\]]/g, '')}](#${a})`);
      }
      return { text: out.join('\n') };
    },
  },
  'markdown-link-extractor': {
    sample: 'See [docs](https://example.com/docs "Docs") and ![logo](/logo.png).\n[ref]: https://ref.example.com\nAlso <https://auto.example.com>.', layout: 'stack',
    fn: (s) => {
      const rows = [];
      for (const m of s.matchAll(/(!?)\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g)) rows.push([m[1] ? 'Image' : 'Link', m[2], m[3], m[4] ?? '']);
      for (const m of s.matchAll(/^\s*\[([^\]]+)\]:\s*(\S+)/gm)) rows.push(['Reference', m[1], m[2], '']);
      for (const m of s.matchAll(/<(https?:\/\/[^>]+)>/g)) rows.push(['Autolink', '', m[1], '']);
      return { table: { head: ['Type', 'Text', 'URL', 'Title'], rows }, note: `${rows.length} links found` };
    },
  },
  'markdown-formatter': {
    sample: 'Title\n=====\n\n*  item one\n+ item two\n\n\n\nSub\n---\nText   with trailing   \n',
    opts: [{ k: 'bullet', type: 'select', label: 'Bullet', options: [['-', '-'], ['*', '*']] }],
    fn: (s, o) => {
      const keep = []; const hold = (m) => { keep.push(m); return `\u0000${keep.length - 1}\u0000`; }; // code blocks and front matter stay exactly as written
      let r = s.replace(/\r\n/g, '\n').replace(/^---\n[\s\S]*?\n---(?=\n|$)/, hold).replace(/^( {0,3})(```+|~~~+)[^\n]*\n[\s\S]*?(?:^ {0,3}\2[^\n]*$|(?![\s\S]))/gm, hold)
        .replace(/^ {0,3}([*_-])(?:[ \t]*\1){2,}[ \t]*$/gm, (m, c, at, all) => (c === '-' && !/\s/.test(m.trim()) && /[^\n]\n$/.test(all.slice(0, at)) ? m : hold('---')))
        .replace(/^(.+)\n=+\s*$/gm, '# $1').replace(/^(.+)\n-{2,}\s*$/gm, '## $1')
        .replace(/^(\s*)[*+-]\s+/gm, `$1${o.bullet} `).replace(/^(#{1,6})([^#\s])/gm, '$1 $2').replace(/[ \t]+$/gm, '')
        .replace(/\n{3,}/g, '\n\n').replace(/([^\n])\n(#{1,6} )/g, '$1\n\n$2').replace(/^(#{1,6} .+)\n([^\n#])/gm, '$1\n\n$2');
      return { text: r.trim().replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i]) + '\n' };
    },
  },
  'duplicate-word-finder': {
    sample: 'This is is a test. The the cat really really likes the garden and the garden likes the cat.', layout: 'stack',
    fn: (s) => {
      const doubles = [...s.matchAll(/(?<![\p{L}\p{M}\p{N}])([\p{L}\p{M}]+)\s+\1(?![\p{L}\p{M}\p{N}])/giu)].map((m) => m[0]);
      const freq = {}; words(s).forEach((w) => { const k = w.toLowerCase(); if (k.length > 2) freq[k] = (freq[k] || 0) + 1; });
      return { list: doubles, listTitle: `${doubles.length} accidental doubles`, table: { title: 'Most used words', head: ['Word', 'Count'], rows: Object.entries(freq).filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 30) } };
    },
  },
  'repeated-phrase-finder': {
    sample: 'At the end of the day we ship. At the end of the day the customer wins, and the customer wins every time.', layout: 'stack',
    opts: [{ k: 'min', type: 'number', label: 'Min words', def: 3 }, { k: 'max', type: 'number', label: 'Max words', def: 6 }],
    fn: (s, o) => {
      const w = words(s.toLowerCase()); const f = {};
      for (let n = Math.max(2, +o.min || 2), top = Math.min(20, Math.max(n, +o.max || 0)); n <= top; n++) for (let i = 0; i + n <= w.length; i++) { const p = w.slice(i, i + n).join(' '); f[p] = (f[p] || 0) + 1; }
      let rows = Object.entries(f).filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length);
      rows = rows.filter(([p, c]) => !rows.some(([q, d]) => q !== p && d === c && q.includes(p)));
      return { table: { head: ['Phrase', 'Times'], rows: rows.slice(0, 100) }, note: `${rows.length} repeated phrases` };
    },
  },
  'strip-html-tags': {
    sample: '<h1>Hello</h1><p>Some <b>bold</b> &amp; <a href="#">linked</a> text.</p><script>alert(1)</script><ul><li>One</li><li>Two</li></ul>',
    opts: [{ k: 'breaks', type: 'check', label: 'Keep line breaks for blocks', def: true }],
    fn: (s, o) => {
      const doc = new DOMParser().parseFromString(s, 'text/html');
      doc.querySelectorAll('script,style,noscript,template').forEach((n) => n.remove());
      if (o.breaks) doc.querySelectorAll('p,div,li,h1,h2,h3,h4,h5,h6,tr,br,section,article').forEach((n) => n.after('\n'));
      return { text: (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim() };
    },
  },
  'smart-quotes': {
    sample: '“Curly” and ‘single’ quotes — it’s here… plus „low“ ones.',
    opts: [{ k: 'dir', type: 'select', label: 'Direction', options: [['straight', 'Curly → straight'], ['curly', 'Straight → curly']] }, { k: 'dash', type: 'check', label: 'Also fix dashes and ellipses', def: true }],
    fn: (s, o) => {
      let r = s;
      if (o.dir === 'straight') { r = r.replace(/[“”„‟″]/g, '"').replace(/[‘’‚‛′]/g, "'"); if (o.dash) r = r.replace(/[—–]/g, '-').replace(/…/g, '...'); }
      else { r = r.replace(/(^|[\s(\[{—–‘'])"/g, '$1“').replace(/"/g, '”').replace(/(^|[\s(\[{—–“])'/g, '$1‘').replace(/'/g, '’'); if (o.dash) r = r.replace(/---/g, '—').replace(/--/g, '–').replace(/\.\.\./g, '…'); }
      return { text: r };
    },
  },
  'markdown-diff': { in: 'two', engine: 'diff', sample: '# Title\n\nOld paragraph.\n\n- one', sampleB: '# Title\n\nNew paragraph.\n\n- one\n- two', inLabel: 'Original', inLabelB: 'Changed', fn: null },
  'fancy-text-generator': fancyDef(Object.keys(FANCY)),
  'bold-text-generator': fancyDef(['bold', 'sansBold', 'boldItalic', 'sansBoldItalic', 'boldScript', 'boldFraktur']),
  'italic-text-generator': fancyDef(['italic', 'sansItalic', 'boldItalic', 'sansBoldItalic']),
  'cursive-text-generator': fancyDef(['script', 'boldScript', 'fraktur', 'boldFraktur']),
  'strikethrough-text': fancyDef(['strike', 'slash', 'underline', 'doubleUnderline', 'overline']),
  'upside-down-text': { sample: 'Hello world!', fn: (s) => ({ text: FANCY.upsideDown[1](s) }) },
  'small-caps-text': { sample: 'Small caps look elegant', fn: (s) => ({ text: FANCY.smallCaps[1](s) }) },
  'bubble-text': fancyDef(['circled', 'negCircled', 'squared', 'negSquared', 'parenthesized']),
  'fancy-to-plain-text': { sample: '𝐁𝐨𝐥𝐝 𝒮𝒸𝓇𝒾𝓅𝓉 Ⓒⓘⓡⓒⓛⓔⓓ ᴀʙᴄ S̶t̶r̶i̶k̶e̶ ＦＵＬＬ', fn: (s) => ({ text: fancyToPlain(s) }) },
};

// markdown-diff reuses the line-diff from the dev definitions at load time.
import { lineDiff } from '../../lib/diff.js';
defs['markdown-diff'].fn = ([a, b]) => lineDiff(a, b);
