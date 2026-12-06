import mongoose from 'mongoose';
import { randomUUID } from 'crypto';

const schema = new mongoose.Schema({
  historyId: { type: String, default: () => randomUUID() },
  stateId: { type: String, required: true },
  userId: { type: String, required: true },
  previousVersion: { type: Number, required: true },
  currentVersion: { type: Number, required: true },
  snapshot: { type: Buffer, required: true }, // gzip + AES-256-GCM
  size: { type: Number, default: 0 }, // content size, used by Smart Recovery
  deviceId: String,
  deviceName: String,
  reason: { type: String, enum: ['autosave', 'restore', 'conflict'], default: 'autosave' },
  restoredFrom: Number,
  timestamp: { type: Date, default: Date.now },
});
schema.index({ userId: 1, stateId: 1, currentVersion: -1 });
export const StateHistory = mongoose.model('StateHistory', schema);
