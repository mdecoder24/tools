import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

/**
 * Google AdSense: set VITE_ADSENSE_CLIENT=ca-pub-XXXXXXXXXXXXXXXX in .env (see .env.example).
 * When set, this adds the AdSense site-verification meta tag and loader script to index.html
 * and publishes /ads.txt. When unset, the site ships with no ad code at all.
 */
function adsense(client) {
  const pub = client?.replace(/^ca-/, '');
  return {
    name: 'adsense',
    transformIndexHtml() {
      if (!client) return [];
      return [
        { tag: 'meta', attrs: { name: 'google-adsense-account', content: client }, injectTo: 'head' },
        { tag: 'script', attrs: { async: true, crossorigin: 'anonymous', src: `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}` }, injectTo: 'head' },
      ];
    },
    configureServer(server) {
      server.middlewares.use('/ads.txt', (_, res) => { res.setHeader('Content-Type', 'text/plain'); res.end(pub ? adsTxt(pub) : ''); });
    },
    generateBundle() {
      if (pub) this.emitFile({ type: 'asset', fileName: 'ads.txt', source: adsTxt(pub) });
    },
  };
}
// f08c47fec0942fa0 is Google's fixed certification authority ID for AdSense.
const adsTxt = (pub) => `google.com, ${pub}, DIRECT, f08c47fec0942fa0\n`;

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const client = env.VITE_ADSENSE_CLIENT?.trim();
  if (client && !/^ca-pub-\d{10,20}$/.test(client)) throw new Error(`VITE_ADSENSE_CLIENT must look like ca-pub-1234567890123456 (got "${client}")`);
  return { plugins: [react(), adsense(client)] };
})
