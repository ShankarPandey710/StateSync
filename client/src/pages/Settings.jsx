import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { db } from '../lib/db';
import { API_URL } from '../lib/config';
import { getDeviceId } from '../lib/format';
import { syncAll } from '../lib/syncEngine';
import { setSetting } from '../store';

export default function Settings() {
  const dispatch = useDispatch();
  const { autosaveInterval, autoSync } = useSelector((s) => s.settings);
  const online = useSelector((s) => s.sync.online);
  const [msg, setMsg] = useState('');

  async function clearCache() {
    const dirty = await db.states.where('dirty').equals(1).count();
    if (dirty && !confirm(`${dirty} session(s) have unsynced changes that will be lost. Continue?`)) return;
    await Promise.all([db.states.clear(), db.checkpoints.clear()]);
    setMsg('Local cache cleared. Your sessions will download again on the next sync.');
    if (online) syncAll();
  }

  return (
    <>
      <div className="pagehead"><div><h1>Settings</h1><p className="muted">Control how often your work is captured and synchronized.</p></div></div>
      <div className="card form">
        <label className="field"><span>Crash-recovery checkpoint interval</span>
          <select value={autosaveInterval} onChange={(e) => dispatch(setSetting({ autosaveInterval: Number(e.target.value) }))}>
            {[5, 10, 30, 60].map((s) => <option key={s} value={s}>Every {s} seconds</option>)}
          </select>
          <small className="muted">Typing is always saved on this device within half a second. Checkpoints are the restore points used after a crash.</small></label>
        <label className="switch"><input type="checkbox" checked={autoSync} onChange={(e) => dispatch(setSetting({ autoSync: e.target.checked }))} />
          <span>Sync automatically when changes are saved</span></label>
        <p className="muted small">Turn this off to sync only when you press "Sync now".</p>
      </div>
      <div className="card form">
        <h3>This device</h3>
        <p className="muted small">Device ID: <code>{getDeviceId()}</code><br />Server: <code>{API_URL}</code></p>
        <div className="row gap"><button className="btn" onClick={() => syncAll()} disabled={!online}>Sync now</button>
          <button className="btn danger" onClick={clearCache}>Clear local cache</button></div>
        {msg && <div className="banner ok">{msg}</div>}
      </div>
    </>
  );
}
