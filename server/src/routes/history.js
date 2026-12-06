import { Router } from 'express';
import { ApplicationState } from '../models/ApplicationState.js';
import { StateHistory } from '../models/StateHistory.js';
import { unpack } from '../utils/crypto.js';
import { toDoc, serialize, recordHistory, notify, logActivity } from '../services/stateService.js';
import { h } from '../utils/async.js';

const router = Router();

router.get('/:stateId', h(async (req, res) => {
  const items = await StateHistory.find({ userId: req.auth.userId, stateId: req.params.stateId })
    .select('-snapshot').sort({ currentVersion: -1 }).limit(100).lean();
  res.json(items.map((i) => ({
    version: i.currentVersion, previousVersion: i.previousVersion, timestamp: i.timestamp,
    deviceName: i.deviceName, deviceId: i.deviceId, reason: i.reason, size: i.size, restoredFrom: i.restoredFrom,
  })));
}));

// Smart Recovery Suggestions - explainable heuristics, no black box.
router.get('/:stateId/suggestions', h(async (req, res) => {
  const items = await StateHistory.find({ userId: req.auth.userId, stateId: req.params.stateId })
    .select('-snapshot').sort({ currentVersion: -1 }).limit(30).lean();
  const out = [];
  if (items.length < 2) return res.json(out);
  const latest = items[0];
  const peak = items.reduce((m, i) => (i.size > m.size ? i : m), items[0]);
  if (peak.currentVersion !== latest.currentVersion && peak.size > 20 && latest.size < peak.size * 0.5) {
    out.push({ version: peak.currentVersion, confidence: 'high',
      reason: `Content shrank by ${Math.round(100 - (latest.size / peak.size) * 100)}% since v${peak.currentVersion}. This looks like an accidental deletion.` });
  }
  const other = items.find((i) => i.deviceId !== latest.deviceId);
  if (other) out.push({ version: other.currentVersion, confidence: 'medium',
    reason: `Last version saved from a different device (${other.deviceName || 'unknown'}). Useful if the latest device overwrote your work.` });
  const stable = items.find((i) => Date.now() - new Date(i.timestamp) > 10 * 60 * 1000);
  if (stable) out.push({ version: stable.currentVersion, confidence: 'low',
    reason: 'Newest version that is more than 10 minutes old, from before your current editing burst.' });
  const seen = new Set();
  res.json(out.filter((s) => !seen.has(s.version) && seen.add(s.version)));
}));

router.get('/:stateId/:version', h(async (req, res) => {
  const item = await StateHistory.findOne({ userId: req.auth.userId, stateId: req.params.stateId, currentVersion: Number(req.params.version) });
  if (!item) return res.status(404).json({ error: 'Version not found' });
  const snap = unpack(item.snapshot);
  res.json({ version: item.currentVersion, timestamp: item.timestamp, name: snap.name, data: snap.data });
}));

router.post('/:stateId/restore', h(async (req, res) => {
  const { userId, deviceId } = req.auth;
  const { stateId } = req.params;
  const version = Number(req.body.version);
  const item = await StateHistory.findOne({ userId, stateId, currentVersion: version });
  const cur = await ApplicationState.findOne({ userId, stateId });
  if (!item || !cur) return res.status(404).json({ error: 'Version not found' });
  const snap = unpack(item.snapshot);
  const saved = await ApplicationState.findOneAndUpdate(
    { userId, stateId },
    { $set: { ...toDoc(snap.data), name: snap.name, deviceId, version: cur.version + 1 } },
    { new: true }
  );
  await recordHistory({ doc: saved, previous: cur.version, deviceId, reason: 'restore', restoredFrom: version });
  notify(req, 'state:updated', { stateId, version: saved.version, deviceId });
  await logActivity(userId, deviceId, 'restore', `Restored "${saved.name}" to version ${version}`, 'info', stateId);
  res.json(serialize(saved));
}));

export default router;
