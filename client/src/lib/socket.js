import { io } from 'socket.io-client';
import { db } from './db';
import { pullState, syncAll } from './syncEngine';

let socket;
let heartbeat;
export const getSocket = () => socket;

export function connectSocket(apiUrl, token, { onStatus, onRevoked, onPresence }) {
  disconnectSocket();
  socket = io(apiUrl, { auth: { token }, reconnectionDelayMax: 8000 });
  socket.on('connect', () => { onStatus(true); syncAll(); });
  socket.on('disconnect', () => onStatus(false));
  socket.on('connect_error', (e) => { onStatus(false); if (e.message === 'unauthorized') onRevoked(); });
  // another device saved a new version -> pull it (conflicts are detected inside the engine)
  socket.on('state:updated', ({ stateId }) => pullState(stateId).catch(() => {}));
  socket.on('state:deleted', async ({ stateId }) => {
    const row = await db.states.get(stateId);
    if (row && !row.dirty) await db.states.delete(stateId);
  });
  socket.on('device:revoked', onRevoked);
  socket.on('presence:changed', onPresence);
  heartbeat = setInterval(() => socket?.connected && socket.emit('heartbeat'), 30000);
  return socket;
}

export function disconnectSocket() { clearInterval(heartbeat); socket?.disconnect(); socket = null; }
