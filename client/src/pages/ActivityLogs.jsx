import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { api, onSyncEvent } from '../lib/syncEngine';
import { fullDate } from '../lib/format';

const FILTERS = [['all', 'All'], ['state_synced', 'Synced'], ['state_saved', 'Saved'], ['conflict', 'Conflicts'], ['recovery', 'Recovery'], ['restore', 'Restores'], ['sync_error', 'Errors'], ['device', 'Devices'], ['login', 'Sign-ins']];

export default function ActivityLogs() {
  const online = useSelector((s) => s.sync.online);
  const local = useLiveQuery(() => db.logs.toArray(), [], []);
  const [remote, setRemote] = useState([]);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    if (!online) return;
    const load = () => api('/api/activity').then(setRemote).catch(() => {});
    load();
    const off = onSyncEvent((e) => { if (e.type === 'synced') load(); });
    const t = setInterval(load, 20000);
    return () => { off(); clearInterval(t); };
  }, [online]);

  const seen = new Set(remote.map((r) => r.id));
  const all = [...local.filter((l) => !seen.has(l.id)).map((l) => ({ ...l, pending: true })), ...remote]
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .filter((l) => filter === 'all' || l.type === filter);

  return (
    <>
      <div className="pagehead"><div><h1>Activity logs</h1><p className="muted">Saves, syncs, recoveries and errors across your devices.</p></div></div>
      <div className="chips">{FILTERS.map(([k, label]) => <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{label}</button>)}</div>
      <div className="card flush">
        <table className="table">
          <thead><tr><th>When</th><th>Type</th><th>Details</th></tr></thead>
          <tbody>
            {all.map((l) => (
              <tr key={l.id}>
                <td className="nowrap">{fullDate(l.createdAt)}</td>
                <td><span className={`pill ${l.level === 'error' ? 'conflict' : l.level === 'warn' ? 'pending' : 'ok'}`}>{l.type.replace('_', ' ')}</span></td>
                <td>{l.message}{l.pending && <span className="tag">Not uploaded yet</span>}</td>
              </tr>
            ))}
            {!all.length && <tr><td colSpan={3} className="muted">Nothing here yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
