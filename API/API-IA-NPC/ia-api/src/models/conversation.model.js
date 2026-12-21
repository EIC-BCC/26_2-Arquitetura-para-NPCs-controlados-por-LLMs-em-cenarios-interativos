import mongoose from 'mongoose';
const messageSchema = new mongoose.Schema({
  role: { type: String, enum: ['user', 'assistant', 'system'], required: true },
  content: { type: String, required: true }, timestamp: { type: Date, default: Date.now }, sequence: Number
});
const schema = new mongoose.Schema({
  playerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Player', required: true },
  npcId: { type: mongoose.Schema.Types.ObjectId, ref: 'Npc', required: true },
  sessionId: String, version: { type: Number, default: 1 },
  nextSequence: { type: Number, default: 0 }, messages: [messageSchema],
  summary: { type: String, default: '' }, records: { type: [mongoose.Schema.Types.Mixed], default: [] },
  cursor: { type: Number, default: 0 }, cursorMessageId: String,
  outbox: { type: [mongoose.Schema.Types.Mixed], default: [] },
  chatLease: mongoose.Schema.Types.Mixed, memoryLease: mongoose.Schema.Types.Mixed,
  memoryUpdatedAt: Date, retryAt: Date, attempts: { type: Number, default: 0 }, memoryError: String,
  cleanupCheckedAt: Date, cleanupRevision: { type: Number, default: 0 }, cleanupPending: { type: Boolean, default: false }
}, { timestamps: true });
schema.index({ sessionId: 1, playerId: 1, npcId: 1 }, {
  unique: true, partialFilterExpression: { sessionId: { $type: 'string' } }
});
export default mongoose.model('Conversation', schema);
