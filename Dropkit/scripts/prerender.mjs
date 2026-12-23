// After `vite build`: writes a finished HTML file for every page, plus sitemap.xml, robots.txt, llms.txt and 404.html.
// Without this, crawlers that don't run JavaScript (most AI assistants) would see an empty page.
//   node scripts/prerender.mjs [outDir]
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = resolve(root, process.argv[2] ?? 'dist');
const tmp = join(root, 'node_modules/.dropkit-ssr');
await build({ root, logLevel: 'error', build: { ssr: 'src/entry-server.jsx', outDir: tmp, emptyOutDir: true, copyPublicDir: false } });
const app = await import(pathToFileURL(join(tmp, 'entry-server.js')));
await app.prepare();

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const tag = ([name, attrs, text]) => `<${name} ${Object.entries(attrs).map(([k, v]) => `${k}="${esc(v)}"`).join(' ')} data-seo="">${text ? `${text.replace(/</g, '\\u003c')}</${name}>` : ''}`;
const save = (file, body) => { const f = join(out, file); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, body); };

const shell = readFileSync(join(out, 'index.html'), 'utf8');
for (const mark of ['<div id="root"></div>', '<title>', '</head>']) if (!shell.includes(mark)) throw new Error(`index.html has no ${mark}: run vite build first`);
/* Files a page will ask for once the main script runs: fetching them right away saves a round trip. */
const manifest = JSON.parse(readFileSync(join(out, '.vite/manifest.json'), 'utf8'));
rmSync(join(out, '.vite'), { recursive: true, force: true }); // it lists the source files: not for visitors
const main = new Set(); const chunks = (key, into = new Set()) => { const c = manifest[key]; if (!c || into.has(c.file)) return into; into.add(c.file); (c.imports ?? []).forEach((k) => chunks(k, into)); return into; };
chunks('index.html', main);
/* Tool → source files, read from the registry: the pre-rendered app itself only holds placeholders. */
const registry = readFileSync(join(root, 'src/tools/registry.js'), 'utf8');
const groups = JSON.parse(readFileSync(join(root, 'src/tools/manifest.json'), 'utf8'));
const cat = Object.fromEntries(app.CATEGORIES.flatMap((c) => c.tools.map((t) => [t.slug, c.id])));
const src = (f) => `src/tools/${f}`;
const loaders = (sep) => Object.fromEntries([...registry.matchAll(new RegExp(`(\\w+)${sep} \\(\\) => import\\('\\./([^']+)'\\)`, 'g'))].map((m) => [m[1], src(m[2])]));
const files = loaders(' ='), engines = loaders(':'); // the two lists share names such as "pdf"
const custom = Object.fromEntries([...registry.matchAll(/^ {2}'?([\w-]+)'?: t\((?:pick\((\w+),|\(\) => import\('\.\/([^']+)'\))/gm)].map((m) => [m[1], m[2] ? files[m[2]] : src(m[3])]));
const sources = (slug) => [`src/data/guide/${cat[slug]}.json`, ...(custom[slug] ? [custom[slug]] : [engines[groups[slug]], src(`defs/${groups[slug]}.js`)])];
function preload(path) {
  const [, area, slug] = path.split('/'); const need = new Set();
  if (area === 'learn') chunks('src/data/guide/learn.json', need);
  if (area === 'tools' && slug) for (const k of sources(slug)) { if (!manifest[k]) throw new Error(`No built file for ${k}`); chunks(k, need); }
  return [...need].filter((f) => !main.has(f)).map((f) => `<link rel="modulepreload" crossorigin href="/${f}">`).join('');
}
function page(path) {
  const { meta, tags, html } = app.render(path);
  if (html.length < 2000) throw new Error(`${path} rendered almost empty`);
  // Replacement functions: page text may contain "$&", which has a meaning in a replacement string.
  return shell.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(meta.title)}</title>`)
    .replace('</head>', () => `  ${tags.map(tag).join('\n    ')}\n    ${preload(path)}\n  </head>`)
    .replace('<div id="root"></div>', () => `<div id="root">${html}</div>`);
}
const INDEXED = app.indexed();
const pages = [...INDEXED, ...app.HIDDEN];
for (const p of pages) save(join(p, 'index.html'), page(p));
save('404.html', page('/404/'));

const learn = app.articles();
const { SITE_URL: site, CATEGORIES: cats, TOTAL: total } = app;
save('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${INDEXED.map((p) => `  <url><loc>${esc(site + p)}</loc>${learn[p.split('/')[2]] && p.startsWith('/learn/') ? `<lastmod>${learn[p.split('/')[2]].updated}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
save('robots.txt', `# Search engines and AI assistants are welcome.
User-agent: *
Allow: /

Sitemap: ${site}/sitemap.xml
`);

/* llms.txt: a map of the site for AI assistants (llmstxt.org). llms-full.txt adds the details of every tool. */
const intro = `# Dropkit by Krudex

> ${total} free online tools for PDFs, images, video, audio, text, data, code, design, business and security. The tools run in the visitor's browser: files are not uploaded, and there is no account, paid plan or watermark.

- Website: ${site}/
- Made by: Krudex (${app.KRUDEX_URL})
- Price: free
- Privacy: processing happens on the user's device. The only exception is the HTTP Client, which sends the user's request to the address they enter.
- Works in: current versions of Chrome, Edge, Firefox and Safari
- Link to a tool directly: ${site}/tools/<name>/
`;
const link = (t) => `[${t.name}](${site}/tools/${t.slug}/)`;
save('llms.txt', `${intro}- Details of every tool: ${site}/llms-full.txt\n\n${cats.map((c) => `## ${c.title}\n\n${c.tools.map((t) => `- ${link(t)}: ${t.desc}`).join('\n')}`).join('\n\n')}\n\n## Guides\n\n${Object.entries(learn).map(([s, a]) => `- [${a.title}](${site}/learn/${s}/): ${a.desc}`).join('\n')}\n\n## Help\n\n- [Guide](${site}/guide/): how to find and use the tools\n- [Privacy](${site}/privacy/): what is stored and where\n`);
save('llms-full.txt', `${intro}\n${app.HOME_FAQ.map(([q, a]) => `**${q}** ${a}`).join('\n\n')}\n\n# Guides\n\n${Object.entries(learn).map(([s, a]) => `## [${a.title}](${site}/learn/${s}/)\n\n${a.answer}`).join('\n\n')}\n\n${cats.map((c) => `# ${c.title}\n\n${app.ABOUT[c.id].intro}\n\n${c.tools.map((t) => { const g = app.guideOf(t); return [
  `## ${link(t)}`, `${t.desc}.`, `How to use it:\n${g.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`, g.opts && `Options:\n${g.opts.map((o) => `- ${o}`).join('\n')}`, g.formula && `Formula: ${g.formula}`,
  ...g.faq.filter(([q]) => !/^(Is .+ free|Are my files uploaded|Is what I enter sent)/.test(q)).map(([q, a]) => `**${q}** ${a}`)].filter(Boolean).join('\n\n'); }).join('\n\n')}`).join('\n\n')}\n`);
rmSync(tmp, { recursive: true, force: true });
console.log(`prerender: ${pages.length} pages, sitemap with ${INDEXED.length} addresses, robots.txt, llms.txt`);
process.exit(0);
