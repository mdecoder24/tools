import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Coffee, Mail, Plus, ClipboardPaste, Users, ArrowRight, Star, ShieldCheck, Zap, WifiOff, Lock, Gift, Sparkles, BookOpen } from 'lucide-react';
import { CATEGORIES, TOOL_BY_SLUG, TOTAL, QUICK, MOST_USED } from '../data/catalog.js';
import { CatChip, ToolCard, SectionTitle, catName } from '../components/ui.jsx';
import { Topbar } from '../components/Layout.jsx';
import AdSlot, { ADS_ON } from '../components/AdSlot.jsx';
import { useFavorites, useRecent, timeAgo } from '../lib/store.js';
import { setPending, routeForFile } from '../lib/handoff.js';

const WHY = [
  { icon: 'ShieldCheck', cat: 'security', t: 'Private by design', d: 'Files are processed on your device and never uploaded.' },
  { icon: 'Zap', cat: 'utilities', t: 'Instant', d: 'No queues, no servers, no waiting for uploads.' },
  { icon: 'WifiOff', cat: 'files', t: 'Keeps working offline', d: 'A tool that is already open keeps working if your connection drops.' },
  { icon: 'Lock', cat: 'developer', t: 'No sign-up', d: ADS_ON ? 'No account, no email, nothing to install.' : 'No account, no email, no tracking cookies.' },
  { icon: 'Gift', cat: 'text', t: 'Free forever', d: `${TOTAL} tools, no paywalls or watermarks.` },
  { icon: 'Sparkles', cat: 'design', t: 'Crafted UI', d: 'Fast, keyboard-friendly tools with light and dark themes.' },
];
const WHY_ICONS = { ShieldCheck, Zap, WifiOff, Lock, Gift, Sparkles };

