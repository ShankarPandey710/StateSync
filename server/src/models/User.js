import mongoose from 'mongoose';
import { randomUUID } from 'crypto';

const schema = new mongoose.Schema(
  {
    userId: { type: String, default: () => randomUUID(), unique: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
  },
  { timestamps: true }
);
export const User = mongoose.model('User', schema);
