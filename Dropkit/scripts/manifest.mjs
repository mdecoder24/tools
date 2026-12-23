// Builds src/tools/manifest.json: { slug: group } for every declarative tool definition.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const catalog = new Set(JSON.parse(readFileSync(new URL('src/data/tools.json', root))).map((t) => t.slug));
const out = {}; const unknown = [];
for (const f of readdirSync(new URL('src/tools/defs/', root)).filter((x) => x.endsWith('.js')).sort()) {
  const group = f.replace(/\.js$/, '');
  const { defs } = await import(new URL(`src/tools/defs/${f}`, root));
  for (const slug of Object.keys(defs)) { if (!catalog.has(slug)) unknown.push(`${group}:${slug}`); else out[slug] = group; }
}
writeFileSync(new URL('src/tools/manifest.json', root), JSON.stringify(out, null, 0));
console.log(`manifest: ${Object.keys(out).length} engine tools`);
if (unknown.length) console.warn('Not in catalog (ignored):', unknown.join(', '));
