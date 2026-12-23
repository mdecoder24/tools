import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { Search, Home, LayoutGrid, Clock, Star, ChevronRight, Coffee, X, Menu, Sun, Moon, Settings, BookOpen, Lightbulb } from 'lucide-react';
import { CATEGORIES, TOOL_BY_SLUG } from '../data/catalog.js';
import { CatChip, Logo } from './ui.jsx';
import CommandPalette from './CommandPalette.jsx';
import { useHead } from '../lib/head.js';
import { setThemePref, useApplyTheme } from '../lib/store.js';
import { CONTACT_EMAIL, KRUDEX_URL, MOD_KEY } from '../lib/site.js';

export default function Layout() {
  const [palette, setPalette] = useState(false);
  const [side, setSide] = useState(false);
  const loc = useLocation();
  const dark = useApplyTheme();
  useHead(loc.pathname);

  useEffect(() => {
    const h = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); }
      else if (e.key === 'Escape') setSide(false);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  useEffect(() => { setSide(false); window.scrollTo(0, 0); }, [loc.pathname]);

  const openPalette = () => { setSide(false); setPalette(true); };
  const m = loc.pathname.match(/^\/tools\/([^/]+)/);
  const activeCat = m ? TOOL_BY_SLUG[m[1]]?.cat : loc.pathname.split('/')[1];

  return (
    <div className="shell">
      <a href="#main" className="skip-link">Skip to content</a>
      <aside id="sidebar" className={`sidebar ${side ? 'open' : ''}`} aria-label="Site navigation">
        <div className="sidebar-head">
          <Logo />
          <button className="icon-btn plain side-close" aria-label="Close menu" onClick={() => setSide(false)}><X size={20} /></button>
        </div>
        <div className="sidebar-scroll">
          <button className="side-search" onClick={openPalette}>
            <Search size={16} /><span className="grow">Search tools</span>
            <span className="keys"><span className="kbd">{MOD_KEY}</span><span className="kbd">K</span></span>
          </button>
          <nav aria-label="Pages">
            <NavLink to="/" end className="nav-link"><Home size={17} />Home</NavLink>
            <NavLink to="/tools/" end className="nav-link"><LayoutGrid size={17} />All tools</NavLink>
            <NavLink to="/recent/" className="nav-link"><Clock size={17} />Recent</NavLink>
            <NavLink to="/favorites/" className="nav-link"><Star size={17} />Favorites</NavLink>
            <NavLink to="/guide/" className="nav-link"><BookOpen size={17} />How to use</NavLink>
            <NavLink to="/learn/" className="nav-link"><Lightbulb size={17} />Guides</NavLink>
          </nav>
          <nav aria-label="Tool categories">
            <div className="nav-section">Tools</div>
            {CATEGORIES.map((c) => (
              <Link key={c.id} to={`/${c.id}/`} data-cat={c.id} className={`nav-cat ${activeCat === c.id ? 'active' : ''}`} aria-current={activeCat === c.id ? 'page' : undefined}>
                <CatChip cat={c.id} icon={c.icon} size={13} />
                {c.name}
                <span className="count">{c.tools.length}</span>
              </Link>
            ))}
          </nav>
        </div>
        <div className="sidebar-foot">
          <NavLink to="/support/" className="nav-link"><Coffee size={17} />Support us</NavLink>
          <NavLink to="/settings/" className="nav-link"><Settings size={17} />Settings</NavLink>
        </div>
      </aside>
      {side && <div className="backdrop" onClick={() => setSide(false)} />}
      <main className="main" id="main" tabIndex={-1}>
        <Outlet context={{ openPalette, openSide: () => setSide(true), dark }} />
        <footer className="footer">
          <span>© {new Date().getFullYear()} Krudex. Free tools that run in your browser.</span>
          <nav aria-label="Footer">
            <Link to="/tools/">All tools</Link><Link to="/learn/">Guides</Link><Link to="/guide/">How to use</Link><Link to="/privacy/">Privacy</Link>
            <Link to="/terms/">Terms</Link>
            {CONTACT_EMAIL && <Link to="/contact/">Contact</Link>}
            <Link to="/support/">Support us</Link>
          </nav>
        </footer>
      </main>
      <a className="krudex-link" href={KRUDEX_URL} target="_blank" rel="noopener" title="krudex.in" aria-label="Visit krudex.in (opens in a new tab)">
        <img src="/krudex-mark.png" alt="" width="40" height="40" />
      </a>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
    </div>
  );
}

/** crumbs: [[label, to?], …] after Home. The last one is the current page. */
export function Topbar({ crumbs = [] }) {
  const { openPalette, openSide, dark } = useOutletContext();
  return (
    <header className="topbar">
      <button className="icon-btn menu-btn" aria-label="Open menu" aria-controls="sidebar" onClick={openSide}><Menu size={19} /></button>
      <div className="topbar-logo"><Logo /></div>
      {crumbs.length > 0 && (
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          {crumbs.map(([label, to]) => (
            <span key={label}><ChevronRight size={14} aria-hidden="true" />{to ? <Link to={to}>{label}</Link> : <span aria-current="page">{label}</span>}</span>
          ))}
        </nav>
      )}
      <div className="right">
        <button className="icon-btn search-btn" aria-label="Search tools" onClick={openPalette}><Search size={18} /></button>
        <button className="icon-btn" aria-label={dark ? 'Use light theme' : 'Use dark theme'} title={dark ? 'Use light theme' : 'Use dark theme'} onClick={() => setThemePref(dark ? 'light' : 'dark')}>
          {dark ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>
    </header>
  );
}
