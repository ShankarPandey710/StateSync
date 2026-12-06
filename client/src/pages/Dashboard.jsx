import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Trash2 } from 'lucide-react';
import { db } from '../lib/db';
import { createState, deleteState } from '../lib/syncEngine';
import { STAGES, stateBadge, timeAgo } from '../lib/format';

export default function Dashboard() {
  const navigate = useNavigate();
  const { user } = useSelector((s) => s.auth);
  const { online } = useSelector((s) => s.sync);
  const rows = useLiveQuery(() => db.states.where('userId').equals(user.userId).reverse().sortBy('updatedAt'), [user.userId], []);
  const pending = rows.filter((r) => r.dirty).length;
  const conflicts = rows.filter((r) => r.conflict).length;

  async function create() { navigate(`/workspace/${await createState(user.userId)}`); }
  async function remove(r) {
    if (confirm(`Delete "${r.data.formData.title || 'Untitled session'}" from every device?`)) await deleteState(r.stateId, online);
  }

  return (
    <>
      <div className="pagehead">
        <div><h1>Hello, {user.name.split(' ')[0]}</h1><p className="muted">Every session below resumes on any device you sign in to.</p></div>
        <button className="btn primary" onClick={create}><Plus size={16} />New session</button>
      </div>

      <div className="stats">
        <div className="stat"><b>{rows.length}</b><span>saved sessions</span></div>
        <div className="stat"><b>{pending}</b><span>waiting to sync</span></div>
        <div className={`stat ${conflicts ? 'alert' : ''}`}><b>{conflicts}</b><span>conflicts to resolve</span></div>
        <div className="stat"><b>{online ? 'Online' : 'Offline'}</b><span>connection</span></div>
      </div>

      {rows.length === 0 ? (
        <div className="card empty"><h3>No sessions yet</h3><p className="muted">Start a session and close the tab whenever you like. It will be here when you return.</p><button className="btn primary" onClick={create}>Start your first session</button></div>
      ) : (
        <div className="sessions">
          {rows.map((r) => {
            const [kind, label] = stateBadge(r);
            const stage = r.data.workflowStage || 0;
            return (
              <article className="card session" key={r.stateId}>
                <div className="row between"><span className={`pill ${kind}`}>{label}</span><span className="muted small">v{r.version}</span></div>
                <h3>{r.data.formData.title || 'Untitled session'}</h3>
                <p className="muted small">Step {stage + 1} of {STAGES.length}: {STAGES[stage]} · edited {timeAgo(r.updatedAt)}</p>
                <div className="progress"><i style={{ width: `${((stage + (r.data.uiState.completed ? 1 : 0)) / STAGES.length) * 100}%` }} /></div>
                <div className="row gap">
                  <button className="btn primary small" onClick={() => navigate(`/workspace/${r.stateId}`)}>Resume</button>
                  <button className="btn ghost small" onClick={() => navigate(`/history?state=${r.stateId}`)}>History</button>
                  <button className="btn ghost small danger" aria-label="Delete session" onClick={() => remove(r)}><Trash2 size={15} /></button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
