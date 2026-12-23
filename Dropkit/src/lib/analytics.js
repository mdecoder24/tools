// Google Analytics 4. Off until VITE_GA_ID is set (see .env.example). It learns which pages and tools are opened, never what is typed or which files are used.
import { ADS_ON } from '../components/AdSlot.jsx';
import { SITE_URL } from './site.js';

const ID = import.meta.env.VITE_GA_ID?.trim();
export const ANALYTICS_ON = !!ID;
// Places where analytics cookies need consent first (EEA, UK, Switzerland). Without it, Google gets visits without cookies.
const ASK_FIRST = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IS', 'IE', 'IT', 'LV', 'LI', 'LT', 'LU', 'MT', 'NL', 'NO', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'GB', 'CH'];

let on = false;
function gtag() { window.dataLayer.push(arguments); } // Google's tag needs the arguments object itself, not an array

export function startAnalytics() {
  // Only the real site counts: not local work, not preview deployments. Browsers that ask not to be tracked are left out.
  if (!ID || on || window.location.origin !== new URL(SITE_URL).origin || navigator.globalPrivacyControl) return;
  on = true;
  window.dataLayer = window.dataLayer || [];
  const denied = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' };
  gtag('consent', 'default', { ...denied, analytics_storage: 'denied', region: ASK_FIRST, wait_for_update: 500 });
  gtag('consent', 'default', { analytics_storage: 'granted', ...(ADS_ON ? { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted' } : denied) });
  gtag('js', new Date());
  // Moving between pages is counted by GA itself ("Page changes based on browser history events", on by default).
  gtag('config', ID, ADS_ON ? {} : { allow_google_signals: false, allow_ad_personalization_signals: false });
  const load = () => { const s = document.createElement('script'); s.async = true; s.src = `https://www.googletagmanager.com/gtag/js?id=${ID}`; document.head.append(s); };
  if (document.readyState === 'complete') load(); else window.addEventListener('load', load, { once: true }); // after the page itself
}

export function trackTool(tool) {
  if (on) gtag('event', 'tool_open', { tool: tool.slug, tool_category: tool.cat });
}
