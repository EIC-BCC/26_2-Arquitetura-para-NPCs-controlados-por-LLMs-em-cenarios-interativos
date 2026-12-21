import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import Conversation from '../models/conversation.model.js';
import Episode from '../models/memoryEpisode.model.js';
import { positive, conflict, batchSize } from './memoryConfig.js';
export const scopeOf = (playerId, npcId, sessionId) => {
  if (!sessionId) throw new Error('sessionId obrigatório');
  return { playerId, npcId, sessionId };
};
export const leaseFilter = (c, field, owner) => ({
  _id: c._id, version: c.version, [`${field}.owner`]: owner, [`${field}.expiresAt`]: { $gt: new Date() }
});
class ChatMemoryService {
  async ensure(scope) {
    try { await Conversation.updateOne(scope, { $setOnInsert: scope }, { upsert: true }); }
    catch (error) { if (error.code !== 11000) throw error; }
  }
  async acquire(scope, field = 'chatLease') {
    const owner = randomUUID();
    const now = new Date();
    const conversation = await Conversation.findOneAndUpdate({ ...scope,
      $or: [{ [`${field}.expiresAt`]: { $lte: now } }, { [field]: null }]
    }, { $set: { [field]: { owner, expiresAt: new Date(+now + positive('MEMORY_LEASE_MS', 60000)) } } },
    { returnDocument: 'after', projection: { messages: { $slice: -6 } } }).lean();
    if (!conversation) throw conflict('CONVERSATION_BUSY');
    return { conversation, owner, field };
  }
  async withLease(scope, field, fn) {
    const lease = await this.acquire(scope, field);
    let lost = false;
    let renewing = false;
    const controller = new AbortController();
    const timer = setInterval(async () => {
      if (renewing || lost) return;
      renewing = true;
      try {
        const result = await Conversation.updateOne(leaseFilter(lease.conversation, field, lease.owner), {
          $set: { [`${field}.expiresAt`]: new Date(Date.now() + positive('MEMORY_LEASE_MS', 60000)) }
        });
        if (!result.matchedCount) { lost = true; controller.abort(); }
      } catch { lost = true; controller.abort(); }
      finally { renewing = false; }
    }, Math.min(positive('MEMORY_LEASE_RENEW_MS', 15000), positive('MEMORY_LEASE_MS', 60000) / 3));
    timer.unref();
    const timeout = setTimeout(() => { lost = true; controller.abort(); }, positive('CHAT_TIMEOUT_MS', 180000));
    try {
      const aborted = new Promise((_, reject) => controller.signal.addEventListener('abort', () => reject(conflict()), { once: true }));
      return await Promise.race([fn({ ...lease, signal: controller.signal, check: () => { if (lost) throw conflict(); } }), aborted]);
    } catch (error) { if (lost) throw conflict(); throw error; }
    finally {
      clearInterval(timer); clearTimeout(timeout);
      await Conversation.updateOne({ _id: lease.conversation._id, [`${field}.owner`]: lease.owner },
        { $unset: { [field]: '' } }).catch(error => console.error('Liberação da reserva:', error.message));
    }
  }
  async getRecentHistory(playerId, npcId, sessionId, limit = 6) {
    const c = await Conversation.findOne(scopeOf(playerId, npcId, sessionId), { messages: { $slice: -limit } }).lean();
    return c?.messages || [];
  }
  formatHistoryForPrompt(messages) {
    return messages.map(m => `${m.role === 'user' ? 'Jogador' : 'NPC'}: ${m.content}`).join('\n');
  }
  async saveConversationExchange(lease, playerContent, npcContent) {
    lease.check();
    const c = lease.conversation;
    const messages = [playerContent, npcContent].map((content, index) => ({
      _id: new mongoose.Types.ObjectId(), role: index ? 'assistant' : 'user', content,
      sequence: c.nextSequence + index + 1, timestamp: new Date()
    }));
    const result = await Conversation.updateOne({ ...leaseFilter(c, lease.field, lease.owner), nextSequence: c.nextSequence }, {
      $push: { messages: { $each: messages } }, $inc: { nextSequence: 2 }
    });
    if (!result.matchedCount) throw conflict();
  }
  async clearHistory(playerId, npcId, sessionId) {
    await Conversation.updateOne(scopeOf(playerId, npcId, sessionId), {
      $inc: { version: 1, cleanupRevision: 1 },
      $set: { messages: [], summary: '', records: [], cursor: 0, nextSequence: 0,
        outbox: [], cleanupPending: true, attempts: 0 },
      $unset: { chatLease: '', memoryLease: '', cursorMessageId: '', retryAt: '', memoryError: '', memoryUpdatedAt: '' }
    });
  }
  async getConversationStats(playerId, npcId, sessionId) {
    const c = await Conversation.findOne(scopeOf(playerId, npcId, sessionId)).select('-messages').lean();
    if (!c) return { messagesCount: 0, createdAt: null, updatedAt: null, memory: { state: 'idle' } };
    const filter = { conversationId: c._id, version: c.version };
    const [episodes, pendingIndex] = await Promise.all([Episode.countDocuments(filter), Episode.countDocuments({ ...filter, indexed: false })]);
    return { messagesCount: c.nextSequence, createdAt: c.createdAt, updatedAt: c.updatedAt,
      memory: { state: c.memoryError ? 'retry' : c.memoryLease ? 'processing' : c.nextSequence - c.cursor >= batchSize() || c.outbox.length ? 'pending' : pendingIndex ? 'indexing' : 'idle',
        updatedAt: c.memoryUpdatedAt || null, records: c.records.length, episodes, pendingIndex,
        pendingOutbox: c.outbox.length, cursor: c.cursor, version: c.version, cleanupPending: c.cleanupPending } };
  }
}
export default new ChatMemoryService();
