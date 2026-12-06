// The sync engine has NO dependency on React, Redux or window, so it also runs inside the service worker
// (Background Sync). Everything it needs (token, api url...) comes from IndexedDB `meta`.
import { db, getMeta } from './db';
import { diff, isEmptyPatch, equal, applyPatch, threeWay, flatten, unflatten } from './diff';

const clone = (x) => JSON.parse(JSON.stringify(x));
const now = () => new Date().toISOString();

/* ---------- tiny event bus (same context + other tabs via BroadcastChannel) ---------- */
const bus = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('statesync-events') : null;
const listeners = new Set();
export function onSyncEvent(fn) {
  listeners.add(fn);
  const remote = (e) => fn(e.data);
  bus?.addEventListener('message', remote);
  return () => { listeners.delete(fn); bus?.removeEventListener('message', remote); };
}
const emit = (evt) => { listeners.forEach((f) => f(evt)); bus?.postMessage(evt); };

/* ---------- activity log (stored locally first, uploaded when online) ---------- */
export async function logActivity(type, message, level = 'info', ref) {
  await db.logs.add({ id: crypto.randomUUID(), type, message, level, ref, createdAt: now(), synced: 0 });
}
async function flushLogs() {
  const logs = await db.logs.where('synced').equals(0).toArray();
  if (!logs.length) return;
  await api('/api/activity/batch', { method: 'POST', body: { entries: logs } });
  await db.logs.bulkDelete(logs.map((l) => l.id));
}

/* ---------- authenticated fetch ---------- */
export async function api(path, { method = 'GET', body } = {}) {
  const [base, token] = await Promise.all([getMeta('apiUrl'), getMeta('token')]);
  if (!token) throw Object.assign(new Error('Not signed in'), { status: 401 });
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    if (res.status === 401) emit({ type: 'unauthorized' });
    throw Object.assign(new Error(json?.error || res.statusText), { status: res.status, body: json });
  }
  return json;
}

/* ---------- local state helpers ---------- */
export const newData = () => ({
  uiState: { focusField: 'title', completed: false },
  formData: { title: '', owner: '', email: '', description: '', category: 'website', priority: 'medium', budget: '', notes: '' },
  selectedComponents: [],
  workflowStage: 0,
  scrollPosition: 0,
});

export async function createState(userId, title = 'Untitled session') {
  const data = newData();
  data.formData.title = title;
  const stateId = crypto.randomUUID();
  await db.states.put({ stateId, userId, data, base: {}, version: 0, dirty: 1, updatedAt: now(), rev: 'init', conflict: null });
  await logActivity('state_saved', `Created session "${title}"`, 'info', stateId);
  requestSync();
  return stateId;
}

/** Apply only what changed in the editor on top of the stored row (so a concurrent pull is never overwritten). */
export async function savePatch(stateId, patch, rev) {
  if (isEmptyPatch(patch)) return null;
  return db.transaction('rw', db.states, async () => {
    const row = await db.states.get(stateId);
    if (!row) return null;
    const data = applyPatch(row.data, patch);
    await db.states.update(stateId, { data, dirty: 1, updatedAt: now(), rev });
    return data;
  });
}

/* ---------- push (differential) ---------- */
export async function pushState(stateId, depth = 0) {
  const row = await db.states.get(stateId);
  if (!row || !row.dirty || row.conflict) return;
  const patch = diff(row.base, row.data); // Differential Sync: only changed fields travel
  if (isEmptyPatch(patch) && row.version > 0) { await db.states.update(stateId, { dirty: 0 }); return; }
  const sent = clone(row.data);
  emit({ type: 'syncing' });
  try {
    const res = await api(`/api/states/${stateId}`, { method: 'PUT', body: { baseVersion: row.version, patch } });
    let stillDirty = false;
    await db.transaction('rw', db.states, async () => {
      const cur = await db.states.get(stateId);
      if (!cur) return;
      stillDirty = !equal(cur.data, sent); // user kept typing while the request was in flight
      await db.states.update(stateId, { version: res.version, base: sent, dirty: stillDirty ? 1 : 0 });
    });
    emit({ type: 'synced', stateId, version: res.version, at: res.updatedAt });
    if (stillDirty && depth < 5) return pushState(stateId, depth + 1);
  } catch (e) {
    if (e.status === 409 && depth < 3) { await handleConflict(stateId, e.body.server); return pushState(stateId, depth + 1); }
    if (e.status === 404 && row.version > 0 && depth < 1) {
      await db.states.update(stateId, { version: 0, base: {} }); // deleted elsewhere: keep local work and re-create it
      return pushState(stateId, depth + 1);
    }
    throw e;
  }
}

