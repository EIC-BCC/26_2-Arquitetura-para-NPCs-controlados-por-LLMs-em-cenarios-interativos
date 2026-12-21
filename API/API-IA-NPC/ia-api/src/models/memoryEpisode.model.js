import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  _id: String, conversationId: { type: mongoose.Schema.Types.ObjectId, required: true },
  sessionId: { type: String, required: true }, playerId: { type: mongoose.Schema.Types.ObjectId, required: true },
  npcId: { type: mongoose.Schema.Types.ObjectId, required: true }, version: { type: Number, required: true },
  content: String, type: String, author: String, messageIds: [String],
  startSequence: Number, endSequence: Number, occurredAt: Date,
  indexed: { type: Boolean, default: false }, attempts: { type: Number, default: 0 }, retryAt: Date, error: String
}, { timestamps: true });
schema.index({ conversationId: 1, version: 1, occurredAt: 1 });
schema.index({ indexed: 1, retryAt: 1 });
export default mongoose.model('MemoryEpisode', schema);
