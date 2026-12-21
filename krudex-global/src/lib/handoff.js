// Hands a file or text from the universal drop to the tool page that opens next.
// A handoff is addressed to one tool: if the visitor goes somewhere else first, it is dropped,
// so a stale file never shows up in an unrelated tool.
let pending = null;
const currentTool = () => window.location.pathname.match(/^\/tools\/([^/]+)/)?.[1];

export const setPending = (p, slug) => { pending = { ...p, slug }; };
export const takePending = (kind) => {
  if (pending && pending.slug !== currentTool()) pending = null;
  if (!pending || (kind && pending.kind !== kind)) return null;
  const p = pending;
  pending = null;
  return p;
};

// What a visitor can do with each kind of file. Every slug here must pick the file up with takePending('files').
const ACTIONS = {
  image: [['image-compress', 'Make it smaller'], ['image-convert', 'Convert format'], ['image-resize', 'Resize'], ['image-crop', 'Crop'], ['photo-editor', 'Edit photo'], ['remove-metadata', 'Remove metadata'], ['image-redact', 'Blur or redact'], ['images-to-pdf', 'Turn into a PDF']],
  images: [['batch-compress', 'Make them smaller'], ['batch-convert', 'Convert format'], ['batch-resize', 'Resize all'], ['images-to-pdf', 'Combine into a PDF'], ['image-combine', 'Join side by side'], ['contact-sheet', 'Make a contact sheet'], ['remove-metadata', 'Remove metadata'], ['zip-create', 'Put in a ZIP']],
  pdf: [['pdf-editor', 'Edit'], ['pdf-compress', 'Make it smaller'], ['pdf-split', 'Split pages'], ['pdf-sign', 'Sign'], ['pdf-to-images', 'Convert to images'], ['pdf-to-text', 'Extract text'], ['pdf-organizer', 'Reorder pages'], ['pdf-unlock', 'Remove password']],
  pdfs: [['pdf-merge', 'Merge into one'], ['pdf-organizer', 'Arrange pages'], ['pdf-compare', 'Compare two PDFs'], ['zip-create', 'Put in a ZIP']],
  json: [['json-formatter', 'Format'], ['json-studio', 'Explore and edit'], ['json-to-csv', 'Convert to CSV'], ['json-viewer', 'View as a tree']],
  table: [['csv-studio', 'Explore and edit'], ['csv-chart', 'Make a chart'], ['csv-cleaner', 'Clean up'], ['csv-to-json', 'Convert to JSON']],
  zip: [['zip-browser', 'Look inside'], ['zip-tool', 'Extract files'], ['hash-generator', 'Get a checksum']],
  audio: [['audio-trimmer', 'Trim'], ['audio-converter', 'Convert format'], ['audio-volume', 'Change volume'], ['audio-inspector', 'See details']],
  video: [['video-trim', 'Trim'], ['video-compress', 'Make it smaller'], ['video-converter', 'Convert format'], ['video-to-gif', 'Turn into a GIF'], ['extract-audio', 'Extract the audio'], ['video-frames', 'Save frames']],
  text: [['word-counter', 'Count words'], ['text-cleaner', 'Clean up'], ['text-to-pdf', 'Turn into a PDF'], ['case-converter', 'Change case']],
  other: [['file-inspector', 'See details'], ['zip-create', 'Put in a ZIP'], ['hash-generator', 'Get a checksum'], ['hex-viewer', 'View raw bytes']],
};

export function kindOfFile(f) {
  const n = f.name.toLowerCase(), t = f.type;
  if (t.startsWith('image/')) return 'image';
  if (t === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (n.endsWith('.json')) return 'json';
  if (/\.(csv|tsv)$/.test(n)) return 'table';
  if (n.endsWith('.zip')) return 'zip';
  if (t.startsWith('audio/')) return 'audio';
  if (t.startsWith('video/') || /\.(mkv|mov|m4v)$/.test(n)) return 'video';
  if (t.startsWith('text/') || /\.(md|txt|log)$/.test(n)) return 'text';
  return 'other';
}

/** [[slug, label], …] for dropped files. A mixed selection gets the generic actions. */
export function actionsForFiles(files) {
  const kinds = new Set(files.map(kindOfFile));
  const kind = kinds.size === 1 ? [...kinds][0] : 'other';
  if (files.length === 1) return ACTIONS[kind];
  if (kind === 'image' || kind === 'pdf') return ACTIONS[`${kind}s`];
  return [['zip-create', 'Put in a ZIP'], ['duplicate-files', 'Find duplicates'], ['batch-rename', 'Rename them']];
}

export function actionsForText(text) {
  try { JSON.parse(text); return [...ACTIONS.json]; } catch { /* not JSON */ }
  return ACTIONS.text;
}
