import { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Laptop, Pencil, Smartphone, Unplug } from 'lucide-react';
import { api } from '../lib/syncEngine';
import { fullDate, timeAgo } from '../lib/format';

export default function DeviceManager() {
  const online = useSelector((s) => s.sync.online);
  const [devices, setDevices] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => api('/api/devices').then((d) => { setDevices(d); setError(''); }).catch((e) => setError(e.status ? e.message : 'Cannot reach the server.')), []);
  useEffect(() => {
    if (!online) return;
    load();
    window.addEventListener('ss-presence', load);
    const t = setInterval(load, 20000);
    return () => { window.removeEventListener('ss-presence', load); clearInterval(t); };
  }, [online, load]);

  async function disconnect(d) {
    if (!confirm(`Disconnect "${d.deviceName}"? It will be signed out immediately.`)) return;
    await api(`/api/devices/${d.deviceId}`, { method: 'DELETE' }).catch((e) => setError(e.message));
    load();
  }
  async function rename(d) {
    const name = prompt('Device name', d.deviceName);
    if (name?.trim()) { await api(`/api/devices/${d.deviceId}`, { method: 'PATCH', body: { deviceName: name } }).catch((e) => setError(e.message)); load(); }
  }

  return (
    <>
      <div className="pagehead"><div><h1>Devices</h1><p className="muted">Where your account is signed in, and when each device last synced.</p></div></div>
      {!online && <div className="banner warn">Device information needs an internet connection.</div>}
      {error && <div className="banner error">{error}</div>}
      <div className="card flush">
        <table className="table">
          <thead><tr><th>Device</th><th>Status</th><th>Last synchronized</th><th>Last active</th><th /></tr></thead>
          <tbody>
            {(devices || []).map((d) => (
              <tr key={d.deviceId}>
                <td><div className="row gap">{/Mobile|Tablet/.test(d.platform) ? <Smartphone size={18} /> : <Laptop size={18} />}
                  <div><strong>{d.deviceName}</strong>{d.current && <span className="tag">This device</span>}<div className="muted small">{d.platform}</div></div></div></td>
                <td><span className={`pill ${d.online ? 'ok' : 'offline'}`}>{d.online ? 'Active session' : 'Offline'}</span></td>
                <td title={fullDate(d.lastSyncTime)}>{timeAgo(d.lastSyncTime)}</td>
                <td>{timeAgo(d.lastActive)}</td>
                <td className="right">
                  <button className="btn ghost small" onClick={() => rename(d)} aria-label="Rename device"><Pencil size={14} /></button>
                  {!d.current && <button className="btn ghost small danger" onClick={() => disconnect(d)}><Unplug size={14} />Disconnect</button>}
                </td>
              </tr>
            ))}
            {devices?.length === 0 && <tr><td colSpan={5} className="muted">No devices yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
