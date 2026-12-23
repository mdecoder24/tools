// Guides that answer one question each. The text is in scripts/content/articles.mjs.
import { Link, useParams } from 'react-router-dom';
import { PageHead, ToolGrid } from '../components/ui.jsx';
import { Topbar } from '../components/Layout.jsx';
import { TOOL_BY_SLUG } from '../data/catalog.js';
import { LEARN, articles, useGuide } from '../lib/guide.js';
import { NotFound } from './pages.jsx';

/** Text with [label](tool-slug) links. */
const Rich = ({ text }) => text.split(/(\[[^\]]+\]\([a-z0-9-]+\))/).map((part, i) => {
  const m = part.match(/^\[([^\]]+)\]\(([a-z0-9-]+)\)$/);
  return m ? <Link key={i} to={`/tools/${m[2]}/`}>{m[1]}</Link> : part;
});

function Block({ b }) {
  if (typeof b === 'string') return <p><Rich text={b} /></p>;
  const [kind, v] = b;
  if (kind === 'h') return <h2>{v}</h2>;
  if (kind === 'code') return <pre>{v}</pre>;
  if (kind === 'table') return <div className="table-scroll"><table><thead><tr>{v[0].map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{v.slice(1).map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i}><Rich text={c} /></td>)}</tr>)}</tbody></table></div>;
  const List = kind;
  return <List>{v.map((x) => <li key={x}><Rich text={x} /></li>)}</List>;
}

export function LearnPage() {
  useGuide({ cat: LEARN, slug: '' });
  return (
    <>
      <Topbar crumbs={[['Guides']]} />
      <div className="content">
        <PageHead title="Guides" desc="Short answers to common questions about PDFs, images, data and security, with free tools to do the job." />
        <ul className="learn-list">
          {Object.entries(articles() ?? {}).map(([slug, a]) => <li key={slug}><Link to={`/learn/${slug}/`}><b>{a.title}</b><span>{a.desc}</span></Link></li>)}
        </ul>
      </div>
    </>
  );
}

export function ArticlePage() {
  const { slug } = useParams();
  const a = useGuide({ cat: LEARN, slug });
  if (!a) return articles() ? <NotFound /> : <><Topbar crumbs={[['Guides', '/learn/']]} /><div className="content"><div className="loading" role="status">Opening the guide…</div></div></>;
  return (
    <>
      <Topbar crumbs={[['Guides', '/learn/'], [a.title]]} />
      <div className="content learn">
        <article className="prose">
          <h1 className="guide-title">{a.title}</h1>
          <p className="answer">{a.answer}</p>
          {a.body.map((b, i) => <Block key={i} b={b} />)}
          <p className="muted">By Krudex. Last updated <time dateTime={a.updated}>{new Date(a.updated).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })}</time>.</p>
        </article>
        <section className="section">
          <div className="section-title"><h2>Tools for this</h2></div>
          <ToolGrid tools={a.tools.map((s) => TOOL_BY_SLUG[s])} />
        </section>
      </div>
    </>
  );
}
