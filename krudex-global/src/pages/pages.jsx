import { Component, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Star, Shuffle, Hammer, ArrowLeft, Trash2 } from 'lucide-react';
import { CAT_BY_ID, CATEGORIES, TOOL_BY_SLUG, TOOLS_LIST } from '../data/catalog.js';
import { CatChip, CopyBtn, ToolCard, toast } from '../components/ui.jsx';
import { Topbar } from '../components/Layout.jsx';
import { CategoryBlock } from './Home.jsx';
import AdSlot, { ADS_ON } from '../components/AdSlot.jsx';
import { IMPLEMENTED } from '../tools/registry.js';
import { clearFavorites, clearRecent, clearToolData, pushRecent, setThemePref, toggleFavorite, useFavorites, useRecent, useThemePref, timeAgo } from '../lib/store.js';

function useTitle(t) {
  useEffect(() => { document.title = t; }, [t]);
}

export function CategoryPage() {
  const { cat: id } = useParams();
  return <CategoryView key={id} id={id} />; // fresh filter per category
}

function CategoryView({ id }) {
  const cat = CAT_BY_ID[id];
  const [q, setQ] = useState('');
  useTitle(cat ? `${cat.title} | Dropkit by Krudex` : 'Not found | Dropkit by Krudex');
  if (!cat) return <NotFound />;
  const s = q.toLowerCase();
  const filtered = s ? cat.tools.filter((t) => (t.name + t.desc).toLowerCase().includes(s)) : null;
  return (
    <>
      <Topbar />
      <div className="content">
        <input className="field filter" placeholder={`Filter ${cat.tools.length} ${cat.name} tools…`} value={q} onChange={(e) => setQ(e.target.value)} />
        {filtered ? (
          <ul className="tool-grid" data-cat={cat.id}>{filtered.map((t) => <ToolCard key={t.slug} tool={t} />)}</ul>
        ) : (
          <CategoryBlock cat={cat} index={CATEGORIES.indexOf(cat)} full />
        )}
        <AdSlot place="category" />
      </div>
    </>
  );
}

export function ToolPage() {
  const { slug } = useParams();
  const tool = TOOL_BY_SLUG[slug];
  const favs = useFavorites();
  useTitle(tool ? `${tool.name} | Free, No Sign-up | Dropkit by Krudex` : 'Not found | Dropkit by Krudex');
  useEffect(() => { if (tool) pushRecent(tool.slug); }, [tool]);
  const related = useMemo(() => (tool ? CAT_BY_ID[tool.cat].tools.filter((t) => t.slug !== tool.slug).slice(0, 8) : []), [tool]);
  if (!tool) return <NotFound />;
  const Impl = IMPLEMENTED[slug];
  const fav = favs.includes(slug);
  return (
    <div data-cat={tool.cat} style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <Topbar>
        <div className="tool-top">
          <CatChip cat={tool.cat} icon={tool.icon} size={18} />
          <div className="t"><small>{CAT_BY_ID[tool.cat].name}</small><b>{tool.name}</b></div>
          <button className={`icon-btn star ${fav ? 'on' : ''}`} style={{ border: 0, background: 'none' }} aria-pressed={fav}
            aria-label={fav ? 'Remove from favorites' : 'Add to favorites'} onClick={() => toggleFavorite(slug)}><Star size={17} /></button>
          <a href="#related" className="crumb" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Shuffle size={14} />Related</a>
        </div>
      </Topbar>
      <div className={`tool-wrap ${Impl?.wide ? 'wide' : ''}`}>
        {Impl ? (
          <ToolBoundary key={slug}>
            <Suspense fallback={<div className="muted">Loading…</div>}>
              <Impl.Component tool={tool} />
            </Suspense>
          </ToolBoundary>
        ) : (
          <div className="coming">
            <CatChip cat={tool.cat} icon={tool.icon} size={32} />
            <h1>{tool.name}</h1>
            <p>{tool.desc}.</p>
            <p style={{ marginTop: 18, display: 'inline-flex', gap: 8, alignItems: 'center' }}><Hammer size={15} />This tool is being built. Star it to find it fast when it ships.</p>
            <div className="row" style={{ justifyContent: 'center', marginTop: 20 }}>
              <button className="btn btn-primary" onClick={() => toggleFavorite(slug)}><Star size={15} />{fav ? 'Starred' : 'Star this tool'}</button>
              <Link className="btn btn-secondary" to={`/${tool.cat}/`}><ArrowLeft size={15} />All {CAT_BY_ID[tool.cat].name} tools</Link>
            </div>
          </div>
        )}
        <AdSlot place="tool" />
        <section id="related" style={{ marginTop: 56 }}>
          <div className="section-title"><h2 style={{ fontSize: 18 }}>Related tools</h2><span className="rule" /></div>
          <ul className="tool-grid">{related.map((t) => <ToolCard key={t.slug} tool={t} />)}</ul>
        </section>
      </div>
      <footer className="statusbar"><span className="dot">Processed on this device</span><span>Runs in this browser · nothing uploaded</span></footer>
    </div>
  );
}

