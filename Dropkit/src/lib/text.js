// Text helpers shared by several tool definitions.

const seg = (granularity) => { try { return new Intl.Segmenter(undefined, { granularity }); } catch { return null; } };
let gSeg, wSeg;
/** What a person sees as one character: 👨‍👩‍👧 and नि each count once. */
export const graphemes = (s) => { gSeg ??= seg('grapheme'); return gSeg ? Array.from(gSeg.segment(s), (x) => x.segment) : [...s]; };
/** Words in any script. Combining marks stay with their letters; Chinese, Japanese and Thai have no spaces, so the browser splits those. */
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
export function wordsOf(s) {
  const w = s.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}\u200C\u200D]*(?:[’'\-.](?=[\p{L}\p{N}])[\p{L}\p{N}\p{M}\u200C\u200D]+)*/gu) ?? [];
  if (!NO_SPACES.test(s)) return w;
  wSeg ??= seg('word'); if (!wSeg) return w;
  return w.flatMap((x) => (NO_SPACES.test(x) ? Array.from(wSeg.segment(x)).filter((y) => y.isWordLike).map((y) => y.segment) : [x]));
}
/** Phone numbers in common formats, including +91 98765 43210 and +919876543210. Skips dates, decimals and longer digit runs. */
const PHONE = /(?<![\w.+/-])(?:(?:\+|00)\d{1,3}[\s.-]?)?(?:\(\d{1,5}\)[ .-]?)?\d{2,12}(?:[ .-]\d{2,6}){0,4}(?![\w/]|[.-]\d)/g;
const isPhone = (m) => { const d = m.replace(/\D/g, ''); return d.length >= 7 && d.length <= 15 && !/^\d{4}[-.]\d{2}[-.]\d{2}$|^\d{2}[-.]\d{2}[-.]\d{4}$|^\d+\.\d+$/.test(m) && (/^\+|^00/.test(m) || /[\s().-]/.test(m) || d.length >= 10); };
export const findPhones = (s) => (s.match(PHONE) ?? []).filter(isPhone);
export const replacePhones = (s, f) => s.replace(PHONE, (m) => (isPhone(m) ? f(m) : m));

export const splitWords = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/[_\-./\\]+/g, ' ').trim().split(/\s+/).filter(Boolean);
export const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'nor', 'of', 'on', 'or', 'the', 'to', 'up', 'vs', 'via', 'with']);
const perLine = (f) => (s) => s.split('\n').map(f).join('\n');
export const CASES = {
  camel: perLine((s) => splitWords(s).map((w, i) => (i ? cap(w) : w.toLowerCase())).join('')),
  pascal: perLine((s) => splitWords(s).map(cap).join('')),
  snake: perLine((s) => splitWords(s).map((w) => w.toLowerCase()).join('_')),
  kebab: perLine((s) => splitWords(s).map((w) => w.toLowerCase()).join('-')),
  constant: perLine((s) => splitWords(s).map((w) => w.toUpperCase()).join('_')),
  dot: perLine((s) => splitWords(s).map((w) => w.toLowerCase()).join('.')),
  path: perLine((s) => splitWords(s).map((w) => w.toLowerCase()).join('/')),
  lower: (s) => s.toLowerCase(),
  upper: (s) => s.toUpperCase(),
  title: (s) => s.toLowerCase().replace(/[\p{L}\p{N}’']+/gu, (w, i, all) => {
    const first = i === 0 || /[\n.:!?]\s*$/.test(all.slice(0, i));
    return !first && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1);
  }),
  sentence: (s) => s.toLowerCase().replace(/(^\s*|[.!?]\s+|\n\s*)(\p{L})/gu, (m, p, c) => p + c.toUpperCase()).replace(/\bi\b/g, 'I'),
};

