import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { User } from '../models/User.js';
import { Device } from '../models/Device.js';
import { Session } from '../models/Session.js';
import { requireAuth } from '../middleware/auth.js';
import { logActivity } from '../services/stateService.js';
import { h } from '../utils/async.js';

const router = Router();
const sign = (userId, deviceId) => jwt.sign({ userId, deviceId }, process.env.JWT_SECRET, { expiresIn: '7d' });
const publicUser = (u) => ({ userId: u.userId, name: u.name, email: u.email });
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });

async function registerDevice(userId, { deviceId, deviceName, platform }) {
  await Device.findOneAndUpdate(
    { userId, deviceId },
    { $set: { deviceName: deviceName || 'Unknown device', platform: platform || '', revoked: false, lastSyncTime: new Date() } },
    { upsert: true }
  );
  await Session.findOneAndUpdate(
    { userId, deviceId },
    { $set: { lastActive: new Date(), status: 'active' }, $setOnInsert: { sessionId: randomUUID() } },
    { upsert: true }
  );
}

router.post('/register', h(async (req, res) => {
  const { name, email, password, deviceId } = req.body;
  if (!name?.trim() || !/^\S+@\S+\.\S+$/.test(email || '')) return bad(res, 'Enter your name and a valid email');
  if (!password || password.length < 8) return bad(res, 'Password must be at least 8 characters');
  if (!deviceId) return bad(res, 'Missing device id');
  if (await User.findOne({ email: email.toLowerCase() })) return bad(res, 'An account with this email already exists', 409);
  const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12) });
  await registerDevice(user.userId, req.body);
  await logActivity(user.userId, deviceId, 'login', `Account created on ${req.body.deviceName || 'a new device'}`);
  res.status(201).json({ token: sign(user.userId, deviceId), user: publicUser(user) });
}));

router.post('/login', h(async (req, res) => {
  const { email, password, deviceId } = req.body;
  if (!deviceId) return bad(res, 'Missing device id');
  const user = await User.findOne({ email: (email || '').toLowerCase() });
  if (!user || !(await bcrypt.compare(password || '', user.passwordHash))) return bad(res, 'Incorrect email or password', 401);
  await registerDevice(user.userId, req.body);
  await logActivity(user.userId, deviceId, 'login', `Signed in on ${req.body.deviceName || 'a device'}`);
  res.json({ token: sign(user.userId, deviceId), user: publicUser(user) });
}));

router.get('/me', requireAuth, h(async (req, res) => {
  const user = await User.findOne({ userId: req.auth.userId });
  if (!user) return bad(res, 'User not found', 404);
  res.json({ user: publicUser(user) });
}));

export default router;