export function RecentPage() {
  const recent = useRecent();
  useTitle('Recent | Dropkit by Krudex');
  return (
    <>
      <Topbar />
      <div className="content">
        <div className="cat-head"><h2>Recent</h2>{recent.length > 0 && <button className="btn btn-secondary" style={{ marginLeft: 'auto' }} onClick={clearRecent}><Trash2 size={14} />Clear</button>}</div>
        {recent.length === 0 ? <div className="empty"><h4>Nothing here yet</h4>Tools you open will show up here.</div> : (
          <>
            <p className="muted" style={{ marginBottom: 12 }}>Last opened {timeAgo(recent[0].at)}</p>
            <ul className="tool-grid">{recent.map((r) => TOOL_BY_SLUG[r.slug] && <ToolCard key={r.slug} tool={TOOL_BY_SLUG[r.slug]} />)}</ul>
          </>
        )}
      </div>
    </>
  );
}

export function FavoritesPage() {
  const favs = useFavorites();
  useTitle('Favorites | Dropkit by Krudex');
  return (
    <>
      <Topbar />
      <div className="content">
        <div className="cat-head"><h2>Favorites</h2></div>
        {favs.length === 0 ? <div className="empty"><h4>No favorites yet</h4>Tap the star on any tool to pin it here.</div> : (
          <ul className="tool-grid">{favs.map((s) => TOOL_BY_SLUG[s] && <ToolCard key={s} tool={TOOL_BY_SLUG[s]} />)}</ul>
        )}
      </div>
    </>
  );
}

