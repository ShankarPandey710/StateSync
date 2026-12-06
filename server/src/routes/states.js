import { Router } from 'express';
import { ApplicationState } from '../models/ApplicationState.js';
import { StateHistory } from '../models/StateHistory.js';
import { Device } from '../models/Device.js';
import { Session } from '../models/Session.js';
import { Activity } from '../models/Activity.js';
import { applyPatch } from '../utils/diff.js';
import { serialize, fromDoc, toDoc, recordHistory, notify, logActivity } from '../services/stateService.js';
import { h } from '../utils/async.js';

const router = Router();
const TOP = new Set(['uiState', 'formData', 'selectedComponents', 'workflowStage', 'scrollPosition']);
const validPatch = (p) =>
  p && typeof p.set === 'object' && !Array.isArray(p.set) && Array.isArray(p.del) &&
  [...Object.keys(p.set), ...p.del].every((k) => typeof k === 'string' && TOP.has(k.split('.')[0]));

router.get('/', h(async (req, res) => {
  const docs = await ApplicationState.find({ userId: req.auth.userId }).sort({ updatedAt: -1 });
  res.json(docs.map(serialize));
}));

router.get('/:stateId', h(async (req, res) => {
  const doc = await ApplicationState.findOne({ userId: req.auth.userId, stateId: req.params.stateId });
  if (!doc) return res.status(404).json({ error: 'State not found' });
  res.json(serialize(doc));
}));

// Differential sync endpoint: the client sends only the changed fields plus the version it started from.
router.put('/:stateId', h(async (req, res) => {
  const { userId, deviceId } = req.auth;
  const { stateId } = req.params;
  const { baseVersion = 0, patch } = req.body;
  if (!validPatch(patch)) return res.status(400).json({ error: 'Invalid patch' });

  const conflict = async () => {
    const cur = await ApplicationState.findOne({ userId, stateId });
    return res.status(409).json({ error: 'Version conflict', server: serialize(cur) });
  };

  const existing = await ApplicationState.findOne({ userId, stateId });
  if (!existing && baseVersion !== 0) return res.status(404).json({ error: 'State not found' });
  if (existing && existing.version !== baseVersion) return conflict();

  const data = applyPatch(existing ? fromDoc(existing) : toDoc({}), patch);
  const session = await Session.findOne({ userId, deviceId }).lean();
  const update = {
    ...toDoc(data),
    name: String(data.formData?.title || '').slice(0, 120) || 'Untitled session',
    deviceId,
    sessionId: session?.sessionId,
    version: baseVersion + 1,
  };

  let saved;
  if (!existing) {
    try { saved = await ApplicationState.create({ stateId, userId, ...update }); }
    catch (e) { if (e.code === 11000) return conflict(); throw e; }
  } else {
    // atomic compare-and-set protects against two devices writing at the same moment
    saved = await ApplicationState.findOneAndUpdate({ userId, stateId, version: baseVersion }, { $set: update }, { new: true });
    if (!saved) return conflict();
  }

  await recordHistory({ doc: saved, previous: baseVersion, deviceId, reason: req.body.reason });
  await Promise.all([
    Device.updateOne({ userId, deviceId }, { $set: { lastSyncTime: new Date() } }),
    Session.updateOne({ userId, deviceId }, { $set: { lastActive: new Date() } }),
  ]);
  notify(req, 'state:updated', { stateId, version: saved.version, deviceId });

  const recent = await Activity.findOne({ userId, deviceId, type: 'state_synced', ref: stateId, createdAt: { $gt: new Date(Date.now() - 30000) } });
  if (!recent) await logActivity(userId, deviceId, 'state_synced', `Synchronized "${saved.name}" (v${saved.version})`, 'info', stateId);

  res.json({ stateId, version: saved.version, updatedAt: saved.updatedAt });
}));

router.delete('/:stateId', h(async (req, res) => {
  const { userId, deviceId } = req.auth;
  const doc = await ApplicationState.findOneAndDelete({ userId, stateId: req.params.stateId });
  if (!doc) return res.status(404).json({ error: 'State not found' });
  await StateHistory.deleteMany({ userId, stateId: doc.stateId });
  notify(req, 'state:deleted', { stateId: doc.stateId });
  await logActivity(userId, deviceId, 'state_deleted', `Deleted session "${doc.name}"`, 'warn', doc.stateId);
  res.json({ ok: true });
}));

export default router;