/* ---------- conflict detection ---------- */
async function handleConflict(stateId, server) {
  const row = await db.states.get(stateId);
  const { merged, conflicts } = threeWay(row.base, row.data, server.data);
  if (!conflicts.length) {
    // Auto Conflict Detection: edits touched different fields, so merge them automatically.
    await db.states.update(stateId, { data: merged, base: server.data, version: server.version, dirty: 1, conflict: null, rev: `merge-${Date.now()}` });
    await logActivity('conflict', `Auto-merged edits from two devices on "${server.name}"`, 'info', stateId);
    emit({ type: 'merged', stateId });
  } else {
    await db.states.update(stateId, { conflict: { serverData: server.data, serverVersion: server.version, detectedAt: now() } });
    await logActivity('conflict', `${conflicts.length} conflicting field(s) on "${server.name}" need your decision`, 'warn', stateId);
    emit({ type: 'conflict', stateId });
  }
}

/** choices: { 'formData.title': 'local' | 'server' } - anything not listed keeps the server value. */
export async function resolveConflict(stateId, choices) {
  const row = await db.states.get(stateId);
  const c = row?.conflict;
  if (!c) return;
  const { merged, conflicts } = threeWay(row.base, row.data, c.serverData);
  const flat = flatten(merged), L = flatten(row.data), S = flatten(c.serverData);
  for (const p of conflicts) {
    const src = choices[p] === 'local' ? L : S;
    if (p in src) flat[p] = src[p]; else delete flat[p];
  }
  await db.states.update(stateId, { data: unflatten(flat), base: c.serverData, version: c.serverVersion, conflict: null, dirty: 1, rev: `resolve-${Date.now()}` });
  await logActivity('conflict', 'Conflict resolved by you', 'info', stateId);
  emit({ type: 'resolved', stateId });
  await pushState(stateId);
}

/* ---------- pull ---------- */
async function reconcile(server, userId) {
  const row = await db.states.get(server.stateId);
  if (!row) {
    await db.states.put({ stateId: server.stateId, userId, data: server.data, base: server.data, version: server.version, dirty: 0, updatedAt: server.updatedAt, rev: `pull-${Date.now()}`, conflict: null });
    return;
  }
  if (server.version <= row.version) return;
  if (!row.dirty) {
    await db.states.update(server.stateId, { data: server.data, base: server.data, version: server.version, updatedAt: server.updatedAt, rev: `pull-${Date.now()}`, conflict: null });
    emit({ type: 'pulled', stateId: server.stateId });
  } else {
    await handleConflict(server.stateId, server);
  }
}

export async function pullState(stateId) {
  const server = await api(`/api/states/${stateId}`);
  await reconcile(server, await getMeta('userId'));
}

export async function pullAll() {
  const userId = await getMeta('userId');
  const list = await api('/api/states');
  for (const s of list) await reconcile(s, userId);
  const ids = new Set(list.map((s) => s.stateId));
  const gone = (await db.states.where('userId').equals(userId).toArray()).filter((r) => r.version > 0 && !r.dirty && !ids.has(r.stateId));
  await db.states.bulkDelete(gone.map((r) => r.stateId));
}

export async function deleteState(stateId, online) {
  const row = await db.states.get(stateId);
  await db.states.delete(stateId);
  await db.checkpoints.delete(stateId);
  if (online && row?.version > 0) await api(`/api/states/${stateId}`, { method: 'DELETE' }).catch(() => {});
}

/* ---------- orchestration ---------- */
let flushing = false;
function report(e) {
  if (e.status === undefined) { emit({ type: 'network' }); return; } // offline / server unreachable: not an error to log
  emit({ type: 'error', message: e.message });
  logActivity('sync_error', `Sync failed: ${e.message}`, 'error').catch(() => {});
}

export async function flushAll() {
  if (flushing || !navigator.onLine) return;
  flushing = true;
  try {
    const rows = await db.states.where('dirty').equals(1).toArray();
    for (const r of rows) await pushState(r.stateId).catch(report);
    await flushLogs().catch(() => {});
  } finally { flushing = false; }
}

export async function syncAll() {
  if (!navigator.onLine) return;
  try { await pullAll(); } catch (e) { report(e); }
  await flushAll();
}

let timer;
export function requestSync() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (navigator.onLine) flushAll();
    else registerBackgroundSync();
  }, 1200);
}

export function registerBackgroundSync() {
  // Chrome/Edge: the service worker flushes the outbox as soon as connectivity returns, even if the tab is closed.
  navigator.serviceWorker?.ready.then((r) => r.sync?.register('statesync-push')).catch(() => {});
}