export function SettingsPage() {
  const theme = useThemePref();
  useTitle('Settings | Dropkit by Krudex');
  return (
    <>
      <Topbar />
      <div className="content" style={{ maxWidth: 720 }}>
        <div className="cat-head"><h2>Settings</h2></div>
        <div className="panel">
          <span className="label">Theme</span>
          <div className="tabs" style={{ maxWidth: 360 }}>
            {['system', 'light', 'dark'].map((t) => <button key={t} className={theme === t ? 'on' : ''} onClick={() => setThemePref(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
          </div>
        </div>
        <div className="panel">
          <span className="label">Local data</span>
          <p className="muted" style={{ marginBottom: 10 }}>Favorites, recent tools, document drafts and tool settings are kept in this browser’s storage only.</p>
          <div className="row">
            <button className="btn btn-secondary" onClick={() => { clearFavorites(); clearRecent(); toast('Favorites and history cleared'); }}><Trash2 size={14} />Clear favorites and history</button>
            <button className="btn btn-secondary" onClick={() => { clearToolData(); toast('Drafts and tool settings cleared'); }}><Trash2 size={14} />Clear drafts and tool settings</button>
          </div>
        </div>
      </div>
    </>
  );
}

export function TextPage({ kind }) {
  const isPrivacy = kind === 'privacy';
  useTitle(`${isPrivacy ? 'Privacy' : 'Contact'} | Dropkit by Krudex`);
  return (
    <>
      <Topbar />
      <div className="content" style={{ maxWidth: 720 }}>
        <div className="cat-head"><h2>{isPrivacy ? 'Privacy' : 'Contact'}</h2></div>
        {isPrivacy ? (
          <div className="panel stack">
            <p>Dropkit by Krudex tools run entirely in your browser. Files you open are processed on your device and are never uploaded to a server.</p>
            <p>Some things are saved in your browser’s local storage so they are still there next time: your favorites, your recent-tools list, drafts of business documents (invoices, receipts, quotes and the like, including the seller details you type), your LaTeX draft, and settings of tools such as the world clock. This data never leaves your browser. You can delete all of it in Settings.</p>
            {ADS_ON ? (
              <>
                <p><b>Advertising.</b> This site shows ads served by Google AdSense. Google and its partners use cookies and similar technologies to serve ads based on your prior visits to this and other websites, and to measure ad performance. Ads never see the files or text you work with in our tools: those stay on your device.</p>
                <p>You can turn off personalized advertising in <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer">Google Ad Settings</a>, or opt out of third-party vendors’ use of cookies at <a href="https://www.aboutads.info/choices/" target="_blank" rel="noopener noreferrer">aboutads.info</a>. Learn more about <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">how Google uses data from sites that use its services</a>.</p>
                <p>Visitors in the EEA, the UK and Switzerland are asked for consent before personalized ads are shown.</p>
                <p>We don’t sell your data.</p>
              </>
            ) : <p>We don’t use tracking cookies or sell data.</p>}
          </div>
        ) : (
          <div className="panel stack">
            <p>Questions, bug reports, or a tool you’d like us to build? We’d love to hear from you.</p>
            <p className="muted">Add your contact address or form here.</p>
          </div>
        )}
      </div>
    </>
  );
}

const UPI_ID = 'krudexglobal@idfcbank';

export function SupportPage() {
  useTitle('Support | Dropkit by Krudex');
  return (
    <>
      <Topbar />
      <div className="content" style={{ maxWidth: 720 }}>
        <div className="cat-head"><h2>Support Dropkit by Krudex</h2></div>
        <p className="muted" style={{ marginBottom: 14 }}>If these tools save you time, you can help keep them running.</p>
        <div className="panel stack">
          <span className="label">Payment options</span>
          <h3>1. UPI</h3>
          {/* public/upi-qr.svg encodes UPI_ID: regenerate it if the ID changes */}
          <img src="/upi-qr.svg" width="240" height="240" alt={`UPI QR code for ${UPI_ID}`} style={{ maxWidth: '100%', background: '#fff', borderRadius: 8 }} />
          <p>Scan with any UPI app, or pay to this UPI ID:</p>
          <div className="row"><b style={{ overflowWrap: 'anywhere' }}>{UPI_ID}</b><CopyBtn text={UPI_ID} label="Copy UPI ID" small /></div>
        </div>
      </div>
    </>
  );
}

export function NotFound() {
  return (
    <>
      <Topbar />
      <div className="content coming">
        <h1>Page not found</h1>
        <p>Try searching: there are {TOOLS_LIST.length} tools.</p>
        <Link to="/" className="btn btn-primary" style={{ marginTop: 18 }}>Go home</Link>
      </div>
    </>
  );
}

/** Keeps one broken tool from blanking the whole app. */
class ToolBoundary extends Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err) { console.error('[tool-crash]', err); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="err" data-tool-error="1" style={{ padding: 16 }}>
        <b>This tool hit an error.</b> {String(this.state.err?.message ?? this.state.err)}
        <div style={{ marginTop: 10 }}><button className="btn btn-sm btn-secondary" onClick={() => this.setState({ err: null })}>Try again</button></div>
      </div>
    );
  }
}
