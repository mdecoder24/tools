import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { Search, Home, Clock, Star, ChevronRight, ChevronDown, Coffee, PanelLeftClose, Menu, Sun, Moon, Settings, BookOpen } from 'lucide-react';
import { CATEGORIES, TOOL_BY_SLUG } from '../data/catalog.js';
import { CatChip, Logo } from './ui.jsx';
import CommandPalette from './CommandPalette.jsx';
import { setThemePref, useApplyTheme } from '../lib/store.js';

export default function Layout() {
  const [palette, setPalette] = useState(false);
  const [side, setSide] = useState(false);
  const loc = useLocation();
  const dark = useApplyTheme();

  useEffect(() => {
    const h = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  useEffect(() => { setSide(false); window.scrollTo(0, 0); }, [loc.pathname]);

  const m = loc.pathname.match(/^\/tools\/([^/]+)/);
  const activeCat = m ? TOOL_BY_SLUG[m[1]]?.cat : loc.pathname.split('/')[1];

  return (
    <div className="shell">
      <a href="#main" className="sr-only">Skip to content</a>
      <aside className={`sidebar ${side ? 'open' : ''}`}>
        <div className="sidebar-head">
          <Logo />
          <button className="icon-btn" style={{ border: 0, background: 'none' }} aria-label="Close sidebar" onClick={() => setSide(false)}>
            <PanelLeftClose size={18} />
          </button>
        </div>
        <div className="sidebar-scroll">
          <button className="side-search" onClick={() => setPalette(true)}>
            <Search size={16} /><span className="grow">Search everything</span>
            <span className="kbd">⌘</span><span className="kbd">K</span>
          </button>
          <NavLink to="/" end className="nav-link"><Home size={17} />Home</NavLink>
          <NavLink to="/recent/" className="nav-link"><Clock size={17} />Recent</NavLink>
          <NavLink to="/favorites/" className="nav-link"><Star size={17} />Favorites</NavLink>
          <NavLink to="/guide/" className="nav-link"><BookOpen size={17} />How to use</NavLink>
          <div className="nav-section">Tools</div>
          {CATEGORIES.map((c) => {
            const on = activeCat === c.id;
            return (
              <Link key={c.id} to={`/${c.id}/`} data-cat={c.id} className={`nav-cat ${on ? 'active' : ''}`}>
                <CatChip cat={c.id} icon={c.icon} size={12} />
                {c.name}
                <span className="count">{c.tools.length}</span>
                {on ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </Link>
            );
          })}
        </div>
        <div className="sidebar-foot">
          <Link to="/support/" className="btn btn-yellow" style={{ width: '100%', justifyContent: 'flex-start' }}><Coffee size={16} />Support Dropkit by Krudex</Link>
          <div className="links"><Link to="/guide/">Guide</Link><Link to="/contact/">Contact</Link><Link to="/privacy/">Privacy</Link><Link to="/settings/">Settings</Link></div>
        </div>
      </aside>
      {side && <div className="backdrop" onClick={() => setSide(false)} />}
      <div className="main" id="main">
        <Outlet context={{ openPalette: () => setPalette(true), openSide: () => setSide(true), dark }} />
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
    </div>
  );
}

export function Topbar({ children }) {
  const { openPalette, openSide, dark } = useOutletContext();
  return (
    <header className="topbar">
      <button className="icon-btn menu-btn" aria-label="Open menu" onClick={openSide}><Menu size={17} /></button>
      {children ?? (
        <>
          <span className="crumb">Dashboard</span>
          <span className="sep" />
          <button className="crumb" onClick={openPalette} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span className="kbd">⌘</span><span className="kbd">K</span> search
          </button>
        </>
      )}
      <div className="right">
        <span className="pill-local" title="Everything runs on this device">Local</span>
        <button className="icon-btn" aria-label="Toggle theme" onClick={() => setThemePref(dark ? 'light' : 'dark')}>
          {dark ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <Link className="icon-btn" aria-label="Settings" to="/settings/"><Settings size={16} /></Link>
      </div>
    </header>
  );
}
