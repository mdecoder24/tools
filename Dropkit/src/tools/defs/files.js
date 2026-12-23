// Transform-engine definitions for file utilities. Everything is read locally with the File API.
import { createElement as h, useEffect, useMemo, useState } from 'react';
import { fmtBytes, bytesToHex, ext, baseName, downloadBlob, escHtml, friendlyError } from '../../lib/util.js';

const relPath = (f) => f.relPath || f.webkitRelativePath || f.name;
const when = (t) => (t ? new Date(t).toLocaleString() : '—');
const pctOf = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : '0%');

/* ---------- signature (magic number) detection ---------- */
// [hex prefix | test fn, offset, label, mime, canonical extensions]
const SIGS = [
  ['89504E470D0A1A0A', 0, 'PNG image', 'image/png', ['png']],
  ['FFD8FF', 0, 'JPEG image', 'image/jpeg', ['jpg', 'jpeg', 'jfif']],
  ['474946383761', 0, 'GIF image (87a)', 'image/gif', ['gif']], ['474946383961', 0, 'GIF image', 'image/gif', ['gif']],
  [(b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP', 0, 'WebP image', 'image/webp', ['webp']],
  [(b) => ascii(b, 4, 4) === 'ftyp' && /^(avif|avis)/.test(ascii(b, 8, 4)), 0, 'AVIF image', 'image/avif', ['avif']],
  [(b) => ascii(b, 4, 4) === 'ftyp' && /^(heic|heix|hevc|mif1|msf1)/.test(ascii(b, 8, 4)), 0, 'HEIC / HEIF image', 'image/heic', ['heic', 'heif']],
  ['424D', 0, 'BMP image', 'image/bmp', ['bmp']], ['00000100', 0, 'Windows icon', 'image/x-icon', ['ico']],
  ['49492A00', 0, 'TIFF image (little-endian)', 'image/tiff', ['tif', 'tiff', 'dng', 'nef', 'cr2', 'arw']], ['4D4D002A', 0, 'TIFF image (big-endian)', 'image/tiff', ['tif', 'tiff']],
  ['38425053', 0, 'Photoshop document', 'image/vnd.adobe.photoshop', ['psd']],
  ['25504446', 0, 'PDF document', 'application/pdf', ['pdf']],
  [(b) => hex(b, 0, 4) === '504B0304' && zipKind(b), 0, null, null, null],
  ['504B0304', 0, 'ZIP archive', 'application/zip', ['zip', 'jar', 'apk', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'epub', 'xpi', 'ipa', 'whl', 'nupkg', 'kmz', 'sketch', 'fig']],
  ['504B0506', 0, 'ZIP archive (empty)', 'application/zip', ['zip']],
  ['526172211A07', 0, 'RAR archive', 'application/vnd.rar', ['rar']], ['377ABCAF271C', 0, '7-Zip archive', 'application/x-7z-compressed', ['7z']],
  ['1F8B', 0, 'Gzip compressed', 'application/gzip', ['gz', 'tgz']], ['425A68', 0, 'Bzip2 compressed', 'application/x-bzip2', ['bz2', 'tbz2']],
  ['FD377A585A00', 0, 'XZ compressed', 'application/x-xz', ['xz', 'txz']], ['28B52FFD', 0, 'Zstandard compressed', 'application/zstd', ['zst']],
  [(b) => ascii(b, 257, 5) === 'ustar', 0, 'TAR archive', 'application/x-tar', ['tar']],
  ['D0CF11E0A1B11AE1', 0, 'Legacy Microsoft Office (OLE2)', 'application/x-ole-storage', ['doc', 'xls', 'ppt', 'msg', 'msi']],
  ['7B5C727466', 0, 'Rich Text Format', 'application/rtf', ['rtf']],
  ['4F676753', 0, 'Ogg media', 'audio/ogg', ['ogg', 'oga', 'ogv', 'opus']], ['664C6143', 0, 'FLAC audio', 'audio/flac', ['flac']],
  ['494433', 0, 'MP3 audio (ID3 tag)', 'audio/mpeg', ['mp3']], [(b) => b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0, 0, 'MP3 / MPEG audio', 'audio/mpeg', ['mp3', 'mp2']],
  [(b) => b[0] === 0xff && (b[1] & 0xf6) === 0xf0, 0, 'AAC audio (ADTS)', 'audio/aac', ['aac']],
  [(b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WAVE', 0, 'WAV audio', 'audio/wav', ['wav']],
  [(b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'AVI ', 0, 'AVI video', 'video/x-msvideo', ['avi']],
  [(b) => ascii(b, 0, 4) === 'FORM' && /AIF[FC]/.test(ascii(b, 8, 4)), 0, 'AIFF audio', 'audio/aiff', ['aif', 'aiff']],
  [(b) => ascii(b, 4, 4) === 'ftyp' && /^(M4A |M4B )/.test(ascii(b, 8, 4)), 0, 'MPEG-4 audio', 'audio/mp4', ['m4a', 'm4b']],
  [(b) => ascii(b, 4, 4) === 'ftyp' && /^qt/.test(ascii(b, 8, 4)), 0, 'QuickTime movie', 'video/quicktime', ['mov']],
  [(b) => ascii(b, 4, 4) === 'ftyp' && /^3g/.test(ascii(b, 8, 4)), 0, '3GP video', 'video/3gpp', ['3gp', '3g2']],
  [(b) => ascii(b, 4, 4) === 'ftyp', 0, 'MPEG-4 media', 'video/mp4', ['mp4', 'm4v', 'm4a', 'mov']],
  ['1A45DFA3', 0, 'Matroska / WebM media', 'video/webm', ['mkv', 'webm', 'mka']],
  ['464C56', 0, 'Flash video', 'video/x-flv', ['flv']], ['4D546864', 0, 'MIDI audio', 'audio/midi', ['mid', 'midi']],
  ['774F4646', 0, 'WOFF font', 'font/woff', ['woff']], ['774F4632', 0, 'WOFF2 font', 'font/woff2', ['woff2']],
  ['0001000000', 0, 'TrueType font', 'font/ttf', ['ttf']], ['4F54544F', 0, 'OpenType font', 'font/otf', ['otf']],
  ['7F454C46', 0, 'ELF executable (Linux)', 'application/x-elf', ['', 'so', 'o', 'elf']],
  ['4D5A', 0, 'Windows executable (PE)', 'application/vnd.microsoft.portable-executable', ['exe', 'dll', 'sys', 'scr', 'msi']],
  [(b) => ['FEEDFACE', 'FEEDFACF', 'CEFAEDFE', 'CFFAEDFE', 'CAFEBABE'].includes(hex(b, 0, 4)), 0, 'Mach-O binary / Java class', 'application/octet-stream', ['', 'dylib', 'class']],
  ['0061736D', 0, 'WebAssembly module', 'application/wasm', ['wasm']],
  ['53514C69746520666F726D6174203300', 0, 'SQLite database', 'application/vnd.sqlite3', ['sqlite', 'db', 'sqlite3']],
  ['2321', 0, 'Script with shebang', 'text/x-script', ['sh', 'py', 'pl', 'rb', '']],
  ['4C0000000114020000000000C000000000000046', 0, 'Windows shortcut', 'application/x-ms-shortcut', ['lnk']],
  ['000000', 0, null, null, null], // placeholder so text checks run last
];
function ascii(b, o, n) { let s = ''; for (let i = o; i < o + n && i < b.length; i++) s += String.fromCharCode(b[i]); return s; }
function hex(b, o, n) { let s = ''; for (let i = o; i < o + n && i < b.length; i++) s += b[i].toString(16).padStart(2, '0'); return s.toUpperCase(); }
function zipKind(b) { const s = ascii(b, 0, Math.min(b.length, 4096)); if (s.includes('word/')) return 'docx'; if (s.includes('xl/')) return 'xlsx'; if (s.includes('ppt/')) return 'pptx'; if (s.includes('mimetypeapplication/epub')) return 'epub'; if (s.includes('mimetypeapplication/vnd.oasis')) return 'odf'; if (s.includes('AndroidManifest.xml')) return 'apk'; if (s.includes('META-INF/MANIFEST.MF')) return 'jar'; return false; }
const ZIPK = { docx: ['Word document (DOCX)', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ['docx', 'docm', 'dotx']], xlsx: ['Excel workbook (XLSX)', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ['xlsx', 'xlsm']], pptx: ['PowerPoint deck (PPTX)', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ['pptx', 'ppsx']], epub: ['EPUB e-book', 'application/epub+zip', ['epub']], odf: ['OpenDocument file', 'application/vnd.oasis.opendocument', ['odt', 'ods', 'odp', 'odg']], apk: ['Android app (APK)', 'application/vnd.android.package-archive', ['apk']], jar: ['Java archive (JAR)', 'application/java-archive', ['jar', 'war']] };

function textKind(b) {
  if (!b.length) return ['Empty file', 'application/x-empty', ['']];
  let bom = ''; if (hex(b, 0, 3) === 'EFBBBF') bom = 'UTF-8 with BOM'; else if (hex(b, 0, 2) === 'FFFE') bom = 'UTF-16 LE'; else if (hex(b, 0, 2) === 'FEFF') bom = 'UTF-16 BE';
  let ctrl = 0; for (const x of b.subarray(0, 8192)) if ((x < 9 || (x > 13 && x < 32)) && x !== 27) ctrl++;
  if (!bom && ctrl > b.subarray(0, 8192).length * 0.02) return null;
  const t = new TextDecoder().decode(b.subarray(0, 8192)).trimStart();
  if (/^<\?xml/.test(t)) return /<svg[\s>]/i.test(t) ? ['SVG image', 'image/svg+xml', ['svg']] : ['XML document', 'application/xml', ['xml', 'plist', 'xsd', 'rss', 'kml', 'gpx']];
  if (/^<svg[\s>]/i.test(t)) return ['SVG image', 'image/svg+xml', ['svg']];
  if (/^(<!doctype html|<html[\s>])/i.test(t)) return ['HTML document', 'text/html', ['html', 'htm']];
  if (/^[{[]/.test(t)) { try { JSON.parse(new TextDecoder().decode(b)); return ['JSON data', 'application/json', ['json', 'geojson', 'webmanifest', 'map']]; } catch { /* not json */ } }
  if (/^BEGIN:VCARD/.test(t)) return ['vCard contact', 'text/vcard', ['vcf']]; if (/^BEGIN:VCALENDAR/.test(t)) return ['iCalendar', 'text/calendar', ['ics']];
  if (/^-----BEGIN [A-Z ]+-----/.test(t)) return ['PEM key / certificate', 'application/x-pem-file', ['pem', 'crt', 'key', 'cer', 'csr']];
  if (/^%!PS/.test(t)) return ['PostScript', 'application/postscript', ['ps', 'eps']];
  if (/^(---\n|[\w-]+:\s)/.test(t) && !/[;{}]/.test(t.slice(0, 200))) return [`YAML / plain text${bom ? ` (${bom})` : ''}`, 'text/yaml', ['yaml', 'yml', 'txt', 'md', 'env', 'ini', 'conf', 'cfg']];
  const lines = t.split('\n').slice(0, 5); if (lines.length > 1 && lines.every((l) => (l.match(/,/g) ?? []).length === (lines[0].match(/,/g) ?? []).length && (lines[0].match(/,/g) ?? []).length > 0)) return ['CSV data', 'text/csv', ['csv']];
  return [`Plain text${bom ? ` (${bom})` : ''}`, 'text/plain', ['txt', 'md', 'log', 'csv', 'tsv', 'js', 'mjs', 'ts', 'jsx', 'tsx', 'css', 'scss', 'py', 'java', 'c', 'h', 'cpp', 'cs', 'go', 'rs', 'rb', 'php', 'sh', 'sql', 'ini', 'cfg', 'conf', 'yaml', 'yml', 'toml', 'env', 'srt', 'vtt', 'tex', 'bat', 'ps1', 'swift', 'kt', 'r', 'lua', 'vue', 'svelte', 'gitignore', 'lock', 'dockerfile', 'makefile', 'properties']];
}
async function detect(file) {
  const b = new Uint8Array(await file.slice(0, 65536).arrayBuffer());
  for (const [test, , label, mime, exts] of SIGS) {
    if (!label && typeof test === 'function') { const k = test(b); if (k && ZIPK[k]) { const [l, m, e] = ZIPK[k]; return { label: l, mime: m, exts: e, head: b }; } continue; }
    if (!label) continue;
    if (typeof test === 'function' ? test(b) : hex(b, 0, test.length / 2) === test) return { label, mime, exts, head: b };
  }
  const t = textKind(b); if (t) return { label: t[0], mime: t[1], exts: t[2], head: b, text: true };
  return { label: 'Unknown binary data', mime: 'application/octet-stream', exts: null, head: b };
}
const extOk = (file, d) => { const e = ext(file.name); if (!d.exts) return null; return d.exts.includes(e) || !!(d.text && !/^(png|jpe?g|gif|webp|pdf|zip|exe|dll|mp[34]|mov|wav|docx?|xlsx?|pptx?)$/.test(e)); };

/* ---------- hashing / entropy ---------- */
async function sha(file, algo = 'SHA-256') { return bytesToHex(await crypto.subtle.digest(algo, await file.arrayBuffer())); }
function entropy(b) { const c = new Uint32Array(256); for (const x of b) c[x]++; let e = 0; for (const n of c) if (n) { const p = n / b.length; e -= p * Math.log2(p); } return e; }
async function quickId(f) { // size + first/last 64 KB hash: cheap pre-filter for duplicates
  const a = await f.slice(0, 65536).arrayBuffer(), z = f.size > 131072 ? await f.slice(-65536).arrayBuffer() : new ArrayBuffer(0);
  const m = new Uint8Array(a.byteLength + z.byteLength); m.set(new Uint8Array(a)); m.set(new Uint8Array(z), a.byteLength);
  return f.size + ':' + bytesToHex(await crypto.subtle.digest('SHA-1', m));
}

/* ---------- archives: zip, tar, tar.gz, gz ---------- */
async function gunzip(blob) { if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot decompress gzip.'); return new Blob([await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()]); }
function parseTar(buf) {
  const b = new Uint8Array(buf); const out = []; let o = 0; let longName = null; let paxPath = null;
  const str = (s, n) => { let e = s; while (e < s + n && b[e]) e++; return new TextDecoder().decode(b.subarray(s, e)); };
  while (o + 512 <= b.length) {
    if (b.subarray(o, o + 512).every((x) => x === 0)) break;
    const name = str(o, 100), size = parseInt(str(o + 124, 12).trim() || '0', 8), mtime = parseInt(str(o + 136, 12).trim() || '0', 8), type = String.fromCharCode(b[o + 156] || 48), prefix = ascii(b, o + 257, 5) === 'ustar' ? str(o + 345, 155) : '';
    const dataStart = o + 512; const data = b.subarray(dataStart, dataStart + size);
    if (type === 'L') longName = new TextDecoder().decode(data).replace(/\0+$/, '');
    else if (type === 'x') { const m = new TextDecoder().decode(data).match(/\d+ path=([^\n]+)\n/); paxPath = m?.[1] ?? null; }
    else if (type !== 'g') {
      const path = paxPath ?? longName ?? (prefix ? `${prefix}/${name}` : name); longName = paxPath = null;
      const dir = type === '5' || path.endsWith('/');
      out.push({ path: path.replace(/\/$/, ''), dir, size: dir ? 0 : size, date: mtime ? new Date(mtime * 1000) : null, blob: () => Promise.resolve(new Blob([data.slice()])) });
    }
    o = dataStart + Math.ceil(size / 512) * 512;
  }
  return out;
}
async function readArchive(file) {
  const head = new Uint8Array(await file.slice(0, 512).arrayBuffer());
  if (hex(head, 0, 2) === '504B') {
    const JSZip = (await import('jszip')).default; let z;
    try { z = await JSZip.loadAsync(file); } catch (e) { throw new Error(/encrypt/i.test(e.message) ? 'This ZIP is password-protected, which browsers cannot open.' : 'This ZIP file is damaged or unsupported.'); }
    return Object.values(z.files).map((e) => ({ path: e.name.replace(/\/$/, ''), dir: e.dir, size: e._data?.uncompressedSize ?? 0, csize: e._data?.compressedSize, date: e.date, blob: () => e.async('blob') }));
  }
  if (hex(head, 0, 2) === '1F8B') {
    const inner = await gunzip(file); const ih = new Uint8Array(await inner.slice(0, 512).arrayBuffer());
    if (ascii(ih, 257, 5) === 'ustar' || /\.(tgz|tar\.gz)$/i.test(file.name)) return parseTar(await inner.arrayBuffer());
    return [{ path: file.name.replace(/\.gz$/i, '') || 'file', dir: false, size: inner.size, date: new Date(file.lastModified), blob: async () => inner }];
  }
  if (ascii(head, 257, 5) === 'ustar' || /\.tar$/i.test(file.name)) return parseTar(await file.arrayBuffer());
  if (/^526172|^377ABC|^425A68|^FD377A/.test(hex(head, 0, 3))) throw new Error('RAR, 7-Zip, bzip2 and xz archives cannot be opened in the browser. Supported: ZIP, TAR, TAR.GZ / TGZ and GZ.');
  throw new Error('Not a supported archive. Supported: ZIP (and DOCX/XLSX/APK/EPUB…), TAR, TAR.GZ / TGZ and GZ.');
}
const mimeFor = (p) => ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', pdf: 'application/pdf', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm' }[ext(p)] ?? '');
const TEXTY = /\.(txt|md|json|xml|html?|css|js|mjs|ts|tsx|jsx|csv|tsv|ya?ml|toml|ini|cfg|conf|log|py|rb|go|rs|java|c|h|cpp|cs|php|sh|sql|svg|gitignore|env|properties|rels|plist|tex|srt|vtt|lock)$/i;

async function saveAllToFolder(entries) {
  const root = await window.showDirectoryPicker({ mode: 'readwrite' });
  let n = 0;
  for (const e of entries) {
    if (e.dir) continue; const parts = e.path.split('/').filter((p) => p && p !== '..' && p !== '.'); if (!parts.length) continue;
    let d = root; for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p, { create: true });
    const fh = await d.getFileHandle(parts.at(-1), { create: true }); const w = await fh.createWritable(); await w.write(await e.blob()); await w.close(); n++;
  }
  return n;
}

function ArchiveView({ entries, name, browse }) {
  const [sel, setSel] = useState(null); const [prev, setPrev] = useState(null); const [q, setQ] = useState(''); const [msg, setMsg] = useState('');
  const files = entries.filter((e) => !e.dir);
  const shown = useMemo(() => entries.filter((e) => !q || e.path.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.path.localeCompare(b.path)), [entries, q]);
  useEffect(() => {
    let url; let alive = true; setPrev(null);
    if (!sel || sel.dir) return undefined;
    (async () => {
      const b = await sel.blob(); if (!alive) return; const m = mimeFor(sel.path);
      if (m.startsWith('image/') || m.startsWith('audio/') || m.startsWith('video/')) { url = URL.createObjectURL(new Blob([b], { type: m })); setPrev({ kind: m.split('/')[0], url }); }
      else if (TEXTY.test(sel.path) || b.size < 200000) { const t = await b.slice(0, 200000).text(); setPrev(/[\0-\x08\x0E-\x1F]/.test(t.slice(0, 2000)) ? { kind: 'bin', size: b.size } : { kind: 'text', text: t }); }
      else setPrev({ kind: 'bin', size: b.size });
    })();
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [sel]);
  const dl = async (e) => downloadBlob(await e.blob(), e.path.split('/').pop());
  const depth = (p) => p.split('/').length - 1;
  return h('div', { className: 'stack' },
    h('div', { className: 'row' },
      typeof window !== 'undefined' && window.showDirectoryPicker && h('button', { className: 'btn btn-lg btn-primary', onClick: async () => { try { setMsg('Saving…'); const n = await saveAllToFolder(entries); setMsg(`Saved ${n} files to the folder you picked.`); } catch (e) { setMsg(e.name === 'AbortError' ? '' : e.message); } } }, 'Extract all to a folder…'),
      h('button', { className: 'btn btn-lg btn-secondary', onClick: async () => { for (const e of files.slice(0, 50)) { await dl(e); await new Promise((r) => setTimeout(r, 250)); } setMsg(files.length > 50 ? 'Downloaded the first 50 files. Use “Extract all to a folder” for the rest.' : `Downloaded ${files.length} files.`); } }, files.length > 50 ? 'Download first 50 files' : `Download all ${files.length} files`),
      msg && h('span', { className: 'muted' }, msg)),
    h('input', { className: 'field', placeholder: `Filter ${entries.length} entries in ${name}…`, value: q, onChange: (e) => setQ(e.target.value) }),
    h('div', { className: browse ? 'grid2' : '', style: { alignItems: 'start' } },
      h('div', { className: 'panel', style: { maxHeight: 520, overflow: 'auto', padding: 0 } },
        h('table', { className: 'dtable', style: { width: '100%' } },
          h('thead', null, h('tr', null, h('th', null, 'Path'), h('th', null, 'Size'), !browse && h('th', null, 'Modified'), h('th', null, ''))),
          h('tbody', null, shown.slice(0, 2000).map((e) => h('tr', { key: e.path + (e.dir ? '/' : ''), onClick: () => setSel(e), style: { cursor: 'pointer', background: sel === e ? 'var(--hover, rgba(127,127,127,.15))' : undefined } },
            h('td', { style: { paddingLeft: 10 + (q ? 0 : depth(e.path) * 14), fontFamily: 'monospace', fontSize: 12.5, wordBreak: 'break-all' } }, (e.dir ? '📁 ' : '') + (q ? e.path : e.path.split('/').pop())),
            h('td', { className: 'muted', style: { whiteSpace: 'nowrap' } }, e.dir ? '' : fmtBytes(e.size)),
            !browse && h('td', { className: 'muted', style: { whiteSpace: 'nowrap' } }, e.date ? e.date.toLocaleDateString() : ''),
            h('td', null, !e.dir && h('button', { className: 'btn btn-sm btn-secondary', onClick: (ev) => { ev.stopPropagation(); dl(e); } }, 'Save'))))))),
      browse && h('div', { className: 'panel', style: { minHeight: 200, maxHeight: 520, overflow: 'auto' } },
        !sel ? h('p', { className: 'muted' }, 'Click a file to preview it.')
          : sel.dir ? h('p', { className: 'muted' }, `Folder: ${sel.path}`)
            : h('div', { className: 'stack' },
              h('div', { className: 'row', style: { justifyContent: 'space-between' } }, h('b', { style: { wordBreak: 'break-all' } }, sel.path), h('button', { className: 'btn btn-sm btn-primary', onClick: () => dl(sel) }, 'Download')),
              h('div', { className: 'muted' }, `${fmtBytes(sel.size)}${sel.csize != null ? ` · ${fmtBytes(sel.csize)} compressed (${pctOf(sel.csize, sel.size)})` : ''}${sel.date ? ` · ${sel.date.toLocaleString()}` : ''}`),
              !prev ? h('div', { className: 'muted' }, 'Loading…')
                : prev.kind === 'image' ? h('img', { src: prev.url, alt: sel.path, style: { maxWidth: '100%', background: 'repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 0 0/16px 16px' } })
                  : prev.kind === 'audio' ? h('audio', { src: prev.url, controls: true, style: { width: '100%' } })
                    : prev.kind === 'video' ? h('video', { src: prev.url, controls: true, style: { width: '100%' } })
                      : prev.kind === 'text' ? h('pre', { style: { whiteSpace: 'pre-wrap', fontSize: 12, maxHeight: 400, overflow: 'auto' } }, prev.text)
                        : h('p', { className: 'muted' }, 'Binary file: no preview. Download it to open.')))),
    shown.length > 2000 && h('div', { className: 'muted' }, `Showing 2,000 of ${shown.length}. Use the filter to narrow down.`));
}

/* ---------- hex viewer ---------- */
const ROW = 16, PAGE = 64 * ROW;
function HexView({ file }) {
  const [off, setOff] = useState(0); const [buf, setBuf] = useState(null); const [q, setQ] = useState(''); const [msg, setMsg] = useState(''); const [hit, setHit] = useState(null); const [goto, setGoto] = useState('');
  useEffect(() => { let alive = true; file.slice(off, off + PAGE).arrayBuffer().then((a) => alive && setBuf(new Uint8Array(a))); return () => { alive = false; }; }, [file, off]);
  const pages = Math.max(1, Math.ceil(file.size / PAGE));
  const jump = (o) => setOff(Math.max(0, Math.min(Math.floor(o / PAGE) * PAGE, (pages - 1) * PAGE)));
  const search = async () => {
    let pat; const s = q.trim(); if (!s) return;
    if (/^([0-9a-f]{2}\s*)+$/i.test(s) && s.replace(/\s/g, '').length % 2 === 0 && /\s|^[0-9a-f]+$/i.test(s) && !/[g-z]/i.test(s)) pat = Uint8Array.from(s.replace(/\s/g, '').match(/../g), (x) => parseInt(x, 16));
    else pat = new TextEncoder().encode(s);
    const start = hit != null ? hit + 1 : off; const CH = 4 << 20;
    for (let base = start; base < file.size; base += CH - pat.length) {
      const b = new Uint8Array(await file.slice(base, base + CH).arrayBuffer());
      outer: for (let i = 0; i + pat.length <= b.length; i++) { for (let j = 0; j < pat.length; j++) if (b[i + j] !== pat[j]) continue outer; const at = base + i; setHit(at); jump(at); setMsg(`Found at offset 0x${at.toString(16).toUpperCase()} (${at.toLocaleString()}).`); return; }
    }
    setHit(null); setMsg(start > 0 ? 'No more matches after this point. Search again to start from the top.' : 'Not found.');
  };
  const rows = [];
  if (buf) for (let r = 0; r < buf.length; r += ROW) {
    const o = off + r; const bytes = buf.subarray(r, r + ROW);
    const hx = []; const as = [];
    for (let i = 0; i < ROW; i++) {
      const v = bytes[i]; const on = hit != null && o + i >= hit && o + i < hit + Math.max(1, q.trim().length > 0 ? (/^([0-9a-f]{2}\s*)+$/i.test(q.trim()) ? q.replace(/\s/g, '').length / 2 : new TextEncoder().encode(q.trim()).length) : 1);
      const st = on ? { background: '#ffd400', color: '#000' } : v === 0 ? { opacity: 0.35 } : undefined;
      hx.push(h('span', { key: `h${i}`, style: st }, v == null ? '  ' : v.toString(16).padStart(2, '0').toUpperCase()), i === 7 ? '  ' : ' ');
      as.push(h('span', { key: `a${i}`, style: st }, v == null ? ' ' : v >= 32 && v < 127 ? String.fromCharCode(v) : '·'));
    }
    rows.push(h('div', { key: o, style: { whiteSpace: 'pre' } }, h('span', { style: { color: 'var(--muted, #888)' } }, o.toString(16).padStart(8, '0').toUpperCase()), '  ', ...hx, ' │', ...as, '│'));
  }
  return h('div', { className: 'stack' },
    h('div', { className: 'row' },
      h('button', { className: 'btn btn-sm btn-secondary', disabled: off === 0, onClick: () => jump(0) }, '⏮'),
      h('button', { className: 'btn btn-sm btn-secondary', disabled: off === 0, onClick: () => jump(off - PAGE) }, '◀ Prev'),
      h('span', { className: 'muted' }, `Page ${off / PAGE + 1} of ${pages.toLocaleString()} · ${fmtBytes(file.size)}`),
      h('button', { className: 'btn btn-sm btn-secondary', disabled: off + PAGE >= file.size, onClick: () => jump(off + PAGE) }, 'Next ▶'),
      h('button', { className: 'btn btn-sm btn-secondary', disabled: off + PAGE >= file.size, onClick: () => jump(file.size - 1) }, '⏭'),
      h('form', { className: 'row', onSubmit: (e) => { e.preventDefault(); const v = goto.trim(); const n = /^0x/i.test(v) ? parseInt(v, 16) : parseInt(v, 10); if (Number.isFinite(n)) { setHit(n); jump(n); setQ(''); } } },
        h('input', { className: 'field', style: { width: 150 }, placeholder: 'Go to offset (0x1F0)', value: goto, onChange: (e) => setGoto(e.target.value) }), h('button', { className: 'btn btn-sm btn-secondary' }, 'Go'))),
    h('form', { className: 'row', onSubmit: (e) => { e.preventDefault(); search(); } },
      h('input', { className: 'field', style: { flex: 1 }, placeholder: 'Find text or hex bytes (e.g. 50 4B 03 04)', value: q, onChange: (e) => { setQ(e.target.value); setHit(null); } }),
      h('button', { className: 'btn btn-sm btn-primary' }, hit != null ? 'Find next' : 'Find'), msg && h('span', { className: 'muted' }, msg)),
    h('div', { className: 'panel', style: { fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 12.5, lineHeight: 1.55, overflowX: 'auto' } }, buf ? rows : 'Loading…'));
}

/* ---------- renaming ---------- */
const shq = (s) => `'${s.replace(/'/g, `'\\''`)}'`; // single quotes: a file called $(…) must never run
function renamer(files, o) {
  const seen = new Map(); const out = [];
  const n0 = o.start === '' || !Number.isFinite(+o.start) ? 1 : +o.start; let re = null; if (o.find) { try { re = o.regex ? new RegExp(o.find, 'g') : new RegExp(o.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'); } catch (e) { throw new Error(friendlyError(e)); } } const width = Math.max(+o.pad || 0, 0);
  files.forEach((f, i) => {
    const e = ext(f.name), b = baseName(f.name), d = new Date(f.lastModified);
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const parts = { name: b, n: String(n0 + i * (o.step === '' ? 1 : +o.step || 0)).padStart(width, '0'), ext: e, date, size: String(f.size), parent: relPath(f).split('/').slice(-2, -1)[0] ?? '' };
    let name = (o.pattern || '{name}').replace(/\{(name|n|ext|date|size|parent)\}/g, (_, k) => parts[k]);
    if (re) name = name.replace(re, o.regex ? o.repl ?? '' : () => o.repl ?? '');
    if (o.case === 'lower') name = name.toLowerCase(); else if (o.case === 'upper') name = name.toUpperCase(); else if (o.case === 'title') name = name.toLowerCase().replace(/(^|[\s_-])(\p{L})/gu, (m, a, c) => a + c.toUpperCase());
    if (o.spaces === 'dash') name = name.replace(/\s+/g, '-'); else if (o.spaces === 'under') name = name.replace(/\s+/g, '_');
    if (o.clean) name = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.\- ]+/g, '');
    name = name.replace(/[/\\:*?"<>|]/g, '_').trim() || `file-${i + 1}`;
    let full = e && !/\{ext\}/.test(o.pattern) && o.keepExt !== false ? `${name}.${o.extCase === 'lower' ? e.toLowerCase() : e}` : name;
    const k = full.toLowerCase(); if (seen.has(k)) { const dot = full.lastIndexOf('.'), stem = dot > 0 ? full.slice(0, dot) : full, tail = dot > 0 ? full.slice(dot) : ''; let c = seen.get(k); do c++; while (seen.has(`${stem}-${c}${tail}`.toLowerCase())); seen.set(k, c); full = `${stem}-${c}${tail}`; }
    seen.set(full.toLowerCase(), seen.get(full.toLowerCase()) ?? 1);
    out.push([f, full]);
  });
  return out;
}

/* ---------- media metadata for inspector ---------- */
const mediaInfo = (f, kind) => new Promise((res) => {
  const url = URL.createObjectURL(f); const el = document.createElement(kind === 'image' ? 'img' : kind);
  const done = (v) => { URL.revokeObjectURL(url); res(v); };
  const t = setTimeout(() => done(null), 5000);
  if (kind === 'image') { el.onload = () => { clearTimeout(t); done([['Dimensions', `${el.naturalWidth} × ${el.naturalHeight} px`], ['Megapixels', (el.naturalWidth * el.naturalHeight / 1e6).toFixed(2)]]); }; el.onerror = () => { clearTimeout(t); done(null); }; }
  else { el.preload = 'metadata'; el.onloadedmetadata = () => { clearTimeout(t); const r = [['Duration', Number.isFinite(el.duration) ? `${Math.floor(el.duration / 60)}:${String(Math.floor(el.duration % 60)).padStart(2, '0')}` : 'unknown']]; if (kind === 'video') r.push(['Frame size', `${el.videoWidth} × ${el.videoHeight}`]); done(r); }; el.onerror = () => { clearTimeout(t); done(null); }; }
  el.src = url;
});

export const defs = {
  'file-inspector': {
    in: 'file', hint: 'Any file. It is read on this device and never uploaded.',
    fn: async (f) => {
      const d = await detect(f); const big = f.size > 512 * 1024 * 1024;
      const all = big ? null : new Uint8Array(await f.arrayBuffer());
      const ent = entropy(all ?? d.head); const ok = extOk(f, d);
      const rows = [
        ['Name', f.name], ['Size', `${fmtBytes(f.size)} (${f.size.toLocaleString()} bytes)`], ['Last modified', when(f.lastModified)],
        ['Detected type', d.label], ['Detected MIME', d.mime], ['Browser-reported MIME', f.type || '(none)'], ['Extension', ext(f.name) ? `.${ext(f.name)}` : '(none)'],
        ['Extension matches content', ok == null ? 'Unknown' : ok ? 'Yes' : `No: content looks like ${d.label}${d.exts?.[0] ? ` (.${d.exts[0]})` : ''}`],
        ['Entropy', `${ent.toFixed(3)} bits/byte${ent > 7.9 ? ' (compressed or encrypted)' : ent < 5 ? ' (text or sparse data)' : ''}${big ? ', first 64 KB' : ''}`],
        ['First bytes', hex(d.head, 0, 16).replace(/(..)/g, '$1 ').trim()],
      ];
      if (all && d.text) { const t = new TextDecoder().decode(all); rows.push(['Lines', (t.match(/\n/g)?.length ?? 0) + (t && !t.endsWith('\n') ? 1 : 0)], ['Characters', [...t].length.toLocaleString()], ['Line endings', /\r\n/.test(t) ? (/[^\r]\n/.test(t) ? 'Mixed' : 'Windows (CRLF)') : /\r/.test(t) ? 'Classic Mac (CR)' : 'Unix (LF)']); }
      const kind = d.mime?.split('/')[0];
      if (['image', 'audio', 'video'].includes(kind) && d.mime !== 'image/heic') { const m = await mediaInfo(f, kind); if (m) rows.push(...m); }
      if (!big) { rows.push(['SHA-256', await sha(f)], ['SHA-1', await sha(f, 'SHA-1')]); }
      return { rows, note: ok === false ? 'The file extension does not match what is inside. It may have been renamed, or it may be disguised.' : big ? 'Hashes are skipped for files over 512 MB.' : undefined };
    },
  },
  'file-type-detector': {
    in: 'files', hint: 'Drop any files: the real type is read from their first bytes, not the name',
    fn: async (fs) => {
      const rows = []; let bad = 0;
      for (const f of fs) { const d = await detect(f); const ok = extOk(f, d); if (ok === false) bad++; rows.push([relPath(f), d.label, d.mime, ok == null ? '?' : ok ? '✓' : `✗ expected .${d.exts?.[0] || '?'}`, hex(d.head, 0, 8).replace(/(..)/g, '$1 ').trim()]); }
      return { table: { head: ['File', 'Detected type', 'MIME', 'Extension OK', 'Magic bytes'], rows }, note: bad ? `${bad} file(s) have an extension that does not match their content.` : 'Every extension matches the file content.', noteKind: bad ? undefined : 'ok' };
    },
  },
  'file-size-analyzer': {
    in: 'files', folder: true, hint: 'Drop files or a whole folder to see what takes up space',
    fn: (fs) => {
      const total = fs.reduce((a, f) => a + f.size, 0); const by = {};
      fs.forEach((f) => { const e = ext(f.name) || '(none)'; (by[e] ??= { n: 0, s: 0 }); by[e].n++; by[e].s += f.size; });
      const top = [...fs].sort((a, b) => b.size - a.size).slice(0, 100); const max = top[0]?.size || 1;
      const bar = (v, m) => h('div', { style: { height: 8, borderRadius: 4, background: 'var(--accent, #ffd400)', width: `${Math.max(1, (v / m) * 100)}%` } });
      const exts = Object.entries(by).sort((a, b) => b[1].s - a[1].s);
      return {
        stats: [['Files', fs.length.toLocaleString()], ['Total size', fmtBytes(total)], ['Average', fmtBytes(total / fs.length)], ['Largest', fmtBytes(max)]],
        custom: h('div', { className: 'stack' },
          h('div', { className: 'panel' }, h('b', null, 'By file type'), h('table', { className: 'dtable', style: { width: '100%', marginTop: 8 } }, h('tbody', null, exts.slice(0, 30).map(([e, v]) => h('tr', { key: e }, h('td', { style: { width: 90 } }, e === '(none)' ? e : `.${e}`), h('td', { style: { width: 70 } }, v.n), h('td', { style: { width: 100 } }, fmtBytes(v.s)), h('td', { style: { width: 70 } }, pctOf(v.s, total)), h('td', null, bar(v.s, exts[0][1].s))))))),
          h('div', { className: 'panel' }, h('b', null, `Largest ${top.length} files`), h('table', { className: 'dtable', style: { width: '100%', marginTop: 8 } }, h('tbody', null, top.map((f, i) => h('tr', { key: i }, h('td', { style: { wordBreak: 'break-all', fontSize: 13 } }, relPath(f)), h('td', { style: { width: 100, whiteSpace: 'nowrap' } }, fmtBytes(f.size)), h('td', { style: { width: 70 } }, pctOf(f.size, total)), h('td', { style: { width: '30%' } }, bar(f.size, max)))))))),
        text: ['path,bytes', ...[...fs].sort((a, b) => b.size - a.size).map((f) => `"${relPath(f).replace(/"/g, '""')}",${f.size}`)].join('\n'), label: 'CSV (all files)', downloadName: 'file-sizes.csv',
      };
    },
  },
  'batch-rename': {
    in: 'files', folder: true, live: true, hint: 'Files are copied into a ZIP with new names; the originals are not changed',
    opts: [
      { k: 'pattern', type: 'text', label: 'Pattern: {name} {n} {date} {ext} {size} {parent}', def: '{name}', wide: true },
      { k: 'find', type: 'text', label: 'Find', def: '' }, { k: 'repl', type: 'text', label: 'Replace with', def: '' },
      { k: 'regex', type: 'check', label: 'Find is a regular expression', def: false },
      { k: 'start', type: 'number', label: '{n} starts at', def: 1 }, { k: 'step', type: 'number', label: '{n} step', def: 1 }, { k: 'pad', type: 'number', label: '{n} zero-pad width', def: 3, min: 0, max: 10 },
      { k: 'case', type: 'select', label: 'Case', def: 'keep', options: [['keep', 'Keep'], ['lower', 'lower case'], ['upper', 'UPPER CASE'], ['title', 'Title Case']] },
      { k: 'spaces', type: 'select', label: 'Spaces', def: 'keep', options: [['keep', 'Keep'], ['dash', 'Replace with -'], ['under', 'Replace with _']] },
      { k: 'extCase', type: 'select', label: 'Extension', def: 'lower', options: [['lower', 'lower case'], ['keep', 'Keep']] },
      { k: 'clean', type: 'check', label: 'Remove accents and special characters', def: false },
      { k: 'order', type: 'select', label: 'Number files in order of', def: 'name', options: [['name', 'Name'], ['date', 'Date modified'], ['size', 'Size'], ['added', 'As added']] },
    ],
    fn: (fs, o) => {
      const sorted = o.order === 'name' ? [...fs].sort((a, b) => relPath(a).localeCompare(relPath(b), undefined, { numeric: true })) : o.order === 'date' ? [...fs].sort((a, b) => a.lastModified - b.lastModified) : o.order === 'size' ? [...fs].sort((a, b) => a.size - b.size) : fs;
      const pairs = renamer(sorted, o); const changed = pairs.filter(([f, n]) => f.name !== n).length;
      const zipIt = async () => { const JSZip = (await import('jszip')).default; const z = new JSZip(); pairs.forEach(([f, n]) => z.file(n, f, { date: new Date(f.lastModified), binary: true })); downloadBlob(await z.generateAsync({ type: 'blob', compression: 'STORE' }), 'renamed-files.zip'); };
      return {
        stats: [['Files', pairs.length], ['Renamed', changed]],
        table: { head: ['Before', 'After'], rows: pairs.slice(0, 500).map(([f, n]) => [relPath(f), n]) },
        custom: h('div', { className: 'row' }, h('button', { className: 'btn btn-lg btn-primary', onClick: zipIt }, `Download ${pairs.length} renamed files (ZIP)`),
          h('button', { className: 'btn btn-lg btn-secondary', onClick: () => downloadBlob(new Blob([pairs.map(([f, n]) => `mv -n -- ${shq(relPath(f))} ${shq([...relPath(f).split('/').slice(0, -1), n].join('/'))}`).join('\n') + '\n'], { type: 'text/x-sh' }), 'rename.sh') }, 'Shell script instead')),
        note: 'Browsers cannot rename files on your disk, so you get renamed copies in a ZIP, or a script that renames the originals.',
      };
    },
  },
  'duplicate-files': {
    in: 'files', folder: true, live: false, button: 'Find duplicates', hint: 'Drop files or a folder. Contents are compared with SHA-256, so names do not matter.',
    fn: async (fs) => {
      const bySize = new Map(); fs.forEach((f) => { if (!f.size) return; const a = bySize.get(f.size) ?? []; a.push(f); bySize.set(f.size, a); });
      const groups = [];
      for (const cand of bySize.values()) {
        if (cand.length < 2) continue;
        const byQuick = new Map(); for (const f of cand) { const k = await quickId(f); const a = byQuick.get(k) ?? []; a.push(f); byQuick.set(k, a); }
        for (const q of byQuick.values()) {
          if (q.length < 2) continue;
          const byFull = new Map(); for (const f of q) { const k = f.size > 64 * 1024 * 1024 ? 'q' : await sha(f); const a = byFull.get(k) ?? []; a.push(f); byFull.set(k, a); }
          for (const [k, g] of byFull) if (g.length > 1) groups.push({ hash: k, files: g });
        }
      }
      const empty = fs.filter((f) => !f.size);
      if (!groups.length) return { note: `No duplicates among ${fs.length} files.${empty.length ? ` (${empty.length} empty files ignored.)` : ''}`, noteKind: 'ok' };
      const wasted = groups.reduce((a, g) => a + g.files[0].size * (g.files.length - 1), 0);
      groups.sort((a, b) => b.files[0].size * b.files.length - a.files[0].size * a.files.length);
      return {
        stats: [['Duplicate groups', groups.length], ['Extra copies', groups.reduce((a, g) => a + g.files.length - 1, 0)], ['Wasted space', fmtBytes(wasted)], ['Files scanned', fs.length]],
        table: { head: ['Group', 'File', 'Size', 'Modified'], rows: groups.flatMap((g, i) => g.files.map((f, j) => [j ? '' : `#${i + 1}`, relPath(f), j ? '' : fmtBytes(f.size), when(f.lastModified)])) },
        text: groups.map((g, i) => `# Group ${i + 1} (${fmtBytes(g.files[0].size)}, sha256 ${g.hash.slice(0, 16)}…)\n${g.files.map((f) => relPath(f)).join('\n')}`).join('\n\n'), label: 'Report', downloadName: 'duplicates.txt',
        note: groups.some((g) => g.hash === 'q') ? 'Files over 64 MB are compared by size and their first and last 64 KB.' : undefined,
      };
    },
  },
  'file-compare': {
    in: 'files', hint: 'Drop exactly two files to compare', live: true,
    fn: async (fs) => {
      if (fs.length < 2) return { note: 'Add a second file to compare.' };
      const [a, b] = fs.slice(-2);
      const [ha, hb] = await Promise.all([sha(a), sha(b)]);
      const base = [['', a.name, b.name], ['Size', fmtBytes(a.size), fmtBytes(b.size)], ['Modified', when(a.lastModified), when(b.lastModified)], ['SHA-256', ha.slice(0, 24) + '…', hb.slice(0, 24) + '…']];
      if (ha === hb) return { big: ['Result', 'Identical'], table: { head: base[0], rows: base.slice(1) }, note: 'The two files have exactly the same bytes.', noteKind: 'ok' };
      const [da, db] = await Promise.all([detect(a), detect(b)]);
      if (da.text && db.text && a.size < 5e6 && b.size < 5e6) {
        const { diffArrays } = await import('../../lib/diff.js');
        const [ta, tb] = await Promise.all([a.text(), b.text()]);
        const d = diffArrays(ta.split(/\r?\n/), tb.split(/\r?\n/));
        const add = d.filter((x) => x[0] === '+').length, del = d.filter((x) => x[0] === '-').length;
        const html = `<pre style="font:12.5px/1.5 ui-monospace,Menlo,monospace;margin:0;white-space:pre-wrap">${d.map(([op, l]) => `<div style="${op === '+' ? 'background:#e6ffec;color:#044d16' : op === '-' ? 'background:#ffebe9;color:#82071e' : 'color:#57606a'}">${op === ' ' ? '  ' : op + ' '}${escHtml(l)}</div>`).join('')}</pre>`;
        return { big: ['Result', 'Different'], stats: [['Lines added', add], ['Lines removed', del], ['Unchanged', d.length - add - del]], table: { head: base[0], rows: base.slice(1) }, iframe: `<!doctype html><meta charset="utf-8"><body style="margin:8px;background:#fff">${html}`, height: 500 };
      }
      const CH = 1 << 20; let first = -1, diff = 0; const n = Math.min(a.size, b.size);
      for (let o = 0; o < n; o += CH) { const [x, y] = await Promise.all([a.slice(o, o + CH).arrayBuffer(), b.slice(o, o + CH).arrayBuffer()].map((p) => p.then((v) => new Uint8Array(v)))); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) { diff++; if (first < 0) first = o + i; } }
      diff += Math.abs(a.size - b.size); if (first < 0) first = n;
      return { big: ['Result', 'Different'], stats: [['First difference at', `0x${first.toString(16).toUpperCase()} (byte ${first.toLocaleString()})`], ['Bytes that differ', `${diff.toLocaleString()} (${pctOf(diff, Math.max(a.size, b.size))})`]], table: { head: base[0], rows: [...base.slice(1), ['Type', da.label, db.label]] } };
    },
  },
  'folder-inspector': {
    in: 'files', folder: true, hint: 'Choose or drop a folder to get a full overview (nothing is uploaded)',
    fn: (fs) => {
      const tree = {}; let dirs = new Set(); let deep = ''; const total = fs.reduce((a, f) => a + f.size, 0);
      for (const f of fs) { const parts = relPath(f).split('/'); let node = tree; parts.slice(0, -1).forEach((p, i) => { dirs.add(parts.slice(0, i + 1).join('/')); node = (node[p] ??= { __files: [], __size: 0 }); node.__size += f.size; }); (node.__files ??= []).push(f); if (relPath(f).length > deep.length) deep = relPath(f); }
      const lines = []; let shown = 0;
      const walk = (node, pre) => {
        const ds = Object.keys(node).filter((k) => !k.startsWith('__')).sort(); const files = (node.__files ?? []).sort((a, b) => a.name.localeCompare(b.name));
        const items = [...ds.map((d) => ['d', d]), ...files.map((f) => ['f', f])];
        items.forEach(([t, v], i) => { if (shown++ > 3000) return; const last = i === items.length - 1; const br = last ? '└── ' : '├── ';
          if (t === 'd') { lines.push(`${pre}${br}${v}/  (${fmtBytes(node[v].__size)})`); walk(node[v], pre + (last ? '    ' : '│   ')); } else lines.push(`${pre}${br}${v.name}  ${fmtBytes(v.size)}`); });
      };
      walk(tree, '');
      const by = {}; fs.forEach((f) => { const e = ext(f.name) || '(none)'; by[e] = (by[e] ?? 0) + 1; });
      const newest = fs.reduce((a, f) => (f.lastModified > (a?.lastModified ?? 0) ? f : a), null), oldest = fs.reduce((a, f) => (f.lastModified < (a?.lastModified ?? Infinity) ? f : a), null);
      const maxDepth = Math.max(...fs.map((f) => relPath(f).split('/').length - 1));
      return {
        stats: [['Files', fs.length.toLocaleString()], ['Folders', dirs.size.toLocaleString()], ['Total size', fmtBytes(total)], ['Max depth', maxDepth]],
        rows: [['Newest file', `${relPath(newest)} (${when(newest.lastModified)})`], ['Oldest file', `${relPath(oldest)} (${when(oldest.lastModified)})`], ['Longest path', `${deep} (${deep.length} chars)`], ['Empty files', fs.filter((f) => !f.size).length], ['Hidden files (dot-files)', fs.filter((f) => f.name.startsWith('.')).length], ['File types', Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([e, n]) => `${e} ${n}`).join(' · ')]],
        text: lines.join('\n') + (shown > 3000 ? '\n… (tree truncated)' : ''), label: 'Tree', downloadName: 'folder-tree.txt',
      };
    },
  },
  'zip-tool': {
    in: 'file', accept: '.zip,.tar,.gz,.tgz,.docx,.xlsx,.pptx,.epub,.apk,.jar,application/zip', hint: 'ZIP, TAR, TAR.GZ / TGZ or GZ. Extracted on this device.',
    fn: async (f) => {
      const entries = await readArchive(f); const files = entries.filter((e) => !e.dir);
      const total = files.reduce((a, e) => a + e.size, 0);
      return { stats: [['Files', files.length], ['Folders', entries.length - files.length], ['Unpacked size', fmtBytes(total)], ['Archive size', fmtBytes(f.size)], ['Archive vs. unpacked', pctOf(f.size, total)]], custom: h(ArchiveView, { entries, name: f.name, key: f.name + f.size }) };
    },
  },
  'zip-browser': {
    in: 'file', accept: '.zip,.tar,.gz,.tgz,.docx,.xlsx,.pptx,.epub,.apk,.jar,application/zip', hint: 'Browse ZIP, TAR, TAR.GZ / TGZ, DOCX, EPUB… and preview files without extracting',
    fn: async (f) => {
      const entries = await readArchive(f); const files = entries.filter((e) => !e.dir);
      return { stats: [['Entries', entries.length], ['Unpacked size', fmtBytes(files.reduce((a, e) => a + e.size, 0))]], custom: h(ArchiveView, { entries, name: f.name, browse: true, key: f.name + f.size }) };
    },
  },
  'hex-viewer': {
    in: 'file', hint: 'Any file, any size: only the visible page is read',
    fn: async (f) => { const d = await detect(f); return { stats: [['Size', `${fmtBytes(f.size)} (${f.size.toLocaleString()} B)`], ['Type', d.label]], custom: h(HexView, { file: f, key: f.name + f.size + f.lastModified }) }; },
  },
};
