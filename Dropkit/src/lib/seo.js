// What search engines, AI assistants and link previews read about each page. Used in the browser (lib/head.js) and by
// scripts/prerender.mjs, so both always say the same.
import ABOUT from '../data/categories.json';
import { CATEGORIES, CAT_BY_ID, TOOLS_LIST, TOOL_BY_SLUG, TOTAL } from '../data/catalog.js';
import { CONTACT_EMAIL, KRUDEX_URL, SITE_URL } from './site.js';
import { LEARN, articles, guideOf } from './guide.js';

export const HOME_FAQ = [
  ['What is Dropkit?', `Dropkit is a free website by Krudex with ${TOTAL} online tools for images, PDFs, video, audio, text, data, code, design, business and security. The tools run in your browser.`],
  ['Are my files uploaded to a server?', 'No. Your browser opens and processes files on your own device. The only tool that sends what you enter anywhere is the HTTP Client, which sends your request to the address you type.'],
  ['Is it really free?', 'Yes. Every tool is free, with no account, no paid plan and no watermark.'],
  ['Which browsers and devices does it work on?', 'Current versions of Chrome, Edge, Firefox and Safari, on computers, tablets and phones. Some video tools depend on the formats your browser can encode.'],
];

const url = (path) => SITE_URL + path;
const ORG = { '@type': 'Organization', '@id': `${KRUDEX_URL}/#organization`, name: 'Krudex', url: KRUDEX_URL, logo: url('/icon-512.png') };
const SITE = { '@type': 'WebSite', '@id': url('/#website'), name: 'Dropkit', alternateName: 'Dropkit by Krudex', url: url('/'), inLanguage: 'en', publisher: { '@id': ORG['@id'] } };
const faqPage = (path, list) => ({ '@type': 'FAQPage', '@id': url(`${path}#faq`), mainEntity: list.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const trail = (path, steps) => ({ '@type': 'BreadcrumbList', '@id': url(`${path}#breadcrumb`), itemListElement: [['Home', '/'], ...steps].map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: url(p) })) });
const APP = { images: 'MultimediaApplication', media: 'MultimediaApplication', design: 'DesignApplication', developer: 'DeveloperApplication', data: 'DeveloperApplication', business: 'BusinessApplication', pdf: 'BusinessApplication', security: 'SecurityApplication', social: 'SocialNetworkingApplication' };

const PAGES = {
  '/tools/': [`All ${TOTAL} Free Online Tools, A to Z | Dropkit`, `The full list of ${TOTAL} free Dropkit tools for PDFs, images, video, text, data, code and business. No sign-up and no upload.`],
  '/learn/': ['Guides: PDF, Image, Data and Security How-Tos | Dropkit', 'Short, practical answers: merge PDFs without uploading, compress a photo to 100 KB, redact a PDF properly, fix JSON errors and more.'],
  '/guide/': ['How to Use Dropkit: Guide and Help | Dropkit', 'How to find a tool, open your file and save the result, what stays private, and what to do when something goes wrong.'],
  '/privacy/': ['Privacy | Dropkit', 'Dropkit tools run in your browser. Files are processed on your device and are never uploaded. What is stored, and how to delete it.'],
  '/terms/': ['Terms of Use | Dropkit', 'The terms for using the free Dropkit tools by Krudex.'],
  '/contact/': ['Contact | Dropkit', 'Questions, bug reports or an idea for a new tool: how to contact Dropkit by Krudex.'],
  '/support/': ['Support Dropkit', 'Every Dropkit tool is free. If they save you time, you can help keep them running.'],
};
const PERSONAL = { '/recent/': 'Recent', '/favorites/': 'Favorites', '/settings/': 'Settings' };

/** Pages worth finding, in sitemap order. Guides are added by indexed(), once they are loaded. */
export const indexed = () => [...INDEXED, '/learn/', ...Object.keys(articles() ?? {}).map((s) => `/learn/${s}/`)];
const INDEXED = ['/', '/tools/', ...CATEGORIES.map((c) => `/${c.id}/`), ...TOOLS_LIST.map((t) => `/tools/${t.slug}/`), '/guide/', '/privacy/', '/terms/', ...(CONTACT_EMAIL ? ['/contact/'] : []), '/support/'];
/** Pages that exist but only show the visitor's own data. */
export const HIDDEN = [...Object.keys(PERSONAL), ...(CONTACT_EMAIL ? [] : ['/contact/'])];

