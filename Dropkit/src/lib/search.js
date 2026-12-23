import { CAT_BY_ID } from '../data/catalog.js';

const FILLER = new Set(['a', 'an', 'the', 'to', 'my', 'and', 'for', 'of', 'in', 'into', 'from', 'with', 'tool', 'tools', 'how']);

/** 0 = no match. Every word must match somewhere, in any order, so "pdf compress" finds "Compress PDF". */
export function scoreTool(tool, query) {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const name = tool.name.toLowerCase();
  if (name === q) return 1000;
  let words = q.split(/[\s\-_/]+/).filter(Boolean);
  const useful = words.filter((w) => !FILLER.has(w));
  if (useful.length) words = useful;
  const nameWords = name.split(/[^a-z0-9]+/);
  const slug = tool.slug, desc = tool.desc.toLowerCase(), cat = CAT_BY_ID[tool.cat].name.toLowerCase();
  let total = name.startsWith(q) ? 60 : name.includes(q) ? 40 : 0;
  for (const w of words) {
    if (nameWords.includes(w)) total += 30;
    else if (nameWords.some((n) => n.startsWith(w))) total += 24;
    else if (name.includes(w)) total += 16;
    else if (slug.includes(w)) total += 12;
    else if (desc.includes(w)) total += 6;
    else if (cat.includes(w)) total += 3;
    else return 0;
  }
  return total / words.length + (tool.featured ? 2 : 0);
}

export function searchTools(tools, query) {
  return tools.map((t) => [scoreTool(t, query), t]).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0]).map(([, t]) => t);
}

/** Same-category tools, those sharing words with this tool's slug first. */
export function relatedTools(tool, count = 8) {
  const words = new Set(tool.slug.split('-').filter((w) => w.length > 2));
  const shared = (t) => t.slug.split('-').filter((w) => words.has(w)).length;
  return CAT_BY_ID[tool.cat].tools.filter((t) => t.slug !== tool.slug).map((t, i) => [shared(t), i, t])
    .sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, count).map(([, , t]) => t);
}
