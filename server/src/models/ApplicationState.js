import mongoose from 'mongoose';
const { Mixed } = mongoose.Schema.Types;

const schema = new mongoose.Schema(
  {
    stateId: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    sessionId: String,
    name: { type: String, default: 'Untitled session' },
    uiState: { type: Mixed, default: {} },
    formData: { type: Mixed, default: {} },
    selectedComponents: { type: [String], default: [] },
    workflowStage: { type: Number, default: 0 },
    scrollPosition: { type: Number, default: 0 },
    deviceId: String,
    version: { type: Number, default: 0 },
  },
  { timestamps: true, minimize: false }
);
schema.index({ userId: 1, stateId: 1 }, { unique: true });
export const ApplicationState = mongoose.model('ApplicationState', schema);
