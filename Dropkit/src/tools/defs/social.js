// Transform-engine definitions for social text tools.
const POST = `Big news! 🎉

We just launched Dropkit by Krudex: 500+ free tools that run in your browser.



No uploads. No sign-up. Just tools that work.

#productivity #tools #webdev #productivity #design`;
import { graphemes as split, wordsOf } from '../../lib/text.js';
const graphemes = (s) => split(s).length;
const TAG = /#[\p{L}\p{N}\p{M}_]+/gu;
/** X counts URLs as 23 and most CJK / emoji as 2. */
function xLength(s) {
  let n = 0; const urls = s.match(/https?:\/\/\S+/g) ?? []; let t = s; urls.forEach((u) => { t = t.replace(u, ''); n += 23; });
  for (const g of split(t)) { if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g) && [...g].length > 0 && !/^[\d#*©®™]$/.test(g)) { n += 2; continue; } for (const ch of g) { const c = ch.codePointAt(0); n += (c <= 0x10ff || (c >= 0x2000 && c <= 0x200d) || (c >= 0x2010 && c <= 0x201f) || (c >= 0x2032 && c <= 0x2037)) ? 1 : 2; } }
  return n;
}
const LIMITS = [
  ['X / Twitter post', 280, xLength], ['X Premium post', 25000, xLength], ['Threads', 500], ['Bluesky', 300, graphemes], ['Mastodon', 500], ['Instagram caption', 2200], ['Instagram bio', 150], ['TikTok caption', 4000], ['LinkedIn post', 3000], ['LinkedIn headline', 220],
  ['Facebook post (shown before “See more”)', 477], ['YouTube title', 100], ['YouTube description', 5000], ['Pinterest description', 500], ['SEO title tag', 60], ['SEO meta description', 160], ['SMS (GSM-7)', 160, (s) => s.length], ['SMS (Unicode)', 70, (s) => s.length],
];
const hashtagify = (w, style) => { const parts = w.replace(/^#+/, '').normalize('NFKC').split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean); if (!parts.length) return ''; if (style === 'lower') return '#' + parts.join('').toLowerCase(); if (style === 'keep') return '#' + parts.join(''); return '#' + parts.map((p) => p[0].toUpperCase() + p.slice(1)).join(''); };
const GSM = /[^\n\r\x20-\x5F\x61-\x7E£¥èéùìòÇØøÅåÆæßÉ¤¡ÄÖÑÜ§¿äöñüà€ΔΦΓΛΩΠΨΣΘΞ]/; // characters outside the basic SMS alphabet
const INVIS = '⠀'; // Braille blank keeps empty lines on Instagram

/** Splits text into posts that each fit `max` characters (with a numbering suffix reserve). */
function splitThread(text, max, numbering, total = null, size = (x) => x.length) {
  const reserve = numbering === 'none' ? 0 : numbering === 'slash' ? ` ${total ?? 99}/${total ?? 99}`.length + 1 : 6 + String(total ?? 99).length;
  const cap = max - reserve; if (cap < 10) throw new Error('Use a limit of at least 20 characters.'); const posts = []; let cur = '';
  const sentences = text.replace(/\r/g, '').split(/\n{2,}/).flatMap((para, i, arr) => { const ss = para.match(/[^.!?…]+[.!?…]+["”’)]*\s*|[^.!?…]+$/g) ?? [para]; if (i < arr.length - 1) ss[ss.length - 1] += '\n\n'; return ss; });
  const push = () => { if (cur.trim()) posts.push(cur.trim()); cur = ''; };
  for (let s of sentences) {
    if (size((cur + s).trim()) <= cap) { cur += s; continue; }
    push();
    while (size(s.trim()) > cap) {
      const g = split(s.trimStart()); let used = 0, cut = 0; while (cut < g.length && used + size(g[cut]) <= cap) used += size(g[cut++]);
      cut = Math.max(1, cut); const sp = g.lastIndexOf(' ', cut); if (sp > cut * 0.5) cut = sp;
      posts.push(g.slice(0, cut).join('').trim()); s = g.slice(cut).join('');
    }
    cur = s;
  }
  push();
  return posts;
}

export const defs = {
  'social-character-counter': {
    sample: POST, layout: 'stack', inHeight: 200,
    fn: (s) => {
      const words = wordsOf(s).length; const tags = (s.match(TAG) ?? []).length; const mentions = (s.match(/@\w+/g) ?? []).length; const emoji = split(s).filter((g) => /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|\p{Regional_Indicator}{2}/u.test(g)).length;
      const rows = LIMITS.map(([name, max, fn]) => { const n = (fn ?? graphemes)(s); const left = max - n; return [name, `${n.toLocaleString()} / ${max.toLocaleString()}  ·  ${left >= 0 ? `${left.toLocaleString()} left` : `⚠ ${(-left).toLocaleString()} over`}`]; });
      const gsm = !GSM.test(s); const smsLen = gsm ? s.length + (s.match(/[\^{}\\[~\]|€]/g) ?? []).length : s.length; const smsSegs = smsLen <= (gsm ? 160 : 70) ? 1 : Math.ceil(smsLen / (gsm ? 153 : 67));
      return { stats: [['Characters', graphemes(s).toLocaleString()], ['Words', words.toLocaleString()], ['Lines', s.split('\n').length], ['Hashtags', tags], ['Mentions', mentions], ['Emoji', emoji], ['SMS segments', smsSegs]], rows, rowsTitle: 'Platform limits' };
    },
  },
  'caption-formatter': {
    sample: POST, inHeight: 240,
    opts: [{ k: 'blank', type: 'check', label: 'Keep blank lines (invisible character)', def: true }, { k: 'collapse', type: 'check', label: 'Collapse runs of blank lines', def: true }, { k: 'tags', type: 'select', label: 'Hashtags', options: [['keep', 'Leave in place'], ['end', 'Move to the end'], ['comment', 'Move to “first comment”']] }, { k: 'dedupe', type: 'check', label: 'Remove duplicate hashtags', def: true }, { k: 'limit', type: 'check', label: 'Keep at most 30 hashtags (Instagram limit)', def: true }, { k: 'trim', type: 'check', label: 'Trim spaces at line ends', def: true }],
    fn: (s, o) => {
      let t = s.replace(/\r/g, ''); let tags = [];
      if (o.tags !== 'keep') { tags = t.match(TAG) ?? []; t = t.replace(/(^|\s)#[\p{L}\p{N}\p{M}_]+/gu, '$1'); }
      if (o.trim) t = t.split('\n').map((l) => l.replace(/[ \t]+$/g, '').replace(/^[ \t]+/, '')).join('\n');
      if (o.collapse) t = t.replace(/\n{3,}/g, '\n\n'); t = t.trim();
      if (o.dedupe) { const seen = new Set(); tags = tags.filter((x) => { const k = x.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }); if (o.tags === 'keep') { const seen2 = new Set(); t = t.replace(TAG, (m) => { const k = m.toLowerCase(); if (seen2.has(k)) return ''; seen2.add(k); return m; }).replace(/[ \t]{2,}/g, ' '); } }
      if (o.limit) tags = tags.slice(0, 30);
      let out = t; if (o.tags === 'end' && tags.length) out += `\n\n${tags.join(' ')}`;
      if (o.blank) out = out.split('\n').map((l) => (l.trim() ? l : INVIS)).join('\n');
      return { text: out, label: 'Caption (paste into the app)', ...(o.tags === 'comment' && tags.length ? { list: [tags.join(' ')], listTitle: 'First comment' } : {}) };
    },
  },
  'line-break-formatter': {
    sample: 'Line one\n\nLine two after a blank line\n\n\nLine three\n•  bullet', inHeight: 220,
    opts: [{ k: 'char', type: 'select', label: 'Blank-line filler', options: [['braille', 'Braille blank ⠀ (works on Instagram)'], ['zwsp', 'Zero-width space'], ['dot', 'A single dot .'], ['hangul', 'Hangul filler']] }, { k: 'keepRuns', type: 'check', label: 'Keep multiple blank lines', def: true }],
    fn: (s, o) => { const f = { braille: INVIS, zwsp: '​', dot: '.', hangul: 'ㅤ' }[o.char]; let t = s.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n'); if (!o.keepRuns) t = t.replace(/\n{3,}/g, '\n\n');
      return { text: t.split('\n').map((l) => (l.trim() ? l : f)).join('\n'), label: 'Formatted text', note: 'Copy and paste this into Instagram or LinkedIn: the blank lines will stay.' }; },
  },
  'hashtag-formatter': {
    sample: 'web design, UX tips, javascript\nsmall business; #Marketing #marketing  coffee lovers', inHeight: 160,
    opts: [{ k: 'style', type: 'select', label: 'Style', options: [['camel', '#CamelCase (accessible)'], ['lower', '#lowercase'], ['keep', 'Keep letters as typed']] }, { k: 'split', type: 'select', label: 'Treat as one tag', options: [['line', 'Each line / comma'], ['word', 'Each word']] }, { k: 'sep', type: 'select', label: 'Separate with', options: [[' ', 'Spaces'], ['\n', 'New lines']] }, { k: 'max', type: 'number', label: 'Max tags', def: 30 }],
    fn: (s, o) => { const items = (o.split === 'word' ? s.split(/[\s,;]+/) : s.split(/[\n,;]+|(?=#)/)).map((x) => x.trim()).filter(Boolean); const seen = new Set(); const out = [];
      for (const it of items) { const tg = hashtagify(it, o.style); if (tg.length < 2) continue; const k = tg.toLowerCase(); if (seen.has(k)) continue; seen.add(k); out.push(tg); }
      const lim = out.slice(0, +o.max || 30); return { text: lim.join(o.sep), stats: [['Hashtags', lim.length], ['Duplicates removed', items.length - out.length], ['Characters', lim.join(o.sep).length]] }; },
  },
  'thread-splitter': {
    sample: 'Most advice about productivity is backwards. It tells you to do more, faster. But the people I admire most do less, deliberately. They protect long, quiet blocks of time. They say no to almost everything. They finish things.\n\nHere is what I learned after a year of trying it myself. First, the calendar is a budget, not a wish list. Every meeting has a cost that is paid in focus. Second, writing things down beats remembering them. Third, rest is part of the work, not a reward for it.\n\nIf you take one thing from this: pick one project, and give it your best hours for a month. Then look back.',
    layout: 'stack', inHeight: 220,
    opts: [{ k: 'plat', type: 'select', label: 'Platform', options: [['280', 'X (280)'], ['500', 'Threads (500)'], ['300', 'Bluesky (300)'], ['500m', 'Mastodon (500)'], ['custom', 'Custom']], dropdown: true }, { k: 'max', type: 'number', label: 'Max characters', def: 280, show: (v) => v.plat === 'custom' }, { k: 'num', type: 'select', label: 'Numbering', options: [['slash', '1/5'], ['emoji', '🧵 1.'], ['none', 'None']] }],
    fn: (s, o) => {
      const max = o.plat === 'custom' ? +o.max || 280 : parseInt(o.plat, 10); const size = o.plat === '280' ? xLength : graphemes; let posts = splitThread(s, max, o.num, null, size); posts = splitThread(s, max, o.num, posts.length, size);
      const N = posts.length; const out = posts.map((p, i) => (o.num === 'slash' ? `${p} ${i + 1}/${N}` : o.num === 'emoji' ? `${i === 0 ? '🧵 ' : ''}${i + 1}. ${p}` : p));
      return { list: out, listTitle: `${N} posts · each ≤ ${max} characters`, text: out.join('\n\n———\n\n'), label: 'All posts' };
    },
  },
};
