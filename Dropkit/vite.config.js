import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import JavaScriptObfuscator from 'javascript-obfuscator'

/**
 * Code protection for production builds (`vite build`).
 *
 * This cannot make a client-side app impossible to reverse-engineer — the browser
 * must receive the code to run it — but it raises the effort bar considerably:
 * our own source is scrambled (renamed identifiers, encoded string table) so the
 * shipped bundle is not human-readable and does not map back to our file layout.
 *
 * Only our own chunks (those containing files from /src/) are obfuscated. Vendored
 * libraries (React, pdf.js, …) are left as-is: they are public anyway, and running
 * the obfuscator over megabytes of library code would bloat the bundle and risk
 * breakage for no benefit. Set VITE_OBFUSCATE=off to skip this (e.g. to debug a build).
 */
const LEGAL_BANNER =
  '/*! Dropkit by Krudex — © ' + new Date().getFullYear() +
  ' Krudex. All rights reserved. Unauthorized copying, reuse, or' +
  ' reverse-engineering of this code is prohibited. See /terms. */\n';

function codeProtection(enabled) {
  return {
    name: 'dropkit-code-protection',
    apply: 'build',
    enforce: 'post',
    // Runs after Vite's minification, so we obfuscate already-minified ES output.
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== 'chunk' || !file.fileName.endsWith('.js')) continue;
        const isOurs = Object.keys(file.modules || {}).some(
          // Data files hold public page text: scrambling them would only slow the site down.
          (id) => id.includes('/src/') && !id.includes('/node_modules/') && !id.endsWith('.json'),
        );
        if (!enabled || !isOurs) {
          file.code = LEGAL_BANNER + file.code;
          continue;
        }
        const result = JavaScriptObfuscator.obfuscate(file.code, {
          compact: true,
          target: 'browser',
          // Conservative set: scrambles names and strings without the fragile,
          // slow transforms (control-flow flattening, self-defending, debug traps)
          // that can silently break a large React app or tank runtime performance.
          identifierNamesGenerator: 'hexadecimal',
          renameGlobals: false,
          simplify: true,
          stringArray: true,
          stringArrayEncoding: ['base64'],
          stringArrayThreshold: 0.75,
          splitStrings: false,
          numbersToExpressions: false,
          controlFlowFlattening: false,
          deadCodeInjection: false,
          selfDefending: false,
          debugProtection: false,
          disableConsoleOutput: false,
          unicodeEscapeSequence: false,
        });
        file.code = LEGAL_BANNER + result.getObfuscatedCode();
      }
    },
  };
}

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
  const ga = env.VITE_GA_ID?.trim();
  if (ga && !/^G-[A-Z0-9]{6,14}$/.test(ga)) throw new Error(`VITE_GA_ID must look like G-ABC1234567 (got "${ga}")`);
  const obfuscate = env.VITE_OBFUSCATE?.trim().toLowerCase() !== 'off';
  return {
    plugins: [react(), adsense(client), codeProtection(obfuscate)],
    // Never ship source maps to production: they would hand out a readable copy
    // of the original source. (This is Vite's default; set explicitly to be sure.)
    // The manifest tells scripts/prerender.mjs which files each page needs; that script then deletes it.
    build: {
      sourcemap: false, manifest: true,
      // React and the tool list get their own files, so they are not scrambled (that makes them larger) and stay cached between deploys.
      rolldownOptions: { output: { codeSplitting: { groups: [
        { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler|cookie|set-cookie-parser)[\\/]/ },
        { name: 'tools', test: /src[\\/](data[\\/](tools|categories)|tools[\\/]manifest)\.json$/ },
      ] } } },
    },
  };
})
