// Transform-engine definitions for security tools.
import { randInt, bytesToHex, bytesToB64, b64url, baseName } from '../../lib/util.js';
import { encryptBytes, decryptBytes, encryptText, decryptText, generateKeyPair } from '../../lib/crypto.js';
import { replacePhones } from '../../lib/text.js';
import { WORDS } from '../../lib/words.js';

const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
const SETS = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', symbols: '!@#$%^&*()-_=+[]{};:,.<>/?~' };
const count = { k: 'n', type: 'number', label: 'How many', def: 5 };
const N = (o, max = 200) => Math.min(max, Math.max(1, +o.n || 1));
const luhn = (d) => { let s = 0; [...d].reverse().forEach((c, i) => { let x = +c; if (i % 2) { x *= 2; if (x > 9) x -= 9; } s += x; }); return s % 10 === 0; };

export const defs = {
  'text-redactor': {
    sample: 'Hi, I’m Ada Lovelace (ada@example.com, +44 20 7946 0958). Card 4111 1111 1111 1111, IBAN GB82 WEST 1234 5698 7654 32, SSN 123-45-6789, server 10.0.0.12. PAN ABCDE1234F, Aadhaar 2345 6789 0123, mobile +919876543210.',
    opts: [{ k: 'email', type: 'check', label: 'Emails', def: true }, { k: 'phone', type: 'check', label: 'Phone numbers', def: true }, { k: 'card', type: 'check', label: 'Card numbers (Luhn-checked)', def: true },
      { k: 'iban', type: 'check', label: 'IBANs', def: true }, { k: 'ssn', type: 'check', label: 'US SSNs', def: true }, { k: 'india', type: 'check', label: 'Aadhaar and PAN (India)', def: true }, { k: 'ip', type: 'check', label: 'IP addresses', def: true }, { k: 'url', type: 'check', label: 'URLs' },
      { k: 'words', label: 'Also redact (comma-separated names/words)', def: 'Ada Lovelace', wide: true },
      { k: 'style', type: 'select', label: 'Replace with', options: [['block', '█████'], ['label', '[EMAIL]'], ['stars', '*****']] }],
    fn: (s, o) => {
      let n = 0;
      const rep = (label) => (m) => { n++; return o.style === 'label' ? `[${label}]` : (o.style === 'stars' ? '*' : '█').repeat(Math.max(4, Math.min(m.length, 16))); };
      let r = s;
      if (o.words) o.words.split(',').map((w) => w.trim()).filter(Boolean).forEach((w) => { r = r.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), rep('REDACTED')); });
      if (o.email) r = r.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, rep('EMAIL'));
      if (o.url) r = r.replace(/\bhttps?:\/\/[^\s)]+/g, rep('URL'));
      if (o.iban) r = r.replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g, rep('IBAN'));
      if (o.card) r = r.replace(/\b(?:\d[ -]?){12,18}\d\b/g, (m) => (luhn(m.replace(/\D/g, '')) ? rep('CARD')(m) : m));
      if (o.ssn) r = r.replace(/\b\d{3}-\d{2}-\d{4}\b/g, rep('SSN'));
      if (o.india) r = r.replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, rep('PAN')).replace(/(?<![\d+-])[2-9]\d{3}([ -]?)\d{4}\1\d{4}(?![\d-])/g, rep('AADHAAR'));
      if (o.ip) r = r.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, rep('IP')).replace(/(?<![\w:])(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}(?![\w:])|(?<![\w:])(?:[0-9a-f]{1,4}:){1,6}(?::[0-9a-f]{1,4}){1,6}(?![\w:])/gi, rep('IP'));
      if (o.phone) r = replacePhones(r, rep('PHONE'));
      return { text: r, label: `${n} item${n === 1 ? '' : 's'} redacted` };
    },
  },
  'passphrase-generator': {
    in: 'none', regen: true,
    opts: [{ k: 'words', type: 'range', label: 'Words', min: 3, max: 12, def: 5 }, { k: 'sep', type: 'select', label: 'Separator', options: [['-', 'Hyphen'], [' ', 'Space'], ['.', 'Dot'], ['_', 'Underscore'], ['', 'None']], dropdown: true },
      count, { k: 'cap', type: 'check', label: 'Capitalize' }, { k: 'num', type: 'check', label: 'Add a number' }],
    fn: (_, o) => {
      const one = () => { const w = Array.from({ length: o.words }, () => { const x = WORDS[randInt(WORDS.length)]; return o.cap ? x[0].toUpperCase() + x.slice(1) : x; }); if (o.num) w.splice(randInt(w.length + 1), 0, String(randInt(100))); return w.join(o.sep); };
      const bits = o.words * Math.log2(WORDS.length) + (o.num ? Math.log2(100 * (o.words + 1)) : 0);
      const list = Array.from({ length: N(o, 50) }, one);
      return { big: ['Passphrase', list[0]], list: list.slice(1), listTitle: `More · ~${Math.round(bits)} bits each (${WORDS.length.toLocaleString()}-word list)` };
    },
  },
  'random-string': {
    in: 'none', regen: true,
    opts: [{ k: 'len', type: 'number', label: 'Length', def: 24 }, count, { k: 'lower', type: 'check', label: 'a-z', def: true }, { k: 'upper', type: 'check', label: 'A-Z', def: true }, { k: 'digits', type: 'check', label: '0-9', def: true }, { k: 'symbols', type: 'check', label: 'Symbols' },
      { k: 'custom', label: 'Custom characters (overrides)', placeholder: 'e.g. ACGT' }],
    fn: (_, o) => { const pool = o.custom ? [...new Set(o.custom)].join('') : Object.keys(SETS).filter((k) => o[k]).map((k) => SETS[k]).join(''); if (pool.length < 2) return { error: 'Choose at least two characters.' };
      const len = Math.min(4096, Math.max(1, +o.len || 1));
      return { list: Array.from({ length: N(o) }, () => Array.from({ length: len }, () => pool[randInt(pool.length)]).join('')), listTitle: `~${Math.round(len * Math.log2(pool.length))} bits each` }; },
  },
  'secret-generator': {
    in: 'none', regen: true, opts: [{ k: 'bytes', type: 'select', label: 'Size', options: [['16', '128-bit'], ['32', '256-bit'], ['64', '512-bit']], def: '32' }],
    fn: (_, o) => { const b = rand(+o.bytes); return { rows: [['Hex', bytesToHex(b)], ['Base64', bytesToB64(b)], ['Base64URL', b64url(b)], ['.env line', `SECRET_KEY=${b64url(b)}`]] }; },
  },
  'random-hex': {
    in: 'none', regen: true, opts: [{ k: 'len', type: 'number', label: 'Hex characters', def: 32 }, count, { k: 'upper', type: 'check', label: 'Uppercase' }, { k: 'prefix', type: 'check', label: '0x prefix' }],
    fn: (_, o) => ({ list: Array.from({ length: N(o) }, () => { const len = Math.min(4096, Math.max(1, Math.floor(+o.len) || 32)); let h = bytesToHex(rand(Math.ceil(len / 2))).slice(0, len); if (o.upper) h = h.toUpperCase(); return (o.prefix ? '0x' : '') + h; }) }),
  },
  'random-base64': {
    in: 'none', regen: true, opts: [{ k: 'bytes', type: 'number', label: 'Bytes', def: 32 }],
    fn: (_, o) => { const b = rand(Math.min(4096, Math.max(1, +o.bytes || 32))); return { rows: [['Hex', bytesToHex(b)], ['Base64', bytesToB64(b)], ['Base64URL', b64url(b)]] }; },
  },
  'pin-generator': {
    in: 'none', regen: true, opts: [{ k: 'len', type: 'range', label: 'Digits', min: 3, max: 12, def: 4 }, count, { k: 'weak', type: 'check', label: 'Avoid weak PINs (1234, 0000, 1990…)', def: true }],
    fn: (_, o) => { const weak = (p) => /^(\d)\1+$/.test(p) || '0123456789012'.includes(p) || '9876543210987'.includes(p) || /^(19|20)\d\d$/.test(p);
      const one = () => { let p; do p = Array.from({ length: o.len }, () => randInt(10)).join(''); while (o.weak && weak(p)); return p; };
      return { list: Array.from({ length: N(o) }, one) }; },
  },
  'file-hash': {
    in: 'file', opts: [{ k: 'expect', label: 'Expected hash to verify (optional)', mono: true, wide: true }],
    fn: async (f, o) => {
      const buf = await f.arrayBuffer(); const rows = [];
      for (const a of ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']) rows.push([a, bytesToHex(await crypto.subtle.digest(a, buf))]);
      const exp = o.expect.trim().toLowerCase().replace(/^sha\d*[:-]?/, '');
      const match = exp && rows.find(([, h]) => h === exp);
      return { rows, note: exp ? (match ? `✓ Matches ${match[0]}` : '✗ Does not match any hash: the file may be corrupted or different.') : null, noteKind: match ? 'ok' : null };
    },
  },
  'encrypt-file': {
    in: 'file', live: false, button: 'Encrypt', opts: [{ k: 'pw', type: 'password', label: 'Password' }, { k: 'pw2', type: 'password', label: 'Repeat password' }],
    fn: async (f, o) => { if (o.pw !== o.pw2) return { error: 'Passwords don’t match.' }; if ((o.pw ?? '').length < 8) return { error: 'Use at least 8 characters.' };
      const out = await encryptBytes(new Uint8Array(await f.arrayBuffer()), o.pw);
      return { note: 'Encrypted with AES-256-GCM (PBKDF2-SHA256, 600,000 iterations). Without the password the file can’t be recovered.', noteKind: 'ok', downloads: [[new Blob([out]), `${f.name}.enc`]] }; },
  },
  'decrypt-file': {
    in: 'file', live: false, button: 'Decrypt', opts: [{ k: 'pw', type: 'password', label: 'Password' }],
    fn: async (f, o) => { const out = await decryptBytes(await f.arrayBuffer(), o.pw); return { note: '✓ Decrypted', noteKind: 'ok', downloads: [[new Blob([out]), f.name.replace(/\.enc$/, '') || 'decrypted']] }; },
  },
  'encrypt-text': {
    sample: 'Meet at the usual place at 7.', live: false, button: 'Encrypt', layout: 'stack', inHeight: 140, opts: [{ k: 'pw', type: 'password', label: 'Password' }],
    fn: async (s, o) => ({ text: await encryptText(s, o.pw), label: 'Encrypted (Base64): share this, and the password separately' }),
  },
  'decrypt-text': { sample: '', live: false, button: 'Decrypt', layout: 'stack', inHeight: 140, opts: [{ k: 'pw', type: 'password', label: 'Password' }], fn: async (s, o) => ({ text: await decryptText(s, o.pw), label: 'Decrypted message' }) },
  'key-pair-generator': {
    in: 'none', live: false, button: 'Generate key pair',
    opts: [{ k: 'type', type: 'select', label: 'Type', options: [['ed25519', 'Ed25519'], ['ecdsa', 'ECDSA P-256'], ['rsa', 'RSA']] }, { k: 'bits', type: 'select', label: 'RSA size', options: ['2048', '3072', '4096'], show: (v) => v.type === 'rsa' }, { k: 'comment', label: 'Comment', def: 'me@laptop' }],
    fn: async (_, o) => { const k = await generateKeyPair(o.type, o.bits, o.comment);
      return { rows: [['OpenSSH public key', k.sshPub], ['Fingerprint', k.fingerprint]], text: `${k.spkiPem}\n${k.pkcs8Pem}\n// Public JWK\n${JSON.stringify(k.jwkPub, null, 2)}\n\n// Private JWK\n${JSON.stringify(k.jwkPriv, null, 2)}`, label: 'PEM (SPKI / PKCS#8) and JWK',
        downloads: [[new Blob([k.pkcs8Pem]), `${o.type}_private.pem`], [new Blob([k.spkiPem]), `${o.type}_public.pem`]] }; },
  },
  'ssh-key-generator': {
    in: 'none', live: false, button: 'Generate SSH key',
    opts: [{ k: 'type', type: 'select', label: 'Type', options: [['ed25519', 'Ed25519 (recommended)'], ['rsa', 'RSA 4096'], ['ecdsa', 'ECDSA P-256']] }, { k: 'comment', label: 'Comment (usually your email)', def: 'me@example.com' }],
    fn: async (_, o) => { const k = await generateKeyPair(o.type, 4096, o.comment); const name = { ed25519: 'id_ed25519', rsa: 'id_rsa', ecdsa: 'id_ecdsa' }[o.type];
      return { rows: [['Public key (add to GitHub → Settings → SSH keys)', k.sshPub], ['Fingerprint', k.fingerprint], ['Install', `mv ~/Downloads/${name}* ~/.ssh/ && chmod 600 ~/.ssh/${name}`]],
        text: k.sshPriv, label: `Private key (${name}): keep it secret, not passphrase-protected`,
        downloads: [[new Blob([k.sshPriv]), name, `Download ${name}`], [new Blob([k.sshPub + '\n']), `${name}.pub`, `Download ${name}.pub`]] }; },
  },
  'rsa-key-generator': {
    in: 'none', live: false, button: 'Generate RSA keys',
    opts: [{ k: 'bits', type: 'select', label: 'Key size', options: [['2048', '2048-bit'], ['3072', '3072-bit'], ['4096', '4096-bit']] }],
    fn: async (_, o) => { const k = await generateKeyPair('rsa', o.bits); return { text: `${k.spkiPem}\n${k.pkcs8Pem}`, label: `RSA-${o.bits} (public SPKI, private PKCS#8)`, downloads: [[new Blob([k.pkcs8Pem]), 'private.pem'], [new Blob([k.spkiPem]), 'public.pem']] }; },
  },
};
export { baseName };
