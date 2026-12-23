import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { ClipboardPaste, FolderOpen, Search, X } from 'lucide-react';
import { CATEGORIES, TOOL_BY_SLUG, TOTAL, POPULAR } from '../data/catalog.js';
import { CatChip, LogoMark, ToolGrid, fmtBytes, toast } from '../components/ui.jsx';
import { Topbar } from '../components/Layout.jsx';
import AdSlot, { ADS_ON } from '../components/AdSlot.jsx';
import { ANALYTICS_ON } from '../lib/analytics.js';
import { useFavorites, useRecent } from '../lib/store.js';
import { actionsForFiles, actionsForText, setPending } from '../lib/handoff.js';
import { CONTACT_EMAIL, MOD_KEY } from '../lib/site.js';
import { HOME_FAQ } from '../lib/seo.js';
import { Questions } from '../components/ToolGuide.jsx';

const toTools = (slugs) => slugs.map((s) => TOOL_BY_SLUG[s]).filter(Boolean);

/** Drop, choose or paste something, then pick what to do with it. The chosen tool opens with it already loaded. */
function DropPad() {
  const nav = useNavigate();
  const fileRef = useRef(null);
  const firstAction = useRef(null);
  const depth = useRef(0);
  const [drag, setDrag] = useState(false);
  const [item, setItem] = useState(null); // { kind: 'files', files } | { kind: 'text', text }

  const takeFiles = useCallback((files) => { if (files.length) setItem({ kind: 'files', files }); }, []);
  const takeText = useCallback((text) => { if (text.trim()) setItem({ kind: 'text', text }); }, []);

  // The whole page accepts a drop: a near miss would otherwise make the browser leave the site and open the file.
  useEffect(() => {
    const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
    const enter = (e) => { if (hasFiles(e)) { depth.current++; setDrag(true); } };
    const leave = (e) => { if (hasFiles(e) && --depth.current <= 0) { depth.current = 0; setDrag(false); } };
    const over = (e) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth.current = 0; setDrag(false); takeFiles([...e.dataTransfer.files]); };
    const paste = (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) takeFiles(files); else takeText(e.clipboardData?.getData('text/plain') ?? '');
    };
    const on = { dragenter: enter, dragleave: leave, dragover: over, drop, paste };
    for (const [k, f] of Object.entries(on)) window.addEventListener(k, f);
    return () => { for (const [k, f] of Object.entries(on)) window.removeEventListener(k, f); };
  }, [takeFiles, takeText]);

  useEffect(() => { if (item) firstAction.current?.focus({ preventScroll: true }); }, [item]);

  const pasteButton = async () => {
    try {
      for (const it of await navigator.clipboard.read()) {
        const type = it.types.find((t) => t.startsWith('image/'));
        if (type) { takeFiles([new File([await it.getType(type)], 'pasted.png', { type })]); return; }
      }
    } catch { /* no image access: try text */ }
    const text = await navigator.clipboard.readText().catch(() => null);
    if (text === null) toast(`Your browser blocked the clipboard. Press ${MOD_KEY} V instead.`);
    else if (!text.trim()) toast('The clipboard is empty. Copy an image or some text first.');
    else takeText(text);
  };

  const go = (slug) => { setPending(item, slug); nav(`/tools/${slug}/`); };

  if (item) {
    const files = item.files ?? [];
    const actions = files.length ? actionsForFiles(files) : actionsForText(item.text);
    const name = !files.length ? 'Pasted text' : files.length === 1 ? files[0].name : `${files.length} files`;
    const size = files.length ? fmtBytes(files.reduce((n, f) => n + f.size, 0)) : `${item.text.length.toLocaleString()} characters`;
    return (
      <section className={`pad chosen ${drag ? 'drag' : ''}`} aria-label="Choose what to do">
        <div className="pad-file">
          <div><b>{name}</b><span>{size}</span></div>
          <button className="btn pad-ghost" onClick={() => setItem(null)}><X size={16} />Start over</button>
        </div>
        <h2>What do you want to do?</h2>
        <ul className="pad-actions">
          {actions.filter(([s]) => TOOL_BY_SLUG[s]).map(([slug, label], i) => (
            <li key={slug}>
              <button ref={i ? undefined : firstAction} onClick={() => go(slug)}>
                <CatChip cat={TOOL_BY_SLUG[slug].cat} icon={TOOL_BY_SLUG[slug].icon} size={18} />
                <span><b>{label}</b><small>{TOOL_BY_SLUG[slug].name}</small></span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <section className={`pad ${drag ? 'drag' : ''}`} aria-label="Open a file">
      <div className="pad-body">
        <h2>{drag ? 'Let go to open it' : 'Drop a file here'}</h2>
        <p>Photos, PDFs, spreadsheets, audio, video, code or plain text.</p>
        <div className="row">
          <button className="btn btn-lg pad-main" onClick={() => fileRef.current.click()}><FolderOpen size={18} />Choose file</button>
          <button className="btn btn-lg pad-ghost" onClick={pasteButton}><ClipboardPaste size={18} />Paste</button>
        </div>
        <input ref={fileRef} type="file" hidden multiple onChange={(e) => { takeFiles([...e.target.files]); e.target.value = ''; }} />
      </div>
      <LogoMark className="pad-mark" />
    </section>
  );
}

export default function Home() {
  const favs = toTools(useFavorites());
  const recent = toTools(useRecent().map((r) => r.slug));
  const { openPalette } = useOutletContext();

  return (
    <>
      <Topbar />
      <div className="content home">
        <div className="intro">
          <h1><span>Drop a file in. </span><span>Pick what to do with it.</span></h1>
          <p>{TOTAL} free online tools for images, PDFs, data, media and more. They run inside your browser, so your files never leave your device.</p>
        </div>

        <DropPad />

        <button className="big-search" onClick={openPalette}>
          <Search size={20} /><span className="grow">Or search {TOTAL} tools, like “merge pdf”</span>
          <span className="keys"><span className="kbd">{MOD_KEY}</span><span className="kbd">K</span></span>
        </button>

        {favs.length > 0 && (
          <section className="section">
            <div className="section-title"><h2>Your favorites</h2>{favs.length > 4 && <Link to="/favorites/">See all {favs.length}</Link>}</div>
            <ToolGrid tools={favs.slice(0, 4)} />
          </section>
        )}
        {recent.length > 0 && (
          <section className="section">
            <div className="section-title"><h2>Recently used</h2>{recent.length > 4 && <Link to="/recent/">See all {recent.length}</Link>}</div>
            <ToolGrid tools={recent.slice(0, 4)} />
          </section>
        )}

        <section className="section">
          <div className="section-title"><h2>Popular tools</h2></div>
          <div className="popular"><ToolGrid tools={toTools(POPULAR)} /></div>
        </section>

        <AdSlot place="home" />

        <section className="section">
          <div className="section-title"><h2>Browse by category</h2><Link to="/tools/">All {TOTAL} tools</Link></div>
          <ul className="browse-grid">
            {CATEGORIES.map((c) => (
              <li key={c.id}>
                <Link to={`/${c.id}/`} data-cat={c.id} className="browse">
                  <CatChip cat={c.id} icon={c.icon} size={22} />
                  <b>{c.name}</b>
                  <span>{c.desc}</span>
                  <small>{c.tools.length} tools</small>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="section facts">
          <div><h3>Your files stay with you</h3><p>Tools open your files on your own device. Nothing is uploaded, so there is no queue either.</p></div>
          <div><h3>Free, without an account</h3><p>{ADS_ON ? 'No sign-up, no paywall and no watermarks. Ads pay for the site.' : ANALYTICS_ON ? 'No sign-up, no paywall and no watermarks.' : 'No sign-up, no paywall, no watermarks and no tracking cookies.'}</p></div>
          <div><h3>Works if you go offline</h3><p>A tool that is already open keeps working when your connection drops.</p></div>
          {CONTACT_EMAIL && <div><h3>Missing a tool?</h3><p><Link to="/contact/">Tell us what you need</Link> and we’ll look at building it.</p></div>}
        </section>

        <Questions list={HOME_FAQ} />
      </div>
    </>
  );
}
