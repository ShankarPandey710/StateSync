import { db } from './db';
import { logActivity } from './syncEngine';

// Crash Recovery: every open workspace tab writes a heartbeat. A heartbeat that stops without a clean exit
// means the browser/tab crashed, so we restore the newest checkpoint.
export const TAB_ID = crypto.randomUUID();
const STALE_MS = 90_000;

export const beat = (stateId) => db.tabs.put({ tabId: TAB_ID, stateId, beat: Date.now() });
export const cleanExit = () => db.tabs.delete(TAB_ID);
export const saveCheckpoint = (stateId, data) => db.checkpoints.put({ stateId, data, savedAt: new Date().toISOString() });

export async function detectCrashes() {
  const stale = (await db.tabs.toArray()).filter((t) => t.tabId !== TAB_ID && Date.now() - t.beat > STALE_MS);
  const recovered = [];
  for (const t of stale) {
    await db.tabs.delete(t.tabId);
    const [cp, row] = await Promise.all([db.checkpoints.get(t.stateId), db.states.get(t.stateId)]);
    if (!row) continue;
    const title = row.data.formData?.title || 'Untitled session';
    if (cp && cp.savedAt > row.updatedAt) {
      await db.states.update(t.stateId, { data: cp.data, dirty: 1, updatedAt: cp.savedAt, rev: `recover-${Date.now()}` });
    }
    await logActivity('recovery', `Recovered "${title}" after an unexpected close`, 'warn', t.stateId);
    recovered.push({ stateId: t.stateId, title });
  }
  return recovered;
}
