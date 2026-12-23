# Dropkit by Krudex

548 browser-based tools in one React app. All processing happens on the user's device.

## Run

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/
```

Deploy `dist/` to any static host. Every page is a finished HTML file, and unknown addresses get `404.html`.

## Search engines and AI assistants

`npm run build` ends with `scripts/prerender.mjs`, which writes the HTML of every page plus `sitemap.xml`, `robots.txt`, `llms.txt` and `llms-full.txt`.

- `src/lib/seo.js`: titles, descriptions, canonical links, share previews and structured data
- `scripts/content.mjs`: builds the guide under each tool (`src/data/guide/`, don't edit by hand) from the tool's own definition and its real output
- `scripts/content/custom.mjs`: the guide text of hand-built tools. The build stops if one is missing
- `scripts/content/extra.mjs`: formulas, extra questions and search titles
- `src/data/categories.json`: introductions and questions on category pages
- `VITE_SITE_URL`: the public address, if it is not https://dropkit.krudex.in
- `scripts/content/articles.mjs`: the guides at `/learn/`. Add an entry to publish a new one
- `npm run indexnow`: after a deploy, tells Bing and other IndexNow search engines which pages exist

Only describe what a tool really does: people and AI assistants repeat these pages.

## Structure

- `src/data/tools.json`: the full catalog (slug, category, icon, name, description)
- `src/data/catalog.js`: categories, quick actions and the "Most used" list
- `src/tools/registry.js`: tools that are fully built. Any other slug shows a "being built" page
- `src/tools/*.jsx`: tool implementations
- `src/lib/store.js`: favorites, recent tools and theme (localStorage)

## Adding a tool

1. Write a component in `src/tools/` (see `DevTools.jsx` for small examples).
2. Register its catalog slug in `src/tools/registry.js`.
3. Describe it in `scripts/content/custom.mjs`.

## Ads (Google AdSense)

Ad code is off until you set a publisher ID. Copy `.env.example` to `.env` (or set the same variables in your Vercel/Netlify project settings) and rebuild:

- `VITE_ADSENSE_CLIENT=ca-pub-…`: adds the AdSense verification meta tag and loader script, and publishes `/ads.txt`.
- `VITE_ADSENSE_SLOT_TOOL`, `VITE_ADSENSE_SLOT_HOME`, `VITE_ADSENSE_SLOT_CATEGORY` (optional): manual responsive units below each tool, on the home page and on category pages. Without them, Auto ads (turned on in the AdSense dashboard) decide placement.

The privacy page switches to an advertising disclosure automatically when ads are on.
