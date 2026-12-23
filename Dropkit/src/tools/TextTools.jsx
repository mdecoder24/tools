import { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { CopyBtn } from '../components/ui.jsx';
import { takePending } from '../lib/handoff.js';
import { graphemes, wordsOf } from '../lib/text.js';

function usePendingText(def = '') {
  const [v, setV] = useState(def);
  useEffect(() => {
    const p = takePending('text');
    if (p) return setV(p.text);
    const f = takePending('files');
    if (f?.files[0]) f.files[0].text().then(setV);
  }, []);
  return [v, setV];
}

export function WordCounter() {
  const [text, setText] = usePendingText('');
  const s = useMemo(() => {
    const words = wordsOf(text);
    const sentences = text.split(/[.!?…]+["'”’)\]]*(?:\s|$)|[。！？।]+/).filter((x) => x.trim()).length;
    const paragraphs = text.split(/\n\s*\n/).filter((x) => x.trim()).length;
    const freq = Object.create(null);
    words.forEach((w) => { const k = w.toLowerCase(); if (k.length > 3) freq[k] = (freq[k] || 0) + 1; });
    return {
      words: words.length, chars: graphemes(text).length, noSpace: graphemes(text.replace(/\s/g, '')).length, sentences, paragraphs,
      read: Math.max(0, Math.ceil(words.length / 238)), speak: Math.max(0, Math.ceil(words.length / 150)),
      top: Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 8),
    };
  }, [text]);
  return (
    <div className="stack">
      <div className="stat-grid">
        {[['Words', s.words], ['Characters', s.chars], ['No spaces', s.noSpace], ['Sentences', s.sentences], ['Paragraphs', s.paragraphs], ['Reading', `${s.read} min`], ['Speaking', `${s.speak} min`]].map(([k, v]) => (
          <div className="stat" key={k}><b>{v}</b><span>{k}</span></div>
        ))}
      </div>
      <div className="panel">
        <textarea className="field" style={{ minHeight: 340, fontFamily: 'var(--font-sans)', fontSize: 15 }} aria-label="Text to count" placeholder="Start typing or paste your text…" value={text} onChange={(e) => setText(e.target.value)} autoFocus />
      </div>
      {s.top.length > 0 && <div className="panel"><span className="label">Top keywords</span><div className="row">{s.top.map(([w, n]) => <span key={w} className="btn btn-sm btn-secondary">{w} · {n}</span>)}</div></div>}
    </div>
  );
}

const splitWords = (s) => s.replace(/(\p{L})['’](?=\p{L})/gu, '$1').replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim().split(/\s+/).filter(Boolean);
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'vs', 'via']);
const CASES = {
  UPPERCASE: (s) => s.toUpperCase(),
  lowercase: (s) => s.toLowerCase(),
  'Title Case': (s) => s.toLowerCase().replace(/\S+/g, (w, i) => (i > 0 && SMALL.has(w) ? w : cap(w))),
  'Sentence case': (s) => s.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (m, p, c) => p + c.toUpperCase()),
  camelCase: (s) => splitWords(s).map((w, i) => (i ? cap(w) : w.toLowerCase())).join(''),
  PascalCase: (s) => splitWords(s).map(cap).join(''),
  snake_case: (s) => splitWords(s).map((w) => w.toLowerCase()).join('_'),
  'kebab-case': (s) => splitWords(s).map((w) => w.toLowerCase()).join('-'),
  CONSTANT_CASE: (s) => splitWords(s).map((w) => w.toUpperCase()).join('_'),
  'dot.case': (s) => splitWords(s).map((w) => w.toLowerCase()).join('.'),
  'aLtErNaTiNg': (s) => [...s].map((c, i) => (i % 2 ? c.toUpperCase() : c.toLowerCase())).join(''),
};

export function CaseConverter() {
  const [text, setText] = usePendingText('the quick brown fox jumps over the lazy dog');
  return (
    <div className="stack">
      <div className="panel"><span className="label">Text</span><textarea className="field" aria-label="Text to convert" style={{ minHeight: 120, fontFamily: 'var(--font-sans)', fontSize: 14 }} value={text} onChange={(e) => setText(e.target.value)} /></div>
      <div className="panel">
        <ul className="out-list">
          {Object.entries(CASES).map(([k, f]) => { const v = f(text); return (
            <li key={k}><b style={{ minWidth: 140, fontFamily: 'var(--font-sans)' }}>{k}</b><span>{v}</span><CopyBtn text={v} label="" small /></li>
          ); })}
        </ul>
      </div>
    </div>
  );
}

const LOREM = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum'.split(' ');
const rnd = (n) => Math.floor(Math.random() * n);
const sentence = () => { const w = Array.from({ length: 8 + rnd(10) }, () => LOREM[rnd(LOREM.length)]); w[0] = cap(w[0]); return w.join(' ') + '.'; };
const paragraph = () => Array.from({ length: 4 + rnd(4) }, sentence).join(' ');

export function LoremIpsum() {
  const [kind, setKind] = useState('paragraphs');
  const [n, setN] = useState(3);
  const [classic, setClassic] = useState(true);
  const [seed, setSeed] = useState(0);
  const out = useMemo(() => {
    const k = Math.min(200, Math.max(1, n));
    let r = kind === 'paragraphs' ? Array.from({ length: k }, paragraph).join('\n\n')
      : kind === 'sentences' ? Array.from({ length: k }, sentence).join(' ')
      : Array.from({ length: k }, () => LOREM[rnd(LOREM.length)]).join(' ');
    if (classic) r = 'Lorem ipsum dolor sit amet, ' + r.charAt(0).toLowerCase() + r.slice(1);
    return r;
  }, [kind, n, classic, seed]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="stack">
      <div className="panel row">
        <div className="tabs" style={{ width: 330 }}>{['paragraphs', 'sentences', 'words'].map((k) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{cap(k)}</button>)}</div>
        <input className="field" type="number" min="1" max="200" value={n} onChange={(e) => setN(+e.target.value)} style={{ width: 90 }} aria-label="Count" />
        <label className="check"><input type="checkbox" checked={classic} onChange={(e) => setClassic(e.target.checked)} />Start with “Lorem ipsum”</label>
        <button className="btn btn-secondary" onClick={() => setSeed((s) => s + 1)}><RefreshCw size={14} />Regenerate</button>
        <CopyBtn text={out} />
      </div>
      <div className="panel" style={{ whiteSpace: 'pre-wrap', fontSize: 15, lineHeight: 1.6 }}>{out}</div>
    </div>
  );
}
