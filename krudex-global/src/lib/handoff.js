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

export function routeForFile(f) {
  const n = f.name.toLowerCase();
  const t = f.type;
  if (t.startsWith('image/')) return 'image-compress';
  if (t === 'application/pdf' || n.endsWith('.pdf')) return 'pdf-merge';
  if (n.endsWith('.json')) return 'json-formatter';
  if (n.endsWith('.csv') || n.endsWith('.tsv')) return 'csv-studio';
  if (n.endsWith('.zip')) return 'zip-tool';
  if (t.startsWith('audio/')) return 'audio-inspector';
  if (t.startsWith('video/')) return 'video-frames';
  if (n.match(/\.(ttf|otf|woff2?)$/)) return 'file-inspector';
  if (t.startsWith('text/') || n.match(/\.(md|txt|log)$/)) return 'word-counter';
  return 'hash-generator';
}
