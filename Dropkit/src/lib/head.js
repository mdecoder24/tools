import { useEffect } from 'react';
import { TOOL_BY_SLUG } from '../data/catalog.js';
import { LEARN, useGuide } from './guide.js';
import { headTags, pageMeta } from './seo.js';

/** Keeps the title and the tags marked data-seo in step with the current page. */
export function useHead(pathname) {
  const [, area, slug] = pathname.match(/^\/(tools|learn)\/([^/]+)/) ?? [];
  const guide = useGuide(area === 'learn' ? { cat: LEARN, slug } : TOOL_BY_SLUG[slug]);
  useEffect(() => {
    const m = pageMeta(pathname);
    document.title = m.title;
    document.head.querySelectorAll('[data-seo]').forEach((e) => e.remove());
    for (const [tag, attrs, text] of headTags(m)) {
      const e = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      if (text) e.textContent = text;
      e.dataset.seo = '';
      document.head.append(e);
    }
  }, [pathname, guide]);
}
