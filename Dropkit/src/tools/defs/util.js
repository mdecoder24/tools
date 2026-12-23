// Transform-engine definitions for utility generators: QR payloads, barcodes, randomness.
import { createElement as h } from 'react';
import { randInt, shuffle } from '../../lib/util.js';

/* ---------- shared helpers ---------- */
const svgToPng = async (svg, scale = 3, bg = null) => {
  const img = new Image(); const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error('Could not render the image.')); img.src = url; });
    const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    const g = c.getContext('2d'); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); } g.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob(r, 'image/png'));
  } finally { URL.revokeObjectURL(url); }
};
const svgView = (svg, max = 340) => h('div', { className: 'panel', style: { textAlign: 'center', background: '#fff', borderRadius: 12 } },
  h('div', { style: { maxWidth: max, margin: '0 auto' }, dangerouslySetInnerHTML: { __html: svg } }));

async function qrResult(payload, o, base) {
  if (!payload) return { error: 'Fill in the fields above.' };
  const QR = (await import('qrcode')).default;
  const opts = { errorCorrectionLevel: o.ecl ?? 'M', margin: 2, color: { dark: o.fg ?? '#000000', light: o.bg ?? '#ffffff' } };
  let svg; try { svg = await QR.toString(payload, { ...opts, type: 'svg' }); } catch (e) { return { error: e.message }; }
  const png = await (await fetch(await QR.toDataURL(payload, { ...opts, width: 1024 }))).blob();
  return { custom: svgView(svg), downloads: [[png, `${base}.png`, 'Download PNG'], [new Blob([svg], { type: 'image/svg+xml' }), `${base}.svg`, 'SVG']], text: payload, label: 'Encoded payload' };
}
const qrStyle = [
  { k: 'fg', type: 'color', label: 'Foreground', def: '#000000' },
  { k: 'bg', type: 'color', label: 'Background', def: '#ffffff' },
  { k: 'ecl', type: 'select', label: 'Error correction', def: 'M', options: [['L', 'Low (7%)'], ['M', 'Medium (15%)'], ['Q', 'Quartile (25%)'], ['H', 'High (30%)']] },
];
const wifiEsc = (s) => String(s).replace(/([\\;,:"])/g, '\\$1');
const vEsc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

/* ---------- barcodes ---------- */
const eanCheck = (digits) => { const d = digits.split('').map(Number); const s = d.reduce((a, x, i) => a + x * ((d.length - i) % 2 ? 3 : 1), 0); return (10 - (s % 10)) % 10; };
async function barcode(value, format, o) {
  const JsBarcode = (await import('jsbarcode')).default;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  try {
    JsBarcode(svg, value, { format, width: +o.bw || 2, height: +o.bh || 100, displayValue: o.text !== false, fontSize: 18, margin: 12, lineColor: o.fg ?? '#000', background: o.bg ?? '#fff', font: 'monospace' });
  } catch (e) { return { error: typeof e === 'string' ? e : `“${value}” is not valid for ${format}. ${e?.message ?? ''}`.trim() }; }
  if (svg.getAttribute('width') == null) return { error: `“${value}” is not valid for ${format}.` };
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const xml = new XMLSerializer().serializeToString(svg);
  const png = await svgToPng(xml, 3, o.bg ?? '#fff');
  return { custom: svgView(xml, 520), downloads: [[png, `barcode-${format}.png`, 'Download PNG'], [new Blob([xml], { type: 'image/svg+xml' }), `barcode-${format}.svg`, 'SVG']] };
}
const barStyle = [
  { k: 'bw', type: 'range', label: 'Bar width', def: 2, min: 1, max: 4, step: 1 },
  { k: 'bh', type: 'range', label: 'Height', def: 100, min: 40, max: 200, step: 5 },
  { k: 'fg', type: 'color', label: 'Bars', def: '#000000' },
  { k: 'bg', type: 'color', label: 'Background', def: '#ffffff' },
  { k: 'text', type: 'check', label: 'Show digits under the bars', def: true },
];
function gtin(len, label) {
  return {
    in: 'text', sample: len === 13 ? '590123412345' : '03600029145', inLabel: `${len - 1} digits (check digit added) or all ${len}`, inHeight: 60, layout: 'stack',
    opts: barStyle,
    fn: async (s, o) => {
      const d = s.replace(/[\s-]/g, '');
      if (!/^\d+$/.test(d)) return { error: 'Use digits only.' };
      if (d.length !== len - 1 && d.length !== len) return { error: `${label} needs ${len - 1} or ${len} digits; you entered ${d.length}.` };
      const body = d.slice(0, len - 1); const c = eanCheck(body);
      if (d.length === len && +d[len - 1] !== c) return { error: `Check digit should be ${c}, not ${d[len - 1]}. The correct code is ${body}${c}.` };
      const r = await barcode(body + c, len === 13 ? 'EAN13' : 'UPC', o);
      return r.error ? r : { ...r, note: `Full code: ${body}${c} (check digit ${c}).`, noteKind: 'ok' };
    },
  };
}

// [example, what the format accepts]
const BAR = {
  CODE39: [null, 'capital letters, digits, spaces and - . $ / + %'], EAN13: ['590123412345', '12 digits, or 13 with the check digit'], EAN8: ['9638507', '7 digits, or 8 with the check digit'], UPC: ['03600029145', '11 digits, or 12 with the check digit'],
  ITF14: ['1540014128876', '13 digits, or 14 with the check digit'], MSI: ['1234567', 'digits only'], pharmacode: ['1234', 'a number from 3 to 131070'], codabar: ['A40156B', 'digits and - $ : / . +, optionally starting and ending with A to D'],
};

/* ---------- randomness ---------- */
const rnd = () => { const a = new Uint32Array(2); crypto.getRandomValues(a); return (a[0] * 2 ** 21 + (a[1] >>> 11)) / 2 ** 53; };
const NAMES = {
  first: 'Ada Aiden Akira Alba Alma Amara Amir Ana Anya Arjun Aria Ari Asha Ava Axel Aya Bea Ben Bianca Bo Caleb Camila Carmen Cleo Dara Dev Diego Dina Elena Eli Elif Emma Enzo Ethan Eva Ezra Farah Felix Finn Freya Gia Grace Hana Hugo Ibrahim Ines Iris Isaac Ivy Jade Jasper Jonas Juno Kai Kenji Kira Lara Leila Leo Lina Lola Luca Luna Maya Mateo Mia Milo Mina Nadia Naomi Nia Nico Noah Nora Olive Omar Oscar Pablo Priya Quinn Rafael Rania Remy Rhea Rosa Ruby Sami Sara Selin Sofia Tara Teo Theo Uma Vera Wren Yara Yusuf Zara Zoe'.split(' '),
  last: 'Abbott Adeyemi Alvarez Andersen Bauer Becker Bianchi Chen Costa Dahl Diaz Dubois Edwards Eriksen Fischer Fontaine Garcia Gupta Haddad Hansen Ito Jensen Kaur Khan Kim Kowalski Larsen Lopez Martin Meyer Moreau Nakamura Nguyen Novak Okafor Olsen Park Patel Petrov Quinn Reyes Rossi Santos Schmidt Silva Tanaka Torres Ueda Varga Wagner Walsh Weber Yilmaz Young Zhang'.split(' '),
  fantasy: { a: 'Ael Bryn Cal Dra Eld Fae Gal Hal Ith Kael Lor Mor Nym Or Quel Ryn Syl Tha Ul Vael Wyn Xan Yr Zeph'.split(' '), b: 'adan aris ath dor driel en eth ia ion ira is oth rin riel thas vyn wen wyn yth'.split(' ') },
  pet: 'Biscuit Bean Clover Cookie Dot Ember Fig Ginger Hazel Juniper Kiwi Mango Maple Miso Muffin Nacho Noodle Olive Pepper Pickle Pip Pumpkin Rocket Sage Scout Sprout Taco Tofu Waffle Ziggy'.split(' '),
  adj: 'Amber Bold Bright Brave Calm Clever Cosmic Crimson Daring Electric Fierce Golden Hidden Iron Jade Lucky Lunar Mighty Neon Noble Quiet Rapid Silent Silver Solar Swift Velvet Wild'.split(' '),
  noun: 'Badger Comet Falcon Fox Harbor Hawk Lantern Lynx Meteor Otter Owl Panda Phoenix Pine Raven River Rocket Sparrow Summit Tiger Voyager Wolf'.split(' '),
};
const pick = (a) => a[randInt(a.length)];
const listOf = (s) => s.split(/\r?\n|,(?![^"]*")/).map((x) => x.trim()).filter(Boolean);

function dieSvg(n, size = 64) {
  const P = { 1: [[2, 2]], 2: [[1, 1], [3, 3]], 3: [[1, 1], [2, 2], [3, 3]], 4: [[1, 1], [3, 1], [1, 3], [3, 3]], 5: [[1, 1], [3, 1], [2, 2], [1, 3], [3, 3]], 6: [[1, 1], [3, 1], [1, 2], [3, 2], [1, 3], [3, 3]] }[n];
  return h('svg', { width: size, height: size, viewBox: '0 0 40 40', key: Math.random() },
    h('rect', { x: 1, y: 1, width: 38, height: 38, rx: 7, fill: '#fff', stroke: '#111', strokeWidth: 2 }),
    ...P.map(([x, y], i) => h('circle', { key: i, cx: x * 10, cy: y * 10, r: 3.6, fill: n === 1 ? '#d22' : '#111' })));
}

export const defs = {
  'wifi-qr': {
    in: 'none', live: true,
    opts: [
      { k: 'ssid', type: 'text', label: 'Network name (SSID)', def: 'MyHomeWiFi' },
      { k: 'sec', type: 'select', label: 'Security', def: 'WPA', options: [['WPA', 'WPA / WPA2 / WPA3'], ['WEP', 'WEP'], ['nopass', 'None (open)']] },
      { k: 'pass', type: 'text', label: 'Password', def: 'sample-password', show: (v) => v.sec !== 'nopass' },
      { k: 'hidden', type: 'check', label: 'Hidden network', def: false },
      ...qrStyle,
    ],
    fn: (_, o) => {
      if (!o.ssid) return { error: 'Enter the network name.' };
      if (o.sec !== 'nopass' && !o.pass) return { error: 'Enter the Wi-Fi password, or choose “None (open)”.' };
      const p = `WIFI:T:${o.sec};S:${wifiEsc(o.ssid)};${o.sec !== 'nopass' ? `P:${wifiEsc(o.pass)};` : ''}${o.hidden ? 'H:true;' : ''};`;
      return qrResult(p, o, `wifi-${o.ssid.replace(/\W+/g, '-')}`).then((r) => ({ ...r, note: 'Point a phone camera at the code to join the network. Nothing is sent anywhere: the code is made in this browser.', noteKind: 'ok' }));
    },
  },
  'vcard-qr': {
    in: 'none', live: true,
    opts: [
      { k: 'first', type: 'text', label: 'First name', def: 'Ada' },
      { k: 'last', type: 'text', label: 'Last name', def: 'Lovelace' },
      { k: 'org', type: 'text', label: 'Company', def: '' },
      { k: 'title', type: 'text', label: 'Job title', def: '' },
      { k: 'tel', type: 'text', label: 'Phone', def: '+1 555 010 2030' },
      { k: 'mobile', type: 'text', label: 'Mobile', def: '' },
      { k: 'email', type: 'text', label: 'Email', def: '' },
      { k: 'url', type: 'text', label: 'Website', def: '' },
      { k: 'adr', type: 'text', label: 'Address (street, city, zip, country)', def: '', wide: true },
      { k: 'note', type: 'text', label: 'Note', def: '', wide: true },
      ...qrStyle,
    ],
    fn: (_, o) => {
      if (!o.first && !o.last && !o.org) return { error: 'Enter at least a name or company.' };
      const L = ['BEGIN:VCARD', 'VERSION:3.0', `N:${vEsc(o.last)};${vEsc(o.first)};;;`, `FN:${vEsc([o.first, o.last].filter(Boolean).join(' ') || o.org)}`];
      if (o.org) L.push(`ORG:${vEsc(o.org)}`); if (o.title) L.push(`TITLE:${vEsc(o.title)}`);
      if (o.tel) L.push(`TEL;TYPE=WORK,VOICE:${o.tel}`); if (o.mobile) L.push(`TEL;TYPE=CELL:${o.mobile}`);
      if (o.email) L.push(`EMAIL;TYPE=INTERNET:${o.email}`); if (o.url) L.push(`URL:${o.url}`);
      if (o.adr) { const p = o.adr.split(',').map((x) => vEsc(x.trim())); L.push(`ADR;TYPE=WORK:;;${p[0] ?? ''};${p[1] ?? ''};;${p[2] ?? ''};${p[3] ?? ''}`); }
      if (o.note) L.push(`NOTE:${vEsc(o.note)}`); L.push('END:VCARD');
      const v = L.join('\r\n');
      return qrResult(v, o, 'contact').then((r) => ({ ...r, downloads: [...(r.downloads ?? []), [new Blob([v], { type: 'text/vcard' }), 'contact.vcf', '.vcf file']] }));
    },
  },
  'barcode-generator': {
    in: 'text', sample: 'KRUDEX-2026', inLabel: 'Value', inHeight: 60, layout: 'stack',
    opts: [{ k: 'format', type: 'select', label: 'Format', def: 'CODE128', options: [['CODE128', 'Code 128 (any text)'], ['CODE39', 'Code 39'], ['EAN13', 'EAN-13'], ['EAN8', 'EAN-8'], ['UPC', 'UPC-A'], ['ITF14', 'ITF-14'], ['MSI', 'MSI'], ['pharmacode', 'Pharmacode'], ['codabar', 'Codabar']] }, ...barStyle],
    fn: async (s, o) => {
      const [ex, rule] = BAR[o.format] ?? []; let v = s.trim(); let note;
      if (!v) return { error: 'Enter a value to encode.' };
      if (v === 'KRUDEX-2026' && ex) { v = ex; note = `Showing the example ${ex}: this format takes ${rule}.`; }
      const r = await barcode(v, o.format, o);
      return r.error ? { error: `“${v}” doesn’t fit this format. It takes ${rule ?? 'plain English letters, digits and symbols'}${ex ? `, for example ${ex}` : ''}.` } : { ...r, note };
    },
  },
  'ean-barcode': gtin(13, 'EAN-13'),
  'upc-barcode': gtin(12, 'UPC-A'),

  'random-number': {
    in: 'none', regen: true, button: 'Generate',
    opts: [
      { k: 'min', type: 'number', label: 'Min', def: 1 }, { k: 'max', type: 'number', label: 'Max', def: 100 },
      { k: 'count', type: 'number', label: 'How many', def: 1, min: 1, max: 10000 },
      { k: 'kind', type: 'select', label: 'Type', def: 'int', options: [['int', 'Whole numbers'], ['dec', 'Decimals']] },
      { k: 'dp', type: 'number', label: 'Decimal places', def: 2, min: 0, max: 10, show: (v) => v.kind === 'dec' },
      { k: 'unique', type: 'check', label: 'No repeats', def: false, show: (v) => v.kind === 'int' },
      { k: 'sort', type: 'check', label: 'Sort results', def: false },
    ],
    fn: (_, o) => {
      let lo = +o.min, hi = +o.max; const n = Math.min(10000, Math.max(1, Math.floor(+o.count || 1)));
      if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { error: 'Enter a valid range.' };
      if (lo > hi) [lo, hi] = [hi, lo];
      let out;
      if (o.kind === 'dec') { const dp = Math.max(0, Math.min(10, +o.dp || 0)); out = Array.from({ length: n }, () => +(lo + rnd() * (hi - lo)).toFixed(dp)); }
      else {
        lo = Math.ceil(lo); hi = Math.floor(hi); const span = hi - lo + 1;
        if (span <= 0) return { error: 'There is no whole number in that range.' };
        if (span > 2 ** 32) return { error: 'Range too large (max about 4.29 billion values).' };
        if (o.unique) {
          if (n > span) return { error: `Only ${span} distinct numbers exist between ${lo} and ${hi}.` };
          const seen = new Set(); out = []; while (out.length < n) { const v = lo + randInt(span); if (!seen.has(v)) { seen.add(v); out.push(v); } }
        } else out = Array.from({ length: n }, () => lo + randInt(span));
      }
      if (o.sort) out.sort((a, b) => a - b);
      return n === 1 ? { big: ['Your number', String(out[0])], note: 'Uses the browser’s cryptographic random generator (crypto.getRandomValues), so every value is equally likely.' }
        : { text: out.join(o.kind === 'dec' || n > 20 ? '\n' : ', '), label: `${n} numbers`, stats: [['Min', Math.min(...out)], ['Max', Math.max(...out)], ['Average', +(out.reduce((a, b) => a + b, 0) / n).toFixed(3)]], downloadName: 'random-numbers.txt' };
    },
  },
  'random-color': {
    in: 'none', regen: true, button: 'New colors',
    opts: [
      { k: 'count', type: 'range', label: 'Colors', def: 6, min: 1, max: 24, step: 1 },
      { k: 'mode', type: 'select', label: 'Style', def: 'any', options: [['any', 'Any'], ['pastel', 'Pastel'], ['vivid', 'Vivid'], ['dark', 'Dark'], ['muted', 'Muted'], ['gray', 'Grayscale']] },
    ],
    fn: (_, o) => {
      const hsl = (H, S, L) => { S /= 100; L /= 100; const k = (n) => (n + H / 30) % 12; const a = S * Math.min(L, 1 - L); const f = (n) => Math.round(255 * (L - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))))); return [f(0), f(8), f(4)]; };
      const R = { any: [[0, 100], [15, 85]], pastel: [[45, 80], [78, 90]], vivid: [[80, 100], [45, 58]], dark: [[30, 80], [12, 28]], muted: [[12, 35], [40, 65]], gray: [[0, 0], [5, 95]] }[o.mode];
      const cols = Array.from({ length: o.count }, () => { const rgb = hsl(rnd() * 360, R[0][0] + rnd() * (R[0][1] - R[0][0]), R[1][0] + rnd() * (R[1][1] - R[1][0])); return { hex: '#' + rgb.map((x) => x.toString(16).padStart(2, '0')).join(''), rgb }; });
      const lum = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;
      return {
        custom: h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(130px,1fr))', gap: 10 } }, cols.map((c, i) => h('button', {
          key: i, title: 'Copy', onClick: () => navigator.clipboard?.writeText(c.hex), className: 'panel',
          style: { background: c.hex, color: lum(c.rgb) > 150 ? '#111' : '#fff', height: 110, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'flex-start', fontFamily: 'monospace', cursor: 'copy', border: 0 },
        }, h('b', null, c.hex.toUpperCase()), h('small', null, `rgb(${c.rgb.join(', ')})`)))),
        text: cols.map((c) => c.hex).join('\n'), label: 'Hex codes (click a swatch to copy it)',
      };
    },
  },
  'random-name': {
    in: 'none', regen: true, button: 'New names',
    opts: [
      { k: 'kind', type: 'select', label: 'Kind', def: 'full', options: [['full', 'Full name'], ['first', 'First name'], ['last', 'Last name'], ['user', 'Username'], ['fantasy', 'Fantasy character'], ['team', 'Team / project name'], ['pet', 'Pet name']] },
      { k: 'count', type: 'range', label: 'How many', def: 10, min: 1, max: 100, step: 1 },
    ],
    fn: (_, o) => {
      const g = {
        full: () => `${pick(NAMES.first)} ${pick(NAMES.last)}`, first: () => pick(NAMES.first), last: () => pick(NAMES.last),
        user: () => `${pick(NAMES.adj).toLowerCase()}${pick(['_', '.', ''])}${pick(NAMES.noun).toLowerCase()}${randInt(100)}`,
        fantasy: () => pick(NAMES.fantasy.a) + pick(NAMES.fantasy.b) + (rnd() < 0.5 ? ` of ${pick(NAMES.fantasy.a)}${pick(NAMES.fantasy.b)}` : ''),
        team: () => `${pick(NAMES.adj)} ${pick(NAMES.noun)}`, pet: () => pick(NAMES.pet),
      }[o.kind];
      const s = new Set(); let guard = 0; while (s.size < o.count && guard++ < 5000) s.add(g());
      return { list: [...s], listTitle: 'Names', text: [...s].join('\n'), downloadName: 'names.txt' };
    },
  },
  'random-picker': {
    in: 'text', sample: 'Alice\nBob\nCharlie\nDiana\nEthan\nFatima\nGeorge', inLabel: 'Entries (one per line)', regen: true, button: 'Pick again', layout: 'stack',
    opts: [
      { k: 'mode', type: 'select', label: 'Action', def: 'pick', options: [['pick', 'Pick winners'], ['shuffle', 'Shuffle the list'], ['teams', 'Split into teams'], ['order', 'Random order (numbered)']] },
      { k: 'n', type: 'number', label: 'Winners', def: 1, min: 1, show: (v) => v.mode === 'pick' },
      { k: 'teams', type: 'number', label: 'Teams', def: 2, min: 2, show: (v) => v.mode === 'teams' },
      { k: 'dedupe', type: 'check', label: 'Remove duplicate entries', def: true },
    ],
    fn: (s, o) => {
      let items = listOf(s); if (o.dedupe) items = [...new Set(items)];
      if (!items.length) return { error: 'Add some entries, one per line.' };
      const sh = shuffle(items);
      if (o.mode === 'pick') { const n = Math.max(1, Math.min(items.length, +o.n || 1)); const w = sh.slice(0, n); return n === 1 ? { big: ['Winner', w[0]], note: `Picked fairly from ${items.length} entries.` } : { list: w.map((x, i) => `${i + 1}. ${x}`), listTitle: `${n} winners from ${items.length}` }; }
      if (o.mode === 'teams') { const k = Math.max(2, Math.min(items.length, +o.teams || 2)); const T = Array.from({ length: k }, () => []); sh.forEach((x, i) => T[i % k].push(x)); return { table: { head: T.map((_, i) => `Team ${i + 1}`), rows: Array.from({ length: Math.max(...T.map((t) => t.length)) }, (_, r) => T.map((t) => t[r] ?? '')) }, text: T.map((t, i) => `Team ${i + 1}: ${t.join(', ')}`).join('\n') }; }
      if (o.mode === 'order') return { text: sh.map((x, i) => `${i + 1}. ${x}`).join('\n'), label: 'Random order' };
      return { text: sh.join('\n'), label: 'Shuffled' };
    },
  },
  'dice-roller': {
    in: 'none', regen: true, button: 'Roll',
    opts: [
      { k: 'what', type: 'select', label: 'Roll', def: 'dice', options: [['dice', 'Dice'], ['coin', 'Coin flip'], ['custom', 'Dice notation (e.g. 2d20+3)']] },
      { k: 'n', type: 'range', label: 'Number of dice', def: 2, min: 1, max: 12, step: 1, show: (v) => v.what === 'dice' },
      { k: 'sides', type: 'select', label: 'Sides', def: '6', options: ['4', '6', '8', '10', '12', '20', '100'].map((x) => [x, `d${x}`]), show: (v) => v.what === 'dice' },
      { k: 'coins', type: 'range', label: 'Coins', def: 1, min: 1, max: 20, step: 1, show: (v) => v.what === 'coin' },
      { k: 'expr', type: 'text', label: 'Notation', def: '2d20+3', show: (v) => v.what === 'custom' },
    ],
    fn: (_, o) => {
      if (o.what === 'coin') {
        const r = Array.from({ length: o.coins }, () => (randInt(2) ? 'Heads' : 'Tails')); const hN = r.filter((x) => x === 'Heads').length;
        return o.coins === 1 ? { big: ['Result', r[0]] } : { big: ['Heads / Tails', `${hN} / ${o.coins - hN}`], list: r, listTitle: 'Flips' };
      }
      if (o.what === 'custom') {
        const terms = o.expr.replace(/\s/g, '').toLowerCase().match(/[+-]?[^+-]+/g); if (!terms) return { error: 'Try something like 2d20+3 or 4d6-1.' };
        let total = 0; const parts = [];
        for (const t of terms) {
          const sign = t[0] === '-' ? -1 : 1; const body = t.replace(/^[+-]/, ''); const m = body.match(/^(\d*)d(\d+)$/);
          if (m) { const n = +(m[1] || 1), s = +m[2]; if (n > 500 || s < 2 || s > 1e6) return { error: 'Use up to 500 dice with 2 to 1,000,000 sides.' }; const rolls = Array.from({ length: n }, () => 1 + randInt(s)); total += sign * rolls.reduce((a, b) => a + b, 0); parts.push(`${sign < 0 ? '−' : ''}${n}d${s}: [${rolls.join(', ')}]`); }
          else if (/^\d+$/.test(body)) { total += sign * +body; parts.push(`${sign < 0 ? '−' : '+'}${body}`); }
          else return { error: `Could not read “${t}”. Try something like 2d20+3.` };
        }
        return { big: ['Total', String(total)], list: parts, listTitle: 'Rolls' };
      }
      const s = +o.sides; const rolls = Array.from({ length: o.n }, () => 1 + randInt(s)); const total = rolls.reduce((a, b) => a + b, 0);
      return {
        big: ['Total', String(total)],
        custom: s === 6 ? h('div', { className: 'row', style: { gap: 12, justifyContent: 'center', flexWrap: 'wrap' } }, rolls.map((r) => dieSvg(r))) : h('div', { className: 'row', style: { gap: 10, justifyContent: 'center', flexWrap: 'wrap' } }, rolls.map((r, i) => h('div', { key: i, className: 'panel', style: { minWidth: 64, textAlign: 'center', fontSize: 26, fontWeight: 700 } }, r))),
        stats: [['Dice', `${o.n}d${s}`], ['Rolls', rolls.join(', ')]],
      };
    },
  },
};
