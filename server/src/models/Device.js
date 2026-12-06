import mongoose from 'mongoose';

const schema = new mongoose.Schema(
  {
    deviceId: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    deviceName: { type: String, default: 'Unknown device' },
    platform: { type: String, default: '' },
    lastSyncTime: { type: Date, default: null },
    revoked: { type: Boolean, default: false },
  },
  { timestamps: true }
);
schema.index({ userId: 1, deviceId: 1 }, { unique: true });
export const Device = mongoose.model('Device', schema);
