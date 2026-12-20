# Dropkit by Krudex

548 browser-based tools in one React app. All processing happens on the user's device.

## Run

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/
```

Deploy `dist/` to any static host. `public/_redirects` (Netlify) and `vercel.json` send every path to the SPA.

## Structure

- `src/data/tools.json`: the full catalog (slug, category, icon, name, description)
- `src/data/catalog.js`: categories, quick actions and the "Most used" list
- `src/tools/registry.js`: tools that are fully built. Any other slug shows a "being built" page
- `src/tools/*.jsx`: tool implementations
- `src/lib/store.js`: favorites, recent tools and theme (localStorage)

## Adding a tool

1. Write a component in `src/tools/` (see `DevTools.jsx` for small examples).
2. Register its catalog slug in `src/tools/registry.js`.

## Ads (Google AdSense)

Ad code is off until you set a publisher ID. Copy `.env.example` to `.env` (or set the same variables in your Vercel/Netlify project settings) and rebuild:

- `VITE_ADSENSE_CLIENT=ca-pub-…`: adds the AdSense verification meta tag and loader script, and publishes `/ads.txt`.
- `VITE_ADSENSE_SLOT_TOOL`, `VITE_ADSENSE_SLOT_HOME`, `VITE_ADSENSE_SLOT_CATEGORY` (optional): manual responsive units below each tool, on the home page and on category pages. Without them, Auto ads (turned on in the AdSense dashboard) decide placement.

The privacy page switches to an advertising disclosure automatically when ads are on.
