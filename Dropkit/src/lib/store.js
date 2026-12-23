import { useEffect, useState, useSyncExternalStore } from 'react';

const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
// Storage can be full or blocked (private mode, strict settings); favorites/history are optional, so never crash.
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* not saved */ } emit(); };

function useLS(key, def) {
  const raw = useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    () => { try { return localStorage.getItem(key); } catch { return null; } },
    () => null, // while pre-rendering there is no visitor yet
  );
  try { return raw ? JSON.parse(raw) : def; } catch { return def; }
}

export const useFavorites = () => useLS('kg.favorites', []);
export function toggleFavorite(slug) {
  const f = read('kg.favorites', []);
  write('kg.favorites', f.includes(slug) ? f.filter((s) => s !== slug) : [slug, ...f]);
}

export const clearFavorites = () => write('kg.favorites', []);

/** Drafts and settings that individual tools save under the "kx:" prefix (business documents, LaTeX, clocks…). */
export function clearToolData() {
  try { Object.keys(localStorage).filter((k) => k.startsWith('kx:')).forEach((k) => localStorage.removeItem(k)); } catch { /* storage blocked */ }
}

export const useRecent = () => useLS('kg.recent', []);
export function pushRecent(slug) {
  const r = read('kg.recent', []).filter((x) => x.slug !== slug);
  write('kg.recent', [{ slug, at: Date.now() }, ...r].slice(0, 30));
}
export const clearRecent = () => write('kg.recent', []);

export const useThemePref = () => useLS('kg.theme', 'system');
export const setThemePref = (v) => write('kg.theme', v);

export function useApplyTheme() {
  const pref = useThemePref();
  const [sysDark, setSysDark] = useState(() => !import.meta.env.SSR && matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const m = matchMedia('(prefers-color-scheme: dark)');
    const h = (e) => setSysDark(e.matches);
    m.addEventListener('change', h);
    return () => m.removeEventListener('change', h);
  }, []);
  const dark = pref === 'dark' || (pref === 'system' && sysDark);
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);
  return dark;
}

export function timeAgo(t) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}