export default function Home() {
  const favs = useFavorites();
  const recent = useRecent();
  const nav = useNavigate();
  const fileRef = useRef(null);
  const [drag, setDrag] = useState(false);

  const openFiles = (files) => {
    if (!files.length) return;
    const slug = routeForFile(files[0]);
    setPending({ kind: 'files', files }, slug);
    nav(`/tools/${slug}/`);
  };
  const paste = async () => {
    try {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const img = it.types.find((t) => t.startsWith('image/'));
        if (img) {
          const b = await it.getType(img);
          return openFiles([new File([b], 'pasted.png', { type: img })]);
        }
      }
    } catch { /* fall through to text */ }
    const text = await navigator.clipboard.readText().catch(() => '');
    if (!text) return;
    let slug = 'word-counter';
    try { JSON.parse(text); slug = 'json-formatter'; } catch { /* not JSON */ }
    setPending({ kind: 'text', text }, slug);
    nav(`/tools/${slug}/`);
  };

  return (
    <>
      <Topbar />
      <div className="content">
        <section className="hero">
          <div>
            <div className="hero-meta">
              <span className="live">Dropkit by Krudex · runs in your browser</span>
              <span className="badge"><Users size={13} />{TOTAL} tools</span>
              <Link to="/guide/" className="badge"><BookOpen size={13} />New here? Read the 5-minute guide</Link>
            </div>
            <h1>Everything<br />you need.</h1>
            <h2>Right in your <mark>browser.</mark></h2>
            <p className="lead">Images. PDFs. Data. Code. Files. <b>All processed directly inside your browser</b>, your files never leave this device.</p>
            <p className="sub">{TOTAL} free tools to edit photos, compress images, merge and sign PDFs, clean up data, format code and convert files. No sign-up, no install.</p>
            <div className="cta">
              <Link to="/support/" className="btn btn-lg btn-yellow"><Coffee size={18} />Support us</Link>
              <Link to="/contact/" className="btn btn-lg btn-secondary"><Mail size={17} />Contact</Link>
            </div>
            <div
              className={`drop ${drag ? 'drag' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); openFiles([...e.dataTransfer.files]); }}
            >
              <span className="tag">Universal drop</span>
              <div className="plus"><Plus size={34} /></div>
              <h3>Drop anything</h3>
              <div style={{ fontWeight: 650, marginTop: 6, color: 'var(--ink-2)' }}>We’ll figure out what it is.</div>
              <div className="row">
                <button className="btn btn-lg btn-primary" onClick={() => fileRef.current.click()}>Choose file</button>
                <button className="btn btn-lg btn-secondary" onClick={paste}><ClipboardPaste size={17} />Paste <span className="kbd" style={{ color: 'inherit' }}>⌘</span><span className="kbd" style={{ color: 'inherit' }}>V</span></button>
                <span className="safe">Nothing leaves this device</span>
              </div>
              <input ref={fileRef} type="file" hidden multiple onChange={(e) => openFiles([...e.target.files])} />
            </div>
          </div>
          <div className="card why">
            <div className="why-head"><ShieldCheck size={18} />Why Dropkit by Krudex <span className="muted" style={{ fontWeight: 500 }}>· private tools for everyone</span></div>
            <div className="why-grid">
              {WHY.map((w) => {
                const I = WHY_ICONS[w.icon];
                return (
                  <div className="why-item" key={w.t}>
                    <span className="cat-chip" data-cat={w.cat}><I size={18} /></span>
                    <div><b>{w.t}</b><span>{w.d}</span></div>
                  </div>
                );
              })}
            </div>
            <div style={{ padding: 16, display: 'flex', gap: 10, alignItems: 'center', background: 'var(--cat-tint)' }} data-cat="text">
              <div style={{ flex: 1 }}><b>Want a tool we don’t have?</b><div className="muted" style={{ fontSize: 12.5 }}>Tell us and we’ll build it.</div></div>
              <Link to="/contact/" className="btn btn-primary">Request a tool <ArrowRight size={14} /></Link>
            </div>
          </div>
        </section>

        <section className="section">
          <SectionTitle>Quick actions</SectionTitle>
          <div className="qa-grid">
            {QUICK.map((s) => TOOL_BY_SLUG[s]).filter(Boolean).map((t) => (
              <Link key={t.slug} to={`/tools/${t.slug}/`} data-cat={t.cat} className="card press qa">
                <CatChip cat={t.cat} icon={t.icon} size={18} />{t.name}
              </Link>
            ))}
          </div>
        </section>

        <section className="section two-col">
          <div>
            <SectionTitle right={<Link to="/recent/">All →</Link>}>Recent tools</SectionTitle>
            {recent.length === 0 ? (
              <div className="empty"><h4>Nothing here yet</h4>Tools you open show up here so you can pick up where you left off. History is kept only in this browser.</div>
            ) : (
              <ul className="tool-grid">{recent.slice(0, 6).map((r) => TOOL_BY_SLUG[r.slug] && <ToolCard key={r.slug} tool={TOOL_BY_SLUG[r.slug]} />)}</ul>
            )}
            {recent.length > 0 && <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>Last used {timeAgo(recent[0].at)}</div>}
          </div>
          <div>
            <SectionTitle>Your tools</SectionTitle>
            {favs.length === 0 ? (
              <div className="card" style={{ padding: 22 }}>
                <Star size={22} />
                <h4 style={{ fontSize: 16, margin: '12px 0 6px' }}>Pin your favorites</h4>
                <span className="muted">Tap the star on any tool to keep it here. Favorites are stored in this browser.</span>
              </div>
            ) : (
              <ul className="tool-grid">{favs.slice(0, 6).map((s) => TOOL_BY_SLUG[s] && <ToolCard key={s} tool={TOOL_BY_SLUG[s]} />)}</ul>
            )}
          </div>
        </section>

        <section className="section most">
          <div>
            <span className="eyebrow">Curated</span>
            <h2>Most used</h2>
            <p className="muted">The tools people reach for every day. Hand-picked, we don’t track usage.</p>
          </div>
          <div className="card rank">
            {MOST_USED.map((s) => TOOL_BY_SLUG[s]).filter(Boolean).map((t, i) => (
              <Link key={t.slug} to={`/tools/${t.slug}/`}>
                <span className="n">{String(i + 1).padStart(2, '0')}</span>
                <CatChip cat={t.cat} icon={t.icon} size={15} />
                <span><b>{t.name}</b><small>{catName(t.cat)}</small></span>
              </Link>
            ))}
          </div>
        </section>

        <section className="section">
          <SectionTitle>Browse {TOTAL} tools</SectionTitle>
          <div className="browse-grid">
            {CATEGORIES.map((c) => (
              <Link key={c.id} to={`/${c.id}/`} data-cat={c.id} className="card press browse">
                <div className="top"><CatChip cat={c.id} icon={c.icon} size={18} /><span className="num">{c.tools.length}</span></div>
                <b>{c.name}</b>
              </Link>
            ))}
          </div>
        </section>

        {CATEGORIES.map((c, i) => <CategoryBlock key={c.id} cat={c} index={i} />).flatMap((el, i) => (i === 2 ? [el, <AdSlot key="ad" place="home" />] : [el]))}
      </div>
    </>
  );
}

export function CategoryBlock({ cat, index, full }) {
  const featured = cat.tools.filter((t) => t.featured).slice(0, 3);
  const rest = cat.tools.filter((t) => !featured.includes(t));
  const shown = full ? rest : rest.slice(0, 9);
  return (
    <section className={full ? '' : 'section'} data-cat={cat.id}>
      <div className="cat-head">
        <div>
          <div className="eyebrow" style={{ marginBottom: 8 }}><span className="idx">{String(index + 1).padStart(2, '0')}</span>{cat.name}</div>
          <h2>{cat.title}</h2>
          <p style={{ fontSize: 15, marginTop: 8, color: 'var(--ink-2)' }}>{cat.desc}</p>
        </div>
        <div className="big">{cat.tools.length}<small>tools</small></div>
        {!full && <Link to={`/${cat.id}/`} className="icon-btn" style={{ width: 42, height: 42 }} aria-label={`All ${cat.name} tools`}><ArrowRight size={18} /></Link>}
      </div>
      {featured.length > 0 && (
        <div className="featured-row" style={featured.length < 3 ? { gridTemplateColumns: `repeat(${featured.length}, 1fr)` } : undefined}>
          {featured.map((t) => (
            <Link key={t.slug} to={`/tools/${t.slug}/`} className="card press feat" data-cat={t.cat}>
              <div className="bar"><span>{cat.name}</span><span>Featured</span></div>
              <div className="art"><CatChip cat={t.cat} icon={t.icon} size={30} /></div>
              <div className="body">
                <div><b>{t.name}</b><span>{t.desc}</span></div>
                <span className="btn btn-sm btn-primary">Open</span>
              </div>
            </Link>
          ))}
        </div>
      )}
      <ul className="tool-grid">{shown.map((t) => <ToolCard key={t.slug} tool={t} />)}</ul>
      {!full && <Link className="all-link" to={`/${cat.id}/`}>All {cat.tools.length} {cat.name} tools <ArrowRight size={14} /></Link>}
    </section>
  );
}
