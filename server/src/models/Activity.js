import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  deviceId: String,
  cid: String, // client generated id (offline logs are uploaded later, this de-duplicates them)
  type: { type: String, required: true },
  level: { type: String, enum: ['info', 'warn', 'error'], default: 'info' },
  message: { type: String, required: true },
  ref: String,
  createdAt: { type: Date, default: Date.now },
});
schema.index({ userId: 1, cid: 1 }, { unique: true, partialFilterExpression: { cid: { $type: 'string' } } });
export const Activity = mongoose.model('Activity', schema);
