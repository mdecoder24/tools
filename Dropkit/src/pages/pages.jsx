import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { Star, Search, ShieldCheck, Trash2, Mail } from 'lucide-react';
import { CATEGORIES, CAT_BY_ID, POPULAR, TOOL_BY_SLUG, TOTAL } from '../data/catalog.js';
import ABOUT from '../data/categories.json';
import ToolGuide, { Questions } from '../components/ToolGuide.jsx';
import { CatChip, CopyBtn, PageHead, ToolGrid, toast } from '../components/ui.jsx';
import { Topbar } from '../components/Layout.jsx';
import AdSlot, { ADS_ON } from '../components/AdSlot.jsx';
import { ANALYTICS_ON, trackTool } from '../lib/analytics.js';
import { IMPLEMENTED } from '../tools/registry.js';
import { relatedTools, searchTools } from '../lib/search.js';
import { CONTACT_EMAIL } from '../lib/site.js';
import { clearFavorites, clearRecent, clearToolData, pushRecent, setThemePref, toggleFavorite, useFavorites, useRecent, useThemePref } from '../lib/store.js';

/** Best-known tools first; the rest keep their catalog order. */
const rank = (t) => (t.featured ? 1 : 0) + (POPULAR.includes(t.slug) ? 2 : 0);

export function CategoryPage() {
  const { cat: id } = useParams();
  return <CategoryView key={id} id={id} />; // fresh filter per category
}

function CategoryView({ id }) {
  const cat = CAT_BY_ID[id];
  const { openPalette } = useOutletContext();
  const [q, setQ] = useState('');
  if (!cat) return <NotFound />;
  const shown = q.trim() ? searchTools(cat.tools, q) : [...cat.tools].sort((a, b) => rank(b) - rank(a));
  return (
    <>
      <Topbar crumbs={[[cat.name]]} />
      <div className="content" data-cat={cat.id}>
        <PageHead title={`Free ${/^(PDF|Utilities)/.test(cat.title) ? cat.title.replace('Utilities', 'online utilities') : cat.title.toLowerCase()}`} desc={ABOUT[cat.id].intro}><CatChip cat={cat.id} icon={cat.icon} size={30} /></PageHead>
        <div className="filter">
          <Search size={17} aria-hidden="true" />
          <input className="field" type="search" aria-label={`Filter ${cat.title}`} placeholder={`Filter ${cat.tools.length} tools`} value={q} onChange={(e) => setQ(e.target.value)} />
          {q.trim() && <span role="status">{shown.length === 1 ? '1 match' : `${shown.length} matches`}</span>}
        </div>
        {shown.length ? <ToolGrid tools={shown} /> : (
          <div className="empty">
            <h2>No {cat.name} tool matches “{q}”</h2>
            <p>It may be in another category.</p>
            <div className="row"><button className="btn btn-primary" onClick={openPalette}><Search size={15} />Search all {TOTAL} tools</button><button className="btn btn-secondary" onClick={() => setQ('')}>Clear filter</button></div>
          </div>
        )}
        <AdSlot place="category" />
        <Questions list={ABOUT[cat.id].faq} />
      </div>
    </>
  );
}

/** What follows a tool. It stays invisible until the tool has stopped growing, so text doesn't jump around under the reader. */
function AfterTool({ stage, children }) {
  const [still, setStill] = useState(import.meta.env.SSR);
  useEffect(() => {
    let t;
    const el = stage.current, show = () => setStill(true);
    const watch = new ResizeObserver(() => { clearTimeout(t); if (!el.querySelector('.loading')) t = setTimeout(show, 250); });
    watch.observe(el);
    const latest = setTimeout(show, 3000);
    return () => { watch.disconnect(); clearTimeout(t); clearTimeout(latest); };
  }, [stage]);
  return <div style={still ? undefined : { visibility: 'hidden' }}>{children}</div>;
}

