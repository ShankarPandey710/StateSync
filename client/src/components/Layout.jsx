import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, Database, GitMerge, History, LayoutDashboard, LogOut, MonitorSmartphone, PenSquare, RefreshCw, Settings, Wifi, WifiOff } from 'lucide-react';
import { db, setMeta } from '../lib/db';
import { API_URL } from '../lib/config';
import { getDeviceId, timeAgo } from '../lib/format';
import { flushAll, onSyncEvent, syncAll } from '../lib/syncEngine';
import { detectCrashes } from '../lib/recovery';
import { connectSocket } from '../lib/socket';
import { wipeAndLogout } from '../lib/session';
import { patchSync } from '../store';

const nav = [
  ['/', 'Dashboard', LayoutDashboard],
  ['/workspace', 'Workspace', PenSquare],
  ['/state', 'State manager', Database],
  ['/devices', 'Devices', MonitorSmartphone],
  ['/history', 'Version history', History],
  ['/conflicts', 'Conflicts', GitMerge],
  ['/activity', 'Activity logs', Activity],
  ['/settings', 'Settings', Settings],
];

export default function Layout() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { token, user } = useSelector((s) => s.auth);
  const { online, syncing, lastSyncAt, socket } = useSelector((s) => s.sync);
  const [recovered, setRecovered] = useState([]);
  const pending = useLiveQuery(() => db.states.where('dirty').equals(1).count(), [], 0);
  const conflicts = useLiveQuery(() => db.states.filter((r) => !!r.conflict).count(), [], 0);

  useEffect(() => {
    let alive = true;
    const cleanups = [];
    (async () => {
      await Promise.all([
        setMeta('apiUrl', API_URL), setMeta('token', token), setMeta('userId', user.userId), setMeta('deviceId', getDeviceId()),
      ]);
      if (!alive) return;
      const signOut = () => wipeAndLogout(dispatch);
      connectSocket(API_URL, token, {
        onStatus: (v) => dispatch(patchSync({ socket: v })),
        onRevoked: signOut,
        onPresence: () => window.dispatchEvent(new Event('ss-presence')),
      });
      cleanups.push(onSyncEvent((e) => {
        if (e.type === 'syncing') dispatch(patchSync({ syncing: true }));
        else if (e.type === 'synced') dispatch(patchSync({ syncing: false, lastSyncAt: e.at || new Date().toISOString(), error: null }));
        else if (e.type === 'error') dispatch(patchSync({ syncing: false, error: e.message }));
        else if (e.type === 'network') dispatch(patchSync({ syncing: false }));
        else if (e.type === 'unauthorized') signOut();
      }));
      const goOnline = () => { dispatch(patchSync({ online: true })); syncAll(); };
      const goOffline = () => dispatch(patchSync({ online: false }));
      window.addEventListener('online', goOnline);
      window.addEventListener('offline', goOffline);
      cleanups.push(() => { window.removeEventListener('online', goOnline); window.removeEventListener('offline', goOffline); });
      const check = async () => { const r = await detectCrashes(); if (r.length && alive) setRecovered((p) => [...p, ...r]); };
      check();
      const t1 = setInterval(check, 30000);
      const t2 = setInterval(() => syncAll(), 60000); // safety net if a socket event is missed
      cleanups.push(() => { clearInterval(t1); clearInterval(t2); });
      syncAll();
    })();
    return () => { alive = false; cleanups.forEach((f) => f()); };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  async function signOut() {
    if (navigator.onLine) await flushAll();
    const left = await db.states.where('dirty').equals(1).count();
    if (left && !confirm(`${left} session(s) have changes that have not synced yet. Signing out removes local data. Sign out anyway?`)) return;
    await wipeAndLogout(dispatch);
    navigate('/');
  }

  const status = !online ? ['offline', 'Offline - changes saved on this device'] : syncing ? ['syncing', 'Syncing...'] : pending ? ['pending', `${pending} waiting to sync`] : ['ok', `All changes synced ${lastSyncAt ? timeAgo(lastSyncAt) : ''}`];

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><span className="logo" />StateSync</div>
        <nav>
          {nav.map(([to, label, Icon]) => (
            <NavLink key={to} to={to} end={to === '/'} className="navlink">
              <Icon size={18} />{label}
              {to === '/conflicts' && conflicts > 0 && <span className="count">{conflicts}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidefoot">
          <div className="who"><strong>{user.name}</strong><span>{user.email}</span></div>
          <button className="btn ghost light" onClick={signOut}><LogOut size={16} />Sign out</button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <span className={`pill ${status[0]}`}>{online ? <Wifi size={14} /> : <WifiOff size={14} />}{status[1]}</span>
          <span className="muted small">{socket ? 'Live link to your other devices' : 'Live link paused'}</span>
          <button className="btn small" onClick={() => syncAll()} disabled={!online}><RefreshCw size={14} className={syncing ? 'spin' : ''} />Sync now</button>
        </header>
        {recovered.map((r) => (
          <div className="banner warn" key={r.stateId}>
            Welcome back. "{r.title}" closed unexpectedly and was restored to its last checkpoint.
            <button className="btn small" onClick={() => { setRecovered((p) => p.filter((x) => x !== r)); navigate(`/workspace/${r.stateId}`); }}>Continue where you left off</button>
          </div>
        ))}
        <main className="content"><Outlet /></main>
      </div>
    </div>
  );
}
