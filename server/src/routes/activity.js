import { Router } from 'express';
import { Activity } from '../models/Activity.js';
import { h } from '../utils/async.js';

const router = Router();

router.get('/', h(async (req, res) => {
  const items = await Activity.find({ userId: req.auth.userId }).sort({ createdAt: -1 }).limit(300).lean();
  res.json(items.map((a) => ({ id: a.cid || String(a._id), type: a.type, level: a.level, message: a.message, ref: a.ref, deviceId: a.deviceId, createdAt: a.createdAt })));
}));

// Logs created while offline (recoveries, sync errors...) are uploaded here when connectivity returns.
router.post('/batch', h(async (req, res) => {
  const entries = Array.isArray(req.body.entries) ? req.body.entries.slice(0, 200) : [];
  if (entries.length) {
    await Activity.bulkWrite(entries.map((e) => ({
      updateOne: {
        filter: { userId: req.auth.userId, cid: String(e.id) },
        update: { $setOnInsert: {
          userId: req.auth.userId, deviceId: req.auth.deviceId, cid: String(e.id), type: String(e.type).slice(0, 40),
          level: ['info', 'warn', 'error'].includes(e.level) ? e.level : 'info', message: String(e.message).slice(0, 300),
          ref: e.ref, createdAt: new Date(e.createdAt),
        } },
        upsert: true,
      },
    })));
  }
  res.json({ ok: true });
}));

export default router;
