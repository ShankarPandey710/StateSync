import { Router } from 'express';
import { Device } from '../models/Device.js';
import { Session } from '../models/Session.js';
import { logActivity } from '../services/stateService.js';
import { h } from '../utils/async.js';

const router = Router();

router.get('/', h(async (req, res) => {
  const { userId, deviceId } = req.auth;
  const io = req.app.get('io');
  const [devices, sessions] = await Promise.all([
    Device.find({ userId, revoked: false }).sort({ lastSyncTime: -1 }).lean(),
    Session.find({ userId }).lean(),
  ]);
  const out = await Promise.all(devices.map(async (d) => {
    const s = sessions.find((x) => x.deviceId === d.deviceId);
    const sockets = await io.in(`device:${userId}:${d.deviceId}`).fetchSockets();
    return {
      deviceId: d.deviceId, deviceName: d.deviceName, platform: d.platform, lastSyncTime: d.lastSyncTime,
      lastActive: s?.lastActive, sessionId: s?.sessionId, online: sockets.length > 0, current: d.deviceId === deviceId,
    };
  }));
  res.json(out);
}));

router.patch('/:deviceId', h(async (req, res) => {
  const name = String(req.body.deviceName || '').trim().slice(0, 60);
  if (!name) return res.status(400).json({ error: 'Name is required' });
  await Device.updateOne({ userId: req.auth.userId, deviceId: req.params.deviceId }, { $set: { deviceName: name } });
  res.json({ ok: true });
}));

// Disconnect a device: its token stops working immediately and its live sockets are closed.
router.delete('/:deviceId', h(async (req, res) => {
  const { userId, deviceId } = req.auth;
  const target = req.params.deviceId;
  if (target === deviceId) return res.status(400).json({ error: 'Use Sign out to disconnect this device' });
  const dev = await Device.findOneAndUpdate({ userId, deviceId: target }, { $set: { revoked: true } });
  if (!dev) return res.status(404).json({ error: 'Device not found' });
  await Session.updateOne({ userId, deviceId: target }, { $set: { status: 'revoked' } });
  const io = req.app.get('io');
  io.to(`device:${userId}:${target}`).emit('device:revoked', { deviceId: target });
  io.in(`device:${userId}:${target}`).disconnectSockets(true);
  io.to(`user:${userId}`).emit('presence:changed');
  await logActivity(userId, deviceId, 'device', `Disconnected device "${dev.deviceName}"`, 'warn');
  res.json({ ok: true });
}));

export default router;