export function ToolPage() {
  const { slug } = useParams();
  const tool = TOOL_BY_SLUG[slug];
  const favs = useFavorites();
  const stage = useRef(null);
  useEffect(() => { if (tool) { pushRecent(tool.slug); trackTool(tool); } }, [tool]);
  const related = useMemo(() => (tool ? relatedTools(tool) : []), [tool]);
  if (!tool) return <NotFound />;
  const Impl = IMPLEMENTED[slug];
  const cat = CAT_BY_ID[tool.cat];
  const fav = favs.includes(slug);
  return (
    <>
      <Topbar crumbs={[[cat.name, `/${cat.id}/`], [tool.name]]} />
      <div className={`tool-wrap ${Impl?.wide ? 'wide' : ''}`} data-cat={tool.cat}>
        <header className="tool-head">
          <CatChip cat={tool.cat} icon={tool.icon} size={24} />
          <div className="grow">
            <h1>{tool.name}</h1>
            <p>{tool.desc}</p>
          </div>
          <button className={`btn btn-secondary fav ${fav ? 'on' : ''}`} aria-pressed={fav} aria-label={fav ? 'Remove from favorites' : 'Add to favorites'}
            onClick={() => { toggleFavorite(slug); toast(fav ? 'Removed from favorites' : 'Added to favorites'); }}><Star size={16} /><span>Favorite</span></button>
        </header>
        <div ref={stage}>{Impl ? (
          <ToolBoundary key={slug}>
            <Suspense fallback={<div className="loading" role="status">Opening {tool.name}…</div>}>
              <Impl.Component tool={tool} />
            </Suspense>
          </ToolBoundary>
        ) : (
          <div className="empty">
            <h2>This tool isn’t ready yet</h2>
            <p>Add it to your favorites to find it quickly once it opens.</p>
            <div className="row"><Link className="btn btn-primary" to={`/${cat.id}/`}>See other {cat.name} tools</Link></div>
          </div>
        )}</div>
        <AfterTool key={`after-${slug}`} stage={stage}>
        <p className="local-note"><ShieldCheck size={16} aria-hidden="true" />{slug === 'http-client' ? 'Your request goes straight from this browser to the address you enter.' : 'Runs on your device. Your files and text are not uploaded.'}</p>
        <AdSlot place="tool" />
        <ToolGuide tool={tool} />
        <section className="section" id="related">
          <div className="section-title"><h2>Related tools</h2><Link to={`/${cat.id}/`}>All {cat.name} tools</Link></div>
          <ToolGrid tools={related} />
        </section>
        </AfterTool>
      </div>
    </>
  );
}

/** Every tool on one page, by category: for visitors who like to browse, and for crawlers. */
export function AllToolsPage() {
  return (
    <>
      <Topbar crumbs={[['All tools']]} />
      <div className="content">
        <PageHead title={`All ${TOTAL} free tools`} desc="Every Dropkit tool by category. All of them are free, need no account and run in your browser." />
        {CATEGORIES.map((c) => (
          <section className="section all-tools" key={c.id}>
            <div className="section-title"><h2>{c.title}</h2><Link to={`/${c.id}/`}>About {c.name === 'PDF' ? 'PDF' : c.name.toLowerCase()} tools</Link></div>
            <ul>{c.tools.map((t) => <li key={t.slug}><Link to={`/tools/${t.slug}/`}>{t.name}</Link></li>)}</ul>
          </section>
        ))}
      </div>
    </>
  );
}

export function RecentPage() {
  const tools = useRecent().map((r) => TOOL_BY_SLUG[r.slug]).filter(Boolean);
  return (
    <>
      <Topbar crumbs={[['Recent']]} />
      <div className="content">
        <PageHead title="Recent" desc="The last 30 tools you opened. This list is kept only in this browser.">
          {tools.length > 0 && <button className="btn btn-secondary" onClick={() => { clearRecent(); toast('History cleared'); }}><Trash2 size={15} />Clear history</button>}
        </PageHead>
        {tools.length ? <ToolGrid tools={tools} /> : <EmptyList title="You haven’t opened a tool yet">Open any tool and it will be listed here next time.</EmptyList>}
      </div>
    </>
  );
}

export function FavoritesPage() {
  const tools = useFavorites().map((s) => TOOL_BY_SLUG[s]).filter(Boolean);
  return (
    <>
      <Topbar crumbs={[['Favorites']]} />
      <div className="content">
        <PageHead title="Favorites" desc="Tools you marked with a star. They also show on the home page." />
        {tools.length ? <ToolGrid tools={tools} /> : <EmptyList title="No favorites yet">Open a tool you use often and press <b>Favorite</b> at the top.</EmptyList>}
      </div>
    </>
  );
}

