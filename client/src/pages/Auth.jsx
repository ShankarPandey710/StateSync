import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { CloudOff, GitMerge, History, ShieldCheck } from 'lucide-react';
import { API_URL } from '../lib/config';
import { detectDevice, getDeviceId } from '../lib/format';
import { setAuth } from '../store';

const points = [
  [CloudOff, 'Keeps working offline', 'Edits are stored in your browser and sync the moment you are back online.'],
  [GitMerge, 'Resumes on any device', 'Sign in on a tablet and land on the exact step, field and scroll position you left.'],
  [History, 'Never loses a version', 'Scrub through earlier states and restore the one you meant to keep.'],
  [ShieldCheck, 'Private by design', 'Signed sessions, per-device access and encrypted version snapshots.'],
];

export default function Auth() {
  const dispatch = useDispatch();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!navigator.onLine) return setError('You are offline. Connect to the internet once to sign in; after that the app works offline.');
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, deviceId: getDeviceId(), ...detectDevice() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Something went wrong');
      dispatch(setAuth(json));
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? `Cannot reach the server at ${API_URL}. Is the backend running?` : err.message);
    } finally { setBusy(false); }
  }

  return (
    <div className="auth">
      <section className="auth-hero">
        <div className="brand big"><span className="logo" />StateSync</div>
        <h1>Close the tab. Lose the signal. Pick up exactly where you stopped.</h1>
        <ul>
          {points.map(([Icon, t, d]) => (
            <li key={t}><Icon size={22} /><div><strong>{t}</strong><p>{d}</p></div></li>
          ))}
        </ul>
      </section>
      <section className="auth-form">
        <form onSubmit={submit} className="card">
          <h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
          <p className="muted">{mode === 'login' ? 'Sign in to restore your latest working session.' : 'Your first session starts empty and syncs everywhere.'}</p>
          {mode === 'register' && (
            <label className="field"><span>Full name</span><input value={form.name} onChange={set('name')} required autoComplete="name" /></label>
          )}
          <label className="field"><span>Email</span><input type="email" value={form.email} onChange={set('email')} required autoComplete="email" /></label>
          <label className="field"><span>Password</span><input type="password" value={form.password} onChange={set('password')} required minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
          {error && <div className="banner error">{error}</div>}
          <button className="btn primary block" disabled={busy}>{busy ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
          <p className="muted center">
            {mode === 'login' ? 'New here?' : 'Already registered?'}{' '}
            <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
              {mode === 'login' ? 'Create an account' : 'Sign in'}
            </button>
          </p>
        </form>
      </section>
    </div>
  );
}
