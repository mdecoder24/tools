import { Link } from 'react-router-dom';
import { useGuide } from '../lib/guide.js';

export function Questions({ list, title = 'Questions' }) {
  return (
    <section className="section questions">
      <h2>{title}</h2>
      {list.map(([q, a]) => <div key={q}><h3>{q}</h3><p>{a}</p></div>)}
    </section>
  );
}

const Pairs = ({ list }) => <dl>{list.map(([k, v], i) => [<dt key={`k${i}`}>{k}</dt>, <dd key={`v${i}`}>{v}</dd>])}</dl>;

function Example({ ex }) {
  const { given, in: input, out } = ex;
  return (
    <div>
      <h2>{given || input ? 'Example' : 'Reference'}</h2>
      <div className="ex">
        {given && <div className="panel"><h3>You enter</h3><Pairs list={given} /></div>}
        {input?.map((x, i) => <div className="panel" key={i}><h3>{input.length > 1 ? `Input ${i + 1}` : 'Input'}</h3><pre>{x}</pre></div>)}
        {(out.rows || out.text) && <div className="panel"><h3>Result</h3>{out.rows && <Pairs list={out.rows} />}{out.text && <pre>{out.text}</pre>}</div>}
        {out.table && (
          <div className="panel ex-table">
            <table>
              {out.table.head.some(Boolean) && <thead><tr>{out.table.head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>}
              <tbody>{out.table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
            </table>
            {out.table.more > 0 && <p>And {out.table.more.toLocaleString('en-US')} more rows in the tool above.</p>}
          </div>
        )}
      </div>
    </div>
  );
}

/** How to use a tool, what it can do, a real example and common questions. */
export default function ToolGuide({ tool }) {
  const g = useGuide(tool);
  if (!g) return null;
  return (
    <>
      <section className="section tool-guide">
        <div>
          <h2>How to use {tool.name}</h2>
          <ol>{g.steps.map((s) => <li key={s}>{s}</li>)}</ol>
        </div>
        {g.opts && <div><h2>What you can set</h2><ul>{g.opts.map((o) => <li key={o}>{o}</li>)}</ul></div>}
        {g.formula && <div><h2>How it is calculated</h2><p>{g.formula}</p></div>}
        {g.example && <Example ex={g.example} />}
      </section>
      <Questions list={g.faq} />
      {g.learn && (
        <section className="section questions">
          <h2>Guides</h2>
          <ul className="learn-links">{g.learn.map(([slug, title]) => <li key={slug}><Link to={`/learn/${slug}/`}>{title}</Link></li>)}</ul>
        </section>
      )}
    </>
  );
}
