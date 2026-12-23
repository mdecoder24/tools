// Turns pages into HTML at build time. Only scripts/prerender.mjs uses this file.
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import App from './App.jsx';
import ABOUT from './data/categories.json';
import { CATEGORIES, TOTAL } from './data/catalog.js';
import { LEARN, articles, guideOf, loadGuide } from './lib/guide.js';
import { HIDDEN, HOME_FAQ, headTags, indexed, pageMeta } from './lib/seo.js';
import { KRUDEX_URL, SITE_URL } from './lib/site.js';

export const prepare = () => Promise.all([LEARN, ...CATEGORIES.map((c) => c.id)].map(loadGuide));
export const render = (path) => ({ meta: pageMeta(path), tags: headTags(pageMeta(path)), html: renderToString(<StaticRouter location={path}><App /></StaticRouter>) });
export { ABOUT, CATEGORIES, HIDDEN, HOME_FAQ, articles, indexed, KRUDEX_URL, SITE_URL, TOTAL, guideOf };