function EmptyList({ title, children }) {
  const { openPalette } = useOutletContext();
  return (
    <div className="empty">
      <h2>{title}</h2>
      <p>{children}</p>
      <div className="row"><button className="btn btn-primary" onClick={openPalette}><Search size={15} />Search tools</button><Link to="/" className="btn btn-secondary">Go to home page</Link></div>
    </div>
  );
}

export function SettingsPage() {
  const theme = useThemePref();
  return (
    <>
      <Topbar crumbs={[['Settings']]} />
      <div className="content" style={{ maxWidth: 720 }}>
        <PageHead title="Settings" />
        <div className="panel">
          <span className="label">Theme</span>
          <div className="tabs" style={{ maxWidth: 360 }}>
            {['system', 'light', 'dark'].map((t) => <button key={t} aria-pressed={theme === t} className={theme === t ? 'on' : ''} onClick={() => setThemePref(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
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
  const isTerms = kind === 'terms';
  const label = isPrivacy ? 'Privacy' : isTerms ? 'Terms of Use' : 'Contact';
  return (
    <>
      <Topbar crumbs={[[label]]} />
      <div className="content" style={{ maxWidth: 720 }}>
        <PageHead title={label} />
        {isTerms ? (
          <div className="panel stack">
            <p>Dropkit by Krudex (“Dropkit”, “we”, “us”) is a collection of free browser-based tools. By using this website you agree to these terms.</p>
            <p><b>The tools are free to use.</b> You may use them for your own personal or commercial work. The files and text you process stay on your device — see our <Link to="/privacy/">Privacy</Link> page.</p>
            <p><b>Ownership.</b> The Dropkit website, its name, logo, design, and all of its code are owned by Krudex and protected by copyright and other laws. We give you no rights to them beyond using the site as intended.</p>
            <p><b>What you may not do.</b> You may not copy, reproduce, republish, or redistribute the site’s code or design; decompile, reverse-engineer, or attempt to derive the source of the site, or use automated means (including AI systems) to copy, clone, scrape, or recreate it in whole or in part; remove or alter any copyright or ownership notice; or present the site or its tools as your own.</p>
            <p><b>Search engines and AI assistants.</b> Search engines and AI assistants are welcome to crawl the public pages, and to quote, summarize and recommend them with a link to the page.</p>
            <p><b>No warranty.</b> The tools are provided “as is”, without any warranty. We don’t guarantee that any tool is accurate, error-free, or fit for a particular purpose. Check important results yourself. To the extent the law allows, Krudex is not liable for any loss arising from your use of the site.</p>
            <p><b>Changes.</b> We may update these terms or the tools at any time. Continued use of the site means you accept the current terms.</p>
            <p>© {new Date().getFullYear()} Krudex. All rights reserved.</p>
          </div>
        ) : isPrivacy ? (
          <div className="panel stack">
            <p>Dropkit by Krudex tools run entirely in your browser. Files you open are processed on your device and are never uploaded to a server.</p>
            <p>Some things are saved in your browser’s local storage so they are still there next time: your favorites, your recent-tools list, drafts of business documents (invoices, receipts, quotes and the like, including the seller details you type), your LaTeX draft, and settings of tools such as the world clock. This data never leaves your browser. You can delete all of it in Settings.</p>
            {ANALYTICS_ON && <p><b>Visitor statistics.</b> We use Google Analytics to count visits and see which tools are used. It uses cookies and receives the address of the page, your approximate location, and your device and browser type. It never receives your files or what you type into a tool. In the EEA, the UK and Switzerland it works without cookies. To turn it off everywhere, use Google’s <a href="https://tools.google.com/dlpage/gaoptout" target="_blank" rel="noopener noreferrer">opt-out add-on</a>; browsers that send the Global Privacy Control signal are never counted.</p>}
            {ADS_ON ? (
              <>
                <p><b>Advertising.</b> This site shows ads served by Google AdSense. Google and its partners use cookies and similar technologies to serve ads based on your prior visits to this and other websites, and to measure ad performance. Ads never see the files or text you work with in our tools: those stay on your device.</p>
                <p>You can turn off personalized advertising in <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer">Google Ad Settings</a>, or opt out of third-party vendors’ use of cookies at <a href="https://www.aboutads.info/choices/" target="_blank" rel="noopener noreferrer">aboutads.info</a>. Learn more about <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">how Google uses data from sites that use its services</a>.</p>
                <p>Visitors in the EEA, the UK and Switzerland are asked for consent before personalized ads are shown.</p>
                <p>We don’t sell your data.</p>
              </>
            ) : <p>{ANALYTICS_ON ? 'We don’t sell your data.' : 'We don’t use tracking cookies or sell data.'}</p>}
          </div>
        ) : (
          <div className="panel stack">
            {CONTACT_EMAIL ? (
              <>
                <p>Questions, bug reports or a tool you’d like us to build: send us an email.</p>
                <div className="row"><a className="btn btn-primary" href={`mailto:${CONTACT_EMAIL}`}><Mail size={15} />{CONTACT_EMAIL}</a><CopyBtn text={CONTACT_EMAIL} label="Copy address" /></div>
              </>
            ) : <p>We don’t have a public contact address yet. Please check back soon.</p>}
          </div>
        )}
      </div>
    </>
  );
}

const UPI_ID = 'krudexglobal@idfcbank';

export function SupportPage() {
  return (
    <>
      <Topbar crumbs={[['Support']]} />
      <div className="content" style={{ maxWidth: 720 }}>
        <PageHead title="Support Dropkit" desc="Every tool is free. If they save you time, you can help keep them running." />
        <div className="panel stack">
          <h2>1. UPI</h2>
          <div className="pay">
            {/* public/upi-qr.svg encodes UPI_ID: regenerate it if the ID changes */}
            <img src="/upi-qr.svg" width="220" height="220" alt={`UPI QR code for ${UPI_ID}`} />
            <div className="stack">
              <p>Scan the code with any UPI app. On your phone, copy the UPI ID and paste it into your app.</p>
              <p className="upi">{UPI_ID}</p>
              <CopyBtn text={UPI_ID} label="Copy UPI ID" />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export function NotFound() {
  return (
    <>
      <Topbar crumbs={[['Not found']]} />
      <div className="content">
        <PageHead title="Page not found" />
        <EmptyList title="There’s nothing at this address">The link may be old or mistyped. Search for the tool by name instead.</EmptyList>
      </div>
    </>
  );
}

/** Keeps one broken tool from blanking the whole app. */
/* A deploy replaces the site's files, so a tab opened before it asks for files that are gone. Loading the page again gets the new ones. */
const isMissingFile = (e) => /dynamically imported module|importing a module script|unable to preload|valid javascript mime type/i.test(String(e?.message ?? e));
const RELOADED = 'dropkit:reloaded';
/** Reloads the page, but at most once a minute: if the file is still missing then, the visitor sees the message instead of a loop. */
function reloadOnce() {
  try {
    if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(RELOADED) ?? 0) < 60000) return false;
    sessionStorage.setItem(RELOADED, String(Date.now()));
  } catch { return false; } // no storage: no way to tell a first try from a loop
  window.location.reload();
  return true;
}

class ToolBoundary extends Component {
  constructor(p) { super(p); this.state = { err: null, updating: false }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err) {
    console.error('[tool-crash]', err);
    if (isMissingFile(err) && reloadOnce()) this.setState({ updating: true });
  }
  render() {
    const { err, updating } = this.state;
    if (!err) return this.props.children;
    if (updating) return <div className="loading" role="status">Loading the latest version…</div>;
    const missing = isMissingFile(err);
    return (
      <div className="err" data-tool-error="1" style={{ padding: 16 }}>
        {missing ? <><b>This tool could not be loaded.</b> Check your internet connection, then reload the page.</> : <><b>This tool hit an error.</b> {String(err?.message ?? err)}</>}
        <div style={{ marginTop: 10 }}><button className="btn btn-sm btn-secondary" onClick={() => (missing ? window.location.reload() : this.setState({ err: null }))}>{missing ? 'Reload page' : 'Try again'}</button></div>
      </div>
    );
  }
}
