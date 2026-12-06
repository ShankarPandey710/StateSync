import { randomUUID } from 'crypto';
import { StateHistory } from '../models/StateHistory.js';
import { Activity } from '../models/Activity.js';
import { Device } from '../models/Device.js';
import { flatten } from '../utils/diff.js';
import { pack } from '../utils/crypto.js';

const clone = (x) => JSON.parse(JSON.stringify(x ?? null));
const HISTORY_LIMIT = 100;

export const toDoc = (d) => ({
  uiState: d.uiState || {},
  formData: d.formData || {},
  selectedComponents: d.selectedComponents || [],
  workflowStage: Number(d.workflowStage) || 0,
  scrollPosition: Number(d.scrollPosition) || 0,
});

export const fromDoc = (doc) =>
  clone({
    uiState: doc.uiState || {},
    formData: doc.formData || {},
    selectedComponents: [...(doc.selectedComponents || [])],
    workflowStage: doc.workflowStage ?? 0,
    scrollPosition: doc.scrollPosition ?? 0,
  });

export const serialize = (doc) => ({
  stateId: doc.stateId,
  name: doc.name,
  version: doc.version,
  updatedAt: doc.updatedAt,
  deviceId: doc.deviceId,
  data: fromDoc(doc),
});

export const contentSize = (d) =>
  Object.values(flatten(d.formData || {})).reduce((n, v) => n + (typeof v === 'string' ? v.length : 0), 0) +
  (d.selectedComponents?.length || 0) * 10;

export async function recordHistory({ doc, previous, deviceId, reason = 'autosave', restoredFrom }) {
  const device = await Device.findOne({ userId: doc.userId, deviceId }).lean();
  const data = fromDoc(doc);
  await StateHistory.create({
    stateId: doc.stateId,
    userId: doc.userId,
    previousVersion: previous,
    currentVersion: doc.version,
    snapshot: pack({ name: doc.name, data }),
    size: contentSize(data),
    deviceId,
    deviceName: device?.deviceName,
    reason,
    restoredFrom,
  });
  const old = await StateHistory.find({ userId: doc.userId, stateId: doc.stateId })
    .sort({ currentVersion: -1 }).skip(HISTORY_LIMIT).select('_id').lean();
  if (old.length) await StateHistory.deleteMany({ _id: { $in: old.map((o) => o._id) } });
}

export const notify = (req, event, payload) => {
  const { userId, deviceId } = req.auth;
  // every device of the user except the sender (other tabs of the sender share IndexedDB)
  req.app.get('io').to(`user:${userId}`).except(`device:${userId}:${deviceId}`).emit(event, payload);
};

export const logActivity = (userId, deviceId, type, message, level = 'info', ref) =>
  Activity.create({ userId, deviceId, type, message, level, ref, cid: randomUUID() }).catch(() => {});
