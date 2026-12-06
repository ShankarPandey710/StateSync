import { verifyToken } from './middleware/auth.js';
import { Session } from './models/Session.js';

// Real-time layer: one room per user and one per device.
export function setupSocket(io) {
  io.use(async (socket, next) => {
    try { socket.data.auth = await verifyToken(socket.handshake.auth?.token); next(); }
    catch { next(new Error('unauthorized')); }
  });

  io.on('connection', async (socket) => {
    const { userId, deviceId } = socket.data.auth;
    const deviceRoom = `device:${userId}:${deviceId}`;
    socket.join(`user:${userId}`);
    socket.join(deviceRoom);
    await Session.updateOne({ userId, deviceId, status: { $ne: 'revoked' } }, { $set: { status: 'active', lastActive: new Date() } });
    io.to(`user:${userId}`).emit('presence:changed');

    socket.on('heartbeat', () => Session.updateOne({ userId, deviceId, status: { $ne: 'revoked' } }, { $set: { lastActive: new Date() } }).catch(() => {}));

    socket.on('disconnect', async () => {
      const left = await io.in(deviceRoom).fetchSockets();
      if (left.length) return;
      await Session.updateOne({ userId, deviceId, status: { $ne: 'revoked' } }, { $set: { status: 'offline', lastActive: new Date() } });
      io.to(`user:${userId}`).emit('presence:changed');
    });
  });
}
