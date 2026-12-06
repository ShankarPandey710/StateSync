import { db } from './db';
import { disconnectSocket } from './socket';
import { clearAuth } from '../store';

export async function wipeAndLogout(dispatch) {
  disconnectSocket();
  await Promise.all([db.states.clear(), db.checkpoints.clear(), db.logs.clear(), db.tabs.clear(), db.meta.clear()]);
  dispatch(clearAuth());
}
