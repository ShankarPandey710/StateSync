import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check } from 'lucide-react';
import { db } from '../lib/db';
import { flatten, threeWay } from '../lib/diff';
import { resolveConflict } from '../lib/syncEngine';
import { fullDate } from '../lib/format';
import { SessionPicker } from './StateManager.jsx';

const show = (v) => (v === undefined ? '(removed)' : typeof v === 'string' ? (v || '(empty)') : JSON.stringify(v));

export default function ConflictManager() {
  const { user } = useSelector((s) => s.auth);
  const rows = useLiveQuery(() => db.states.where('userId').equals(user.userId).filter((r) => !!r.conflict).toArray(), [user.userId], []);
  const [params, setParams] = useSearchParams();
  const row = rows.find((r) => r.stateId === params.get('state')) || rows[0];
  const [choices, setChoices] = useState({});
  const [busy, setBusy] = useState(false);

  if (!row) {
    return (
      <>
        <div className="pagehead"><div><h1>Conflicts</h1></div></div>
        <div className="card empty"><h3>No conflicts</h3>
          <p className="muted">When two devices change the same field while apart, you compare both versions here. Edits to different fields merge automatically.</p>
          <Link to="/" className="btn">Back to dashboard</Link></div>
      </>
    );
  }

  const { conflicts } = threeWay(row.base, row.data, row.conflict.serverData);
  const L = flatten(row.data), S = flatten(row.conflict.serverData);
  const pick = (p) => choices[p] || 'local';
  const setAll = (v) => setChoices(Object.fromEntries(conflicts.map((p) => [p, v])));

  async function apply() {
    setBusy(true);
    await resolveConflict(row.stateId, Object.fromEntries(conflicts.map((p) => [p, pick(p)])));
    setChoices({}); setBusy(false);
  }

  return (
    <>
      <div className="pagehead">
        <div><h1>Conflicts</h1><p className="muted">Detected {fullDate(row.conflict.detectedAt)}. Pick the correct value for each field. Both versions stay in history.</p></div>
        <SessionPicker rows={rows} value={row.stateId} onChange={(v) => setParams({ state: v })} />
      </div>
      <div className="card flush">
        <table className="table">
          <thead><tr><th>Field</th><th>This device</th><th>Other device</th></tr></thead>
          <tbody>
            {conflicts.map((p) => (
              <tr key={p}>
                <td><code>{p.replace('formData.', '').replace('uiState.', '')}</code></td>
                {['local', 'server'].map((side) => (
                  <td key={side}>
                    <label className={`pickcell ${pick(p) === side ? 'on' : ''}`}>
                      <input type="radio" name={p} checked={pick(p) === side} onChange={() => setChoices({ ...choices, [p]: side })} />
                      <span>{show((side === 'local' ? L : S)[p])}</span>
                    </label>
                  </td>
                ))}
              </tr>
            ))}
            {!conflicts.length && <tr><td colSpan={3} className="muted">Both devices now agree. Apply to finish.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="row gap end">
        <button className="btn" onClick={() => setAll('local')}>Keep all mine</button>
        <button className="btn" onClick={() => setAll('server')}>Use all from other device</button>
        <button className="btn primary" disabled={busy} onClick={apply}><Check size={16} />Apply resolution</button>
      </div>
    </>
  );
}
