import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

const CLIENT = import.meta.env.VITE_ADSENSE_CLIENT?.trim();
const SLOTS = {
  tool: import.meta.env.VITE_ADSENSE_SLOT_TOOL?.trim(),
  home: import.meta.env.VITE_ADSENSE_SLOT_HOME?.trim(),
  category: import.meta.env.VITE_ADSENSE_SLOT_CATEGORY?.trim(),
};
export const ADS_ON = !!CLIENT;

/**
 * A responsive AdSense display unit. Renders nothing unless VITE_ADSENSE_CLIENT and the
 * matching VITE_ADSENSE_SLOT_* are set. Remounts on every route change so the single-page
 * app requests a fresh ad per page, as a full page load would.
 */
export default function AdSlot({ place }) {
  const { pathname } = useLocation();
  const slot = SLOTS[place];
  if (!CLIENT || !slot) return null;
  return <AdUnit key={pathname} slot={slot} />;
}

function AdUnit({ slot }) {
  const ins = useRef(null);
  useEffect(() => {
    // StrictMode mounts twice in development; only fill an <ins> once.
    if (!ins.current || ins.current.dataset.adsbygoogleStatus) return;
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch { /* blocked by an ad blocker */ }
  }, []);
  return (
    <aside className="ad-slot" aria-label="Advertisement">
      <span className="ad-label">Advertisement</span>
      <ins ref={ins} className="adsbygoogle" style={{ display: 'block' }} data-ad-client={CLIENT} data-ad-slot={slot}
        data-ad-format="auto" data-full-width-responsive="true" {...(import.meta.env.DEV ? { 'data-adtest': 'on' } : {})} />
    </aside>
  );
}
