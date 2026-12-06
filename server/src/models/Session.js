import mongoose from 'mongoose';
import { randomUUID } from 'crypto';

const schema = new mongoose.Schema(
  {
    sessionId: { type: String, default: () => randomUUID() },
    userId: { type: String, required: true, index: true },
    deviceId: { type: String, required: true },
    lastActive: { type: Date, default: Date.now },
    status: { type: String, enum: ['active', 'offline', 'revoked'], default: 'active' },
  },
  { timestamps: true }
);
schema.index({ userId: 1, deviceId: 1 }, { unique: true });
export const Session = mongoose.model('Session', schema);
