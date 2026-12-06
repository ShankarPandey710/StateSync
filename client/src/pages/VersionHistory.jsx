import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { useLiveQuery } from 'dexie-react-hooks';
import { Lightbulb, Pause, Play, RotateCcw } from 'lucide-react';
import { db } from '../lib/db';
import { api, flushAll, pullState } from '../lib/syncEngine';
import { fullDate, STAGES } from '../lib/format';
import { SessionPicker } from './StateManager.jsx';

function Preview({ snap }) {
  if (!snap) return <p className="muted">Loading snapshot...</p>;
  const f = snap.data.formData;
  return (
    <div className="review">
      <h3>{f.title || 'Untitled session'}</h3>
      <dl>
        <dt>Step</dt><dd>{STAGES[snap.data.workflowStage]}</dd>
        <dt>Owner</dt><dd>{f.owner || '-'}</dd>
        <dt>Priority</dt><dd>{f.priority}</dd>
        <dt>Components</dt><dd>{snap.data.selectedComponents.join(', ') || '-'}</dd>
      </dl>
      <p className="muted small">Description</p><p>{f.description || '-'}</p>
      <p className="muted small">Notes</p><p className="clamp">{f.notes || '-'}</p>
    </div>
  );
}

export default function VersionHistory() {
  const navigate = useNavigate();
  const { user } = useSelector((s) => s.auth);
  const online = useSelector((s) => s.sync.online);
  const rows = useLiveQuery(() => db.states.where('userId').equals(user.userId).toArray(), [user.userId], []);
  const [params, setParams] = useSearchParams();
  const stateId = params.get('state') || rows[0]?.stateId;
  const serverVersion = rows.find((r) => r.stateId === stateId)?.version;

  const [list, setList] = useState([]);       // newest first from the API
  const [suggestions, setSuggestions] = useState([]);
  const [pos, setPos] = useState(0);          // index in ascending order
  const [snaps, setSnaps] = useState({});
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const asc = [...list].reverse();
  const current = asc[pos];

  useEffect(() => {
    if (!stateId || !online) return;
    setSnaps({}); setError('');
    Promise.all([api(`/api/history/${stateId}`), api(`/api/history/${stateId}/suggestions`)])
      .then(([l, s]) => { setList(l); setSuggestions(s); setPos(Math.max(0, l.length - 1)); })
      .catch((e) => { setList([]); setError(e.status === 404 ? 'This session has no server history yet.' : e.message); });
  }, [stateId, online, serverVersion]);

  useEffect(() => {
    if (!current || snaps[current.version]) return;
    api(`/api/history/${stateId}/${current.version}`).then((s) => setSnaps((p) => ({ ...p, [current.version]: s }))).catch(() => {});
  }, [current?.version, stateId]); // eslint-disable-line react-hooks/exhaustive-deps

  const tick = useRef();
  useEffect(() => {
    clearInterval(tick.current);
    if (!playing) return;
    tick.current = setInterval(() => setPos((p) => { if (p >= asc.length - 1) { setPlaying(false); return p; } return p + 1; }), 1200);
    return () => clearInterval(tick.current);
  }, [playing, asc.length]);

  async function restore(version) {
    if (!confirm(`Restore this session to version ${version}? Your current state stays in history.`)) return;
    setBusy(true);
    try {
      await flushAll(); // make sure nothing local is lost first
      await api(`/api/history/${stateId}/restore`, { method: 'POST', body: { version } });
      await pullState(stateId);
      navigate(`/workspace/${stateId}`);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  if (!rows.length) return <div className="card empty"><h3>No sessions yet</h3></div>;

  return (
    <>
      <div className="pagehead">
        <div><h1>Version history</h1><p className="muted">Scrub through earlier states and restore the one you want.</p></div>
        <SessionPicker rows={rows} value={stateId} onChange={(v) => setParams({ state: v })} />
      </div>
      {!online && <div className="banner warn">History is stored on the server. Reconnect to browse it.</div>}
      {error && <div className="banner error">{error}</div>}

      {suggestions.length > 0 && (
        <div className="card suggest">
          <h3><Lightbulb size={18} />Suggested recovery points</h3>
          {suggestions.map((s) => (
            <div className="row between suggestion" key={s.version}>
              <div><span className={`tag ${s.confidence}`}>{s.confidence} confidence</span> <strong>Version {s.version}</strong><p className="muted small">{s.reason}</p></div>
              <div className="row gap"><button className="btn small" onClick={() => setPos(asc.findIndex((a) => a.version === s.version))}>Preview</button>
                <button className="btn primary small" disabled={busy} onClick={() => restore(s.version)}>Restore</button></div>
            </div>
          ))}
        </div>
      )}

      {asc.length > 0 && (
        <div className="card">
          <div className="row between">
            <h3>State timeline</h3>
            <div className="row gap">
              <button className="btn small" onClick={() => { if (pos >= asc.length - 1) setPos(0); setPlaying(!playing); }}>{playing ? <Pause size={14} /> : <Play size={14} />}{playing ? 'Pause' : 'Replay'}</button>
              <button className="btn primary small" disabled={busy} onClick={() => restore(current.version)}><RotateCcw size={14} />Restore this version</button>
            </div>
          </div>
          <input type="range" className="slider" min={0} max={asc.length - 1} value={pos} onChange={(e) => { setPlaying(false); setPos(Number(e.target.value)); }} aria-label="Timeline" />
          <div className="row between muted small"><span>v{asc[0].version}</span><span>v{asc[asc.length - 1].version}</span></div>
          <p className="muted small">Version {current?.version} · {fullDate(current?.timestamp)} · {current?.deviceName || 'unknown device'}
            {current?.reason === 'restore' && ` · restored from v${current.restoredFrom}`}</p>
          <Preview snap={snaps[current?.version]} />
        </div>
      )}
    </>
  );
}
