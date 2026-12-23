import { useMemo, useState } from 'react';
import { Output, initOpts, Opts } from './common.jsx';

/** def = { fields: [...opt specs], calc(values) => result, cols } */
export default function Calc({ def }) {
  const [v, setV] = useState(() => initOpts(def.fields));
  const res = useMemo(() => {
    try { return def.calc(v); } catch (e) { return { error: e.message }; }
  }, [v, def]);
  return (
    <div className="stack">
      <Opts opts={def.fields} values={v} set={setV} cols={def.cols} />
      <Output res={res} />
    </div>
  );
}
