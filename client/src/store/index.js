import { configureStore, createSlice } from '@reduxjs/toolkit';

const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };

const auth = createSlice({
  name: 'auth',
  initialState: load('ss_auth', { token: null, user: null }),
  reducers: {
    setAuth: (s, a) => { s.token = a.payload.token; s.user = a.payload.user; },
    clearAuth: (s) => { s.token = null; s.user = null; },
  },
});

const sync = createSlice({
  name: 'sync',
  initialState: { online: navigator.onLine, syncing: false, lastSyncAt: null, error: null, socket: false },
  reducers: { patchSync: (s, a) => Object.assign(s, a.payload) },
});

const settings = createSlice({
  name: 'settings',
  initialState: load('ss_settings', { autosaveInterval: 10, autoSync: true }),
  reducers: { setSetting: (s, a) => Object.assign(s, a.payload) },
});

export const { setAuth, clearAuth } = auth.actions;
export const { patchSync } = sync.actions;
export const { setSetting } = settings.actions;

export const store = configureStore({ reducer: { auth: auth.reducer, sync: sync.reducer, settings: settings.reducer } });

store.subscribe(() => {
  const { auth: a, settings: s } = store.getState();
  localStorage.setItem('ss_auth', JSON.stringify(a));
  localStorage.setItem('ss_settings', JSON.stringify(s));
});
