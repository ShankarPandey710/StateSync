import Dexie from 'dexie';

// IndexedDB (via Dexie) is the offline source of truth in the browser.
// states      one row per working session: data (current), base (last synced copy), version, dirty flag, conflict
// checkpoints periodic crash-recovery snapshots
// logs        activity log entries waiting to be uploaded
// meta        token, deviceId, apiUrl... (also readable from the service worker)
// tabs        heartbeat of every open workspace tab, used to detect crashes
export const db = new Dexie('statesync');
db.version(1).stores({
  states: 'stateId, userId, dirty, updatedAt',
  checkpoints: 'stateId',
  logs: 'id, synced, createdAt',
  meta: 'key',
  tabs: 'tabId',
});

export const getMeta = async (key, fallback = null) => (await db.meta.get(key))?.value ?? fallback;
export const setMeta = (key, value) => db.meta.put({ key, value });
