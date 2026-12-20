import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { TOOLS_LIST, CATEGORIES } from '../data/catalog.js';
import { CatChip, catName } from './ui.jsx';

function score(t, q) {
  const n = t.name.toLowerCase();
  if (n === q) return 100;
  if (n.startsWith(q)) return 80;
  if (n.includes(q)) return 60;
  if (t.slug.includes(q)) return 40;
  if (t.desc.toLowerCase().includes(q)) return 20;
  return 0;
}

export default function CommandPalette({ open, onClose }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const nav = useNavigate();
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (open) { setQ(''); setSel(0); setTimeout(() => inputRef.current?.focus(), 0); }
  }, [open]);

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    const cats = CATEGORIES.filter((c) => !s || c.name.toLowerCase().includes(s))
      .map((c) => ({ kind: 'cat', key: c.id, to: `/${c.id}/`, name: c.name, sub: `${c.tools.length} tools`, cat: c.id, icon: c.icon }));
    const tools = (s
      ? TOOLS_LIST.map((t) => [score(t, s), t]).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0]).map(([, t]) => t)
      : TOOLS_LIST.filter((t) => t.featured))
      .slice(0, 60)
      .map((t) => ({ kind: 'tool', key: t.slug, to: `/tools/${t.slug}/`, name: t.name, sub: `${catName(t.cat)} · ${t.desc}`, cat: t.cat, icon: t.icon }));
    const help = s && /^(g|gu|gui|guid|guide|help|how|manual|faq|start)/.test(s) ? [{ kind: 'page', key: 'guide', to: '/guide/', name: 'How to use Dropkit by Krudex', sub: 'Guide · finding, opening and using tools', cat: 'text', icon: 'BookOpen' }] : [];
    return [...help, ...tools, ...cats.slice(0, s ? 4 : 12)];
  }, [q]);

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
      <div className="cmdk" role="dialog" aria-label="Search tools" onMouseDown={(e) => e.stopPropagation()}>
        <Search className="search-ic" size={18} />
        <input ref={inputRef} value={q} placeholder={`Search ${TOOLS_LIST.length} tools…`}
          onChange={(e) => { setQ(e.target.value); setSel(0); }} onKeyDown={onKey} />
        <ul ref={listRef}>
          {results.length === 0 && <li style={{ padding: 20, color: 'var(--ink-3)' }}>No tools match “{q}”.</li>}
          {results.map((r, i) => (
            <li key={r.kind + r.key}>
              <Link to={r.to} className={i === sel ? 'sel' : ''} onClick={onClose} onMouseEnter={() => setSel(i)}>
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
