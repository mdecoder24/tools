// Page copy of the tools (src/data/guide/<category>.json, built by scripts/content.mjs), loaded per category.
import { useEffect, useState } from 'react';

const FILES = import.meta.glob('../data/guide/*.json', { import: 'default' });
const loaded = {};

/** Guides at /learn/ are stored the same way, as category "learn". */
export const LEARN = 'learn';
export const articles = () => loaded[LEARN];

export const guideOf = (tool) => (tool ? loaded[tool.cat]?.[tool.slug] ?? null : null);
export async function loadGuide(cat) {
  const get = FILES[`../data/guide/${cat}.json`];
  if (get) loaded[cat] ??= await get();
}

export function useGuide(tool) {
  const cat = tool?.cat;
  const [, ready] = useState(0);
  useEffect(() => {
    if (!cat || loaded[cat]) return undefined;
    let on = true;
    loadGuide(cat).then(() => { if (on) ready((n) => n + 1); }, () => { /* offline: the tool works without its guide */ });
    return () => { on = false; };
  }, [cat]);
  return guideOf(tool);
}
