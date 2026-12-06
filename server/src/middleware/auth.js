import jwt from 'jsonwebtoken';
import { Device } from '../models/Device.js';

/** Validates the JWT *and* that the device has not been disconnected by the user. */
export async function verifyToken(token) {
  const payload = jwt.verify(token, process.env.JWT_SECRET);
  const device = await Device.findOne({ userId: payload.userId, deviceId: payload.deviceId });
  if (!device || device.revoked) throw new Error('Device not authorised');
  return payload;
}

export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) return res.status(401).json({ error: 'Missing token' });
    req.auth = await verifyToken(header.slice(7));
    next();
  } catch (e) {
    res.status(401).json({ error: e.message === 'Device not authorised' ? e.message : 'Invalid or expired token' });
  }
}