/** { title, description, canonical?, image, graph?, index } for a path. */
export function pageMeta(pathname) {
  const path = pathname.endsWith('/') ? pathname : `${pathname}/`;
  const base = { index: true, canonical: url(path), image: url('/og/home.png') };
  if (path === '/') return { ...base, title: `Dropkit: ${TOTAL} Free Online Tools, No Upload, No Sign-Up`,
    description: `${TOTAL} free online tools for PDFs, images, video, text, data and code. They run in your browser: no upload, no sign-up, no watermark.`,
    graph: [ORG, SITE, faqPage(path, HOME_FAQ)] };

  const cat = CAT_BY_ID[path.slice(1, -1)];
  if (cat) return { ...base, image: url(`/og/${cat.id}.png`), title: `${cat.tools.length} Free Online ${cat.title.replace(/ tools$/, ' Tools')}, No Upload | Dropkit`,
    description: `${cat.tools.length} free online ${cat.title === 'Utilities' ? 'utilities' : cat.title.replace(/^(?!PDF)./, (x) => x.toLowerCase())}: ${cat.tools.slice(0, 3).map((t) => t.name).join(', ')} and more. No sign-up. They run in your browser.`,
    graph: [ORG, SITE, trail(path, [[cat.title, path]]), faqPage(path, ABOUT[cat.id].faq),
      { '@type': 'CollectionPage', '@id': url(`${path}#page`), name: cat.title, description: ABOUT[cat.id].intro, url: url(path), isPartOf: { '@id': SITE['@id'] },
        mainEntity: { '@type': 'ItemList', numberOfItems: cat.tools.length, itemListElement: cat.tools.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, url: url(`/tools/${t.slug}/`) })) } }] };

  const tool = TOOL_BY_SLUG[path.match(/^\/tools\/([^/]+)\/$/)?.[1]];
  if (tool) {
    const g = guideOf(tool), c = CAT_BY_ID[tool.cat];
    const title = g?.title ?? `${tool.name} | Dropkit`, description = g?.desc ?? tool.desc;
    return { ...base, image: url(`/og/${tool.cat}.png`), title, description,
      graph: [ORG, SITE, trail(path, [[c.title, `/${c.id}/`], [tool.name, path]]),
        { '@type': 'WebApplication', '@id': url(`${path}#app`), name: tool.name, description: tool.desc, url: url(path), applicationCategory: APP[tool.cat] ?? 'UtilitiesApplication',
          operatingSystem: 'Any', browserRequirements: 'Requires JavaScript and a current web browser', isAccessibleForFree: true, inLanguage: 'en',
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, ...(g?.opts ? { featureList: g.opts } : {}), publisher: { '@id': ORG['@id'] }, isPartOf: { '@id': SITE['@id'] } },
        ...(g ? [faqPage(path, g.faq)] : [])] };
  }

  const slug = path.match(/^\/learn\/([^/]+)\/$/)?.[1];
  const a = slug && guideOf({ cat: LEARN, slug });
  if (a) return { ...base, title: a.title.length > 52 ? a.title : `${a.title} | Dropkit`, description: a.desc, type: 'article',
    graph: [ORG, SITE, trail(path, [['Guides', '/learn/'], [a.title, path]]),
      { '@type': 'Article', '@id': url(`${path}#article`), headline: a.title, description: a.desc, abstract: a.answer, url: url(path), mainEntityOfPage: url(path), image: base.image, inLanguage: 'en',
        datePublished: a.published ?? a.updated, dateModified: a.updated, author: { '@id': ORG['@id'] }, publisher: { '@id': ORG['@id'] }, isPartOf: { '@id': SITE['@id'] },
        mentions: a.tools.map((s) => ({ '@type': 'WebApplication', '@id': url(`/tools/${s}/#app`), name: TOOL_BY_SLUG[s].name, url: url(`/tools/${s}/`) })) }] };

  const page = PAGES[path];
  if (page) return { ...base, title: page[0], description: page[1], index: !HIDDEN.includes(path), graph: [ORG, SITE, trail(path, [[page[0].split(' | ')[0], path]])] };
  return { ...base, canonical: null, index: false, title: `${PERSONAL[path] ?? 'Page not found'} | Dropkit`, description: 'Free online tools that run in your browser.' };
}

/** The same as a list of head elements: [tag, attributes, text?]. */
export function headTags(m) {
  const meta = (k, v, attr = 'name') => ['meta', { [attr]: k, content: v }];
  const og = (k, v) => meta(`og:${k}`, v, 'property');
  return [
    meta('description', m.description),
    meta('robots', m.index ? 'index, follow, max-image-preview:large, max-snippet:-1' : 'noindex, follow'),
    ...(m.canonical ? [['link', { rel: 'canonical', href: m.canonical }], og('url', m.canonical)] : []),
    og('type', m.type ?? 'website'), og('site_name', 'Dropkit by Krudex'), og('title', m.title), og('description', m.description),
    og('image', m.image), og('image:width', '1200'), og('image:height', '630'), og('image:alt', 'Dropkit by Krudex: free online tools that run in your browser'),
    meta('twitter:card', 'summary_large_image'),
    ...(m.graph ? [['script', { type: 'application/ld+json' }, JSON.stringify({ '@context': 'https://schema.org', '@graph': m.graph })]] : []),
  ];
}
