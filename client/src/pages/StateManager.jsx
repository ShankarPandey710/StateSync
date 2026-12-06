import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download } from 'lucide-react';
import { db } from '../lib/db';
import { diff } from '../lib/diff';
import { bytes, fullDate } from '../lib/format';

async function gzipSize(text) {
  if (typeof CompressionStream === 'undefined') return null;
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return (await new Response(stream).arrayBuffer()).byteLength;
}

export function SessionPicker({ rows, value, onChange }) {
  return (
    <select className="picker" value={value || ''} onChange={(e) => onChange(e.target.value)} aria-label="Choose session">
      {rows.map((r) => <option key={r.stateId} value={r.stateId}>{r.data.formData.title || 'Untitled session'}</option>)}
    </select>
  );
}

export default function StateManager() {
  const { user } = useSelector((s) => s.auth);
  const rows = useLiveQuery(() => db.states.where('userId').equals(user.userId).toArray(), [user.userId], []);
  const [params, setParams] = useSearchParams();
  const sel = params.get('state') || rows[0]?.stateId;
  const row = rows.find((r) => r.stateId === sel);
  const [gz, setGz] = useState(null);

  const full = row ? JSON.stringify(row.data) : '';
  const patch = row ? JSON.stringify(diff(row.base, row.data)) : '';
  useEffect(() => { gzipSize(full).then(setGz); }, [full]);

  function exportJson() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(row, null, 2)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `state-${row.stateId.slice(0, 8)}.json` }).click();
    URL.revokeObjectURL(url);
  }

  if (!rows.length) return <div className="card empty"><h3>Nothing captured yet</h3><p className="muted">Open the workspace and start typing. Captured state appears here.</p></div>;
  if (!row) return null;
  const sections = ['uiState', 'formData', 'selectedComponents', 'workflowStage', 'scrollPosition'];

  return (
    <>
      <div className="pagehead">
        <div><h1>State manager</h1><p className="muted">Everything StateSync captured for this session.</p></div>
        <div className="row gap"><SessionPicker rows={rows} value={sel} onChange={(v) => setParams({ state: v })} />
          <button className="btn" onClick={exportJson}><Download size={16} />Export JSON</button></div>
      </div>

      <div className="stats">
        <div className="stat"><b>{bytes(full.length)}</b><span>full state</span></div>
        <div className="stat"><b>{gz ? bytes(gz) : 'n/a'}</b><span>compressed (gzip){gz ? `, ${Math.round(100 - (gz / full.length) * 100)}% smaller` : ''}</span></div>
        <div className="stat"><b>{row.dirty ? bytes(patch.length) : '0 B'}</b><span>differential patch waiting to upload</span></div>
        <div className="stat"><b>v{row.version}</b><span>server version · edited {fullDate(row.updatedAt)}</span></div>
      </div>

      <div className="grid2">
        {sections.map((k) => (
          <div className="card" key={k}><h3>{k}</h3><pre className="code">{JSON.stringify(row.data[k], null, 2)}</pre></div>
        ))}
      </div>
    </>
  );
}