const LATIN = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', þ: 'th', ł: 'l', ı: 'i', Æ: 'AE', Œ: 'OE', Ø: 'O', Đ: 'D', Ð: 'D', Þ: 'Th', Ł: 'L' };
export function slugify(s, sep = '-', lower = true, ascii = true) {
  let r = s.normalize('NFKD').replace(/[̀-ͯ]/g, '').normalize('NFC').replace(/[ßæœøđðþłıÆŒØĐÐÞŁ]/g, (c) => LATIN[c]).replace(/(\p{L})[’'](?=\p{L})/gu, '$1')
    .replace(/&/g, ' and ').replace(ascii ? /[^A-Za-z0-9]+/g : /[^\p{L}\p{N}\p{M}]+/gu, sep).replace(new RegExp(`^\\${sep}+|\\${sep}+$`, 'g'), '');
  return lower ? r.toLowerCase() : r;
}

/* ---------- Unicode fancy text ---------- */
const range = (capBase, lowBase, digitBase, exc = {}) => (ch) => {
  if (exc[ch]) return exc[ch];
  const c = ch.charCodeAt(0);
  if (c >= 65 && c <= 90 && capBase) return String.fromCodePoint(capBase + c - 65);
  if (c >= 97 && c <= 122 && lowBase) return String.fromCodePoint(lowBase + c - 97);
  if (c >= 48 && c <= 57 && digitBase) return String.fromCodePoint(digitBase + c - 48);
  return ch;
};
const SC = { B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ', e: 'ℯ', g: 'ℊ', o: 'ℴ' };
const FR = { C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' };
const DS = { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' };
const SMALLCAPS = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀsᴛᴜᴠᴡxʏᴢ';
const UPSIDE = { a: 'ɐ', b: 'q', c: 'ɔ', d: 'p', e: 'ǝ', f: 'ɟ', g: 'ƃ', h: 'ɥ', i: 'ı', j: 'ɾ', k: 'ʞ', l: 'l', m: 'ɯ', n: 'u', o: 'o', p: 'd', q: 'b', r: 'ɹ', s: 's', t: 'ʇ', u: 'n', v: 'ʌ', w: 'ʍ', x: 'x', y: 'ʎ', z: 'z',
  A: '∀', B: 'ᗺ', C: 'Ɔ', D: 'ᗡ', E: 'Ǝ', F: 'Ⅎ', G: '⅁', H: 'H', I: 'I', J: 'ſ', K: 'ꓘ', L: '˥', M: 'W', N: 'N', O: 'O', P: 'Ԁ', Q: 'Ό', R: 'ꓤ', S: 'S', T: '⊥', U: '∩', V: 'Λ', W: 'M', X: 'X', Y: '⅄', Z: 'Z',
  1: 'Ɩ', 2: 'ᄅ', 3: 'Ɛ', 4: 'ㄣ', 5: 'ϛ', 6: '9', 7: 'ㄥ', 8: '8', 9: '6', 0: '0', '.': '˙', ',': "'", "'": ',', '"': '„', '?': '¿', '!': '¡', '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '&': '⅋', _: '‾' };
const circled = (ch) => {
  const c = ch.charCodeAt(0);
  if (c >= 65 && c <= 90) return String.fromCodePoint(0x24b6 + c - 65);
  if (c >= 97 && c <= 122) return String.fromCodePoint(0x24d0 + c - 97);
  if (c === 48) return '⓪';
  if (c >= 49 && c <= 57) return String.fromCodePoint(0x2460 + c - 49);
  return ch;
};
const capsOnly = (base) => (ch) => { const u = ch.toUpperCase().charCodeAt(0); return u >= 65 && u <= 90 ? String.fromCodePoint(base + u - 65) : ch; };
const mark = (m) => (s) => [...s].map((c) => (c.trim() ? c + m : c)).join('');
const mapper = (f) => (s) => [...s].map(f).join('');

export const FANCY = {
  bold: ['Bold (serif)', mapper(range(0x1d400, 0x1d41a, 0x1d7ce))],
  italic: ['Italic (serif)', mapper(range(0x1d434, 0x1d44e, 0, { h: 'ℎ' }))],
  boldItalic: ['Bold italic', mapper(range(0x1d468, 0x1d482))],
  sansBold: ['Bold (sans)', mapper(range(0x1d5d4, 0x1d5ee, 0x1d7ec))],
  sansItalic: ['Italic (sans)', mapper(range(0x1d608, 0x1d622))],
  sansBoldItalic: ['Bold italic (sans)', mapper(range(0x1d63c, 0x1d656))],
  sans: ['Sans-serif', mapper(range(0x1d5a0, 0x1d5ba, 0x1d7e2))],
  script: ['Script', mapper(range(0x1d49c, 0x1d4b6, 0, SC))],
  boldScript: ['Bold script', mapper(range(0x1d4d0, 0x1d4ea))],
  fraktur: ['Fraktur', mapper(range(0x1d504, 0x1d51e, 0, FR))],
  boldFraktur: ['Bold fraktur', mapper(range(0x1d56c, 0x1d586))],
  double: ['Double-struck', mapper(range(0x1d538, 0x1d552, 0x1d7d8, DS))],
  mono: ['Monospace', mapper(range(0x1d670, 0x1d68a, 0x1d7f6))],
  fullwidth: ['Ｆｕｌｌｗｉｄｔｈ', (s) => [...s].map((c) => (c === ' ' ? '　' : range(0xff21, 0xff41, 0xff10)(c))).join('')],
  circled: ['Circled', mapper(circled)],
  negCircled: ['Negative circled', mapper(capsOnly(0x1f150))],
  squared: ['Squared', mapper(capsOnly(0x1f130))],
  negSquared: ['Negative squared', mapper(capsOnly(0x1f170))],
  parenthesized: ['Parenthesized', mapper((c) => { const l = c.toLowerCase().charCodeAt(0); return l >= 97 && l <= 122 ? String.fromCodePoint(0x249c + l - 97) : c; })],
  smallCaps: ['Small caps', mapper((c) => { const l = c.toLowerCase().charCodeAt(0); return l >= 97 && l <= 122 ? SMALLCAPS[l - 97] : c; })],
  upsideDown: ['Upside down', (s) => [...s].map((c) => UPSIDE[c] ?? c).reverse().join('')],
  mirrored: ['Reversed', (s) => graphemes(s).reverse().join('')],
  strike: ['Strikethrough', mark('̶')],
  underline: ['Underline', mark('̲')],
  doubleUnderline: ['Double underline', mark('̳')],
  slash: ['Slashed', mark('̸')],
  overline: ['Overline', mark('̅')],
  dotted: ['Dotted above', mark('̇')],
  wide: ['W i d e', (s) => [...s].join(' ')],
  sparkle: ['Sparkles', (s) => `✨ ${s} ✨`],
};

const REV = {}, REV_UP = {};
[...SMALLCAPS].forEach((c, i) => (REV[c] = String.fromCharCode(97 + i)));
Object.entries(UPSIDE).forEach(([k, v]) => { REV_UP[v] ??= k; });
export function fancyToPlain(s) {
  const isUpside = [...s].filter((c) => 'ɐɔǝɟƃɥɾʞɯɹʇʌʍʎ∀ᗺƆᗡƎℲ⅁ſꓘ˥Ԁ⊥∩Λ⅄'.includes(c)).length > 1;
  let r = s.replace(/[̶̸̲̳̅̇]/g, '').normalize('NFKC');
  r = r.replace(/[\u{1F130}-\u{1F149}]/gu, (c) => String.fromCharCode(65 + c.codePointAt(0) - 0x1f130))
    .replace(/[\u{1F150}-\u{1F169}]/gu, (c) => String.fromCharCode(65 + c.codePointAt(0) - 0x1f150))
    .replace(/[\u{1F170}-\u{1F189}]/gu, (c) => String.fromCharCode(65 + c.codePointAt(0) - 0x1f170))
    .replace(/\(([a-z])\)/g, '$1');
  // Turned letters reuse ordinary ones (u ↔ n, p ↔ d), so only undo them when the text really is upside down.
  return isUpside ? [...r].map((c) => REV_UP[c] ?? c).reverse().join('') : [...r].map((c) => REV[c] ?? c).join('');
}

export const MORSE = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...', ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', _: '..--.-', '"': '.-..-.', $: '...-..-', '@': '.--.-.' };

export async function mdToHtml(md) {
  const [{ marked }, { default: DOMPurify }] = await Promise.all([import('marked'), import('dompurify')]);
  return DOMPurify.sanitize(await marked.parse(md, { gfm: true, breaks: false }));
}
export async function sanitize(html) {
  const { default: DOMPurify } = await import('dompurify');
  return DOMPurify.sanitize(html);
}
export const ghAnchor = (s) => s.toLowerCase().trim().replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '').replace(/\s/g, '-');
