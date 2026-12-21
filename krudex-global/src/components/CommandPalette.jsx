import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { TOOLS_LIST, CATEGORIES, POPULAR, TOOL_BY_SLUG } from '../data/catalog.js';
import { CatChip, catName } from './ui.jsx';
import { searchTools } from '../lib/search.js';
import { useRecent } from '../lib/store.js';

export default function CommandPalette({ open, onClose }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const recent = useRecent();
  const nav = useNavigate();
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const before = document.activeElement;
    setQ(''); setSel(0); inputRef.current?.focus();
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; before?.focus?.({ preventScroll: true }); };
  }, [open]);

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    const cats = CATEGORIES.filter((c) => !s || c.name.toLowerCase().includes(s))
      .map((c) => ({ kind: 'cat', key: c.id, to: `/${c.id}/`, name: c.name, sub: `${c.tools.length} tools`, cat: c.id, icon: c.icon }));
    const start = [...new Set([...recent.map((r) => r.slug).slice(0, 4), ...POPULAR])].map((x) => TOOL_BY_SLUG[x]).filter(Boolean);
    const tools = (s ? searchTools(TOOLS_LIST, s).slice(0, 60) : start)
      .map((t) => ({ kind: 'tool', key: t.slug, to: `/tools/${t.slug}/`, name: t.name, sub: `${catName(t.cat)}: ${t.desc}`, cat: t.cat, icon: t.icon }));
    const help = s && /^(g|gu|gui|guid|guide|help|how|manual|faq|start)/.test(s) ? [{ kind: 'page', key: 'guide', to: '/guide/', name: 'How to use Dropkit by Krudex', sub: 'Finding, opening and using tools', cat: 'text', icon: 'BookOpen' }] : [];
    return [...help, ...tools, ...cats.slice(0, s ? 4 : 12)];
  }, [q, recent]);

  useEffect(() => {
    listRef.current?.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  if (!open) return null;

  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
    else if (e.key === 'Enter' && results[sel]) { nav(results[sel].to); onClose(); }
    else if (e.key === 'Escape') onClose();
  };

  return (
    <div className="cmdk-back" onMouseDown={onClose}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Search tools" onMouseDown={(e) => e.stopPropagation()}>
        <Search className="search-ic" size={18} />
        <input ref={inputRef} value={q} role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-label="Search tools" aria-activedescendant={results[sel] ? `cmdk-${sel}` : undefined} autoComplete="off" spellCheck={false} placeholder={`Search ${TOOLS_LIST.length} tools…`}
          onChange={(e) => { setQ(e.target.value); setSel(0); }} onKeyDown={onKey} />
        <button className="cmdk-close" onClick={onClose}>Close</button>
        <ul ref={listRef} id="cmdk-list" role="listbox" aria-label="Results">
          {results.length === 0 && <li className="none"><b>No tools match “{q}”</b>Try a simpler word, like “resize”, “merge” or “convert”.</li>}
          {results.map((r, i) => (
            <li key={r.kind + r.key} role="option" id={`cmdk-${i}`} aria-selected={i === sel}>
              <Link to={r.to} tabIndex={-1} className={i === sel ? 'sel' : ''} onClick={onClose} onMouseEnter={() => setSel(i)}>
                <CatChip cat={r.cat} icon={r.icon} size={15} />
                <span style={{ minWidth: 0 }}>
                  <b>{r.name}</b>
                  <small style={{ display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.sub}</small>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="foot"><span><span className="kbd">↑</span> <span className="kbd">↓</span> navigate</span><span><span className="kbd">↵</span> open</span><span><span className="kbd">esc</span> close</span></div>
      </div>
    </div>
  );
}
