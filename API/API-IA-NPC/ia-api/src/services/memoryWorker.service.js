import Conversation from '../models/conversation.model.js';
import Episode from '../models/memoryEpisode.model.js';
import memory, { leaseFilter } from './chatMemory.service.js';
import ollama from './ollama.service.js';
import vectors from './memoryVector.service.js';
import { applyExtraction, extractionPrompt, extractionSchema } from './memoryExtraction.js';
import { batchSize, positive, retryDate, model, memoryMode, conflict } from './memoryConfig.js';
const due = () => ({ $or: [{ retryAt: null }, { retryAt: { $lte: new Date() } }] });
class MemoryWorker {
  async processConversation(id) {
    return memory.withLease({ _id: id }, 'memoryLease', async lease => {
      const c = lease.conversation;
      const guard = () => leaseFilter(c, lease.field, lease.owner);
      try {
        // Replay durable outbox before consuming another batch.
        for (const item of c.outbox) {
          await Episode.updateOne({ _id: item._id }, { $setOnInsert: item }, { upsert: true });
        }
        if (c.outbox.length) {
          const result = await Conversation.updateOne(guard(), { $set: { outbox: [], attempts: 0 }, $unset: { memoryError: '', retryAt: '' } });
          if (!result.matchedCount) {
            await Conversation.updateOne({ _id: id }, { $set: { cleanupPending: true }, $inc: { cleanupRevision: 1 } });
            throw conflict();
          }
        }
        const [row] = await Conversation.aggregate([
          { $match: { _id: c._id, version: c.version } },
          { $project: { messages: { $slice: [{ $filter: { input: '$messages', as: 'm', cond: { $gt: ['$$m.sequence', c.cursor] } } }, batchSize()] } } }
        ]);
        if (!row || row.messages.length < batchSize()) return;
        const output = await ollama.generateStructured(extractionPrompt(c, row.messages), extractionSchema(), {
          model: model(), attempts: 1, maxTokens: positive('MEMORY_MAX_TOKENS', 4096),
          timeout: positive('CHAT_TIMEOUT_MS', 180000), signal: lease.signal
        });
        const next = applyExtraction(c, row.messages, output);
        lease.check();
        const result = await Conversation.updateOne({ ...guard(), cursor: c.cursor }, { $set: {
          summary: next.summary, records: next.records, cursor: next.cursor, cursorMessageId: next.cursorMessageId,
          outbox: next.episodes, memoryUpdatedAt: new Date(), attempts: 0
        }, $unset: { memoryError: '', retryAt: '' } });
        if (!result.matchedCount) throw conflict();
      } catch (error) {
        await Conversation.updateOne(guard(), { $set: { memoryError: error.message, retryAt: retryDate(c.attempts) }, $inc: { attempts: 1 } });
        throw error;
      }
    });
  }
  async indexEpisode(episode) {
    const current = await Conversation.exists({ _id: episode.conversationId, version: episode.version });
    if (!current) {
      await Conversation.updateOne({ _id: episode.conversationId }, { $set: { cleanupPending: true }, $inc: { cleanupRevision: 1 } });
      return;
    }
    try {
      await vectors.index(episode);
      // A reset can occur during the remote request. Mark cleanup durably before discarding stale work.
      if (!await Conversation.exists({ _id: episode.conversationId, version: episode.version })) {
        await Conversation.updateOne({ _id: episode.conversationId }, { $set: { cleanupPending: true }, $inc: { cleanupRevision: 1 } });
        return;
      }
      await Episode.updateOne({ _id: episode._id }, { $set: { indexed: true, attempts: 0 }, $unset: { error: '', retryAt: '' } });
    } catch (error) {
      await Episode.updateOne({ _id: episode._id }, { $set: { error: error.message, retryAt: retryDate(episode.attempts) }, $inc: { attempts: 1 } });
    }
  }
  async cleanup(c) {
    try {
      await vectors.cleanup(c);
      await Episode.deleteMany({ conversationId: c._id, version: { $lt: c.version } });
      await Conversation.updateOne({ _id: c._id, version: c.version, cleanupRevision: c.cleanupRevision }, { $set: { cleanupPending: false, cleanupCheckedAt: new Date() } });
    } catch (error) {
      await Conversation.updateOne({ _id: c._id }, { $set: { cleanupPending: true }, $inc: { cleanupRevision: 1 } });
      throw error;
    }
  }
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      // Also sweep old versions: covers a crash after a late external write.
      const stale = await Episode.aggregate([
        { $lookup: { from: 'conversations', localField: 'conversationId', foreignField: '_id', as: 'conversation' } },
        { $unwind: '$conversation' }, { $match: { $expr: { $lt: ['$version', '$conversation.version'] } } },
        { $limit: 20 }, { $project: { conversationId: 1, version: 1 } }
      ]);
      for (const episode of stale) {
        await Conversation.updateOne({ _id: episode.conversationId, version: { $gt: episode.version } },
          { $set: { cleanupPending: true }, $inc: { cleanupRevision: 1 } });
      }
      const cleanups = await Conversation.find({ $or: [{ cleanupPending: true }, { version: { $gt: 1 }, cleanupCheckedAt: { $lt: new Date(Date.now() - 60000) } }] }).sort({ cleanupCheckedAt: 1 }).select('_id version cleanupRevision').limit(10).lean();
      for (const c of cleanups) await this.cleanup(c).catch(e => console.warn('Limpeza de memória pendente:', e.message));
      if (memoryMode() === 'A') return;
      const candidates = await Conversation.find({ sessionId: { $type: 'string' }, ...due(),
        $expr: { $or: [{ $gte: [{ $subtract: ['$nextSequence', '$cursor'] }, batchSize()] }, { $gt: [{ $size: { $ifNull: ['$outbox', []] } }, 0] }] }
      }).select('_id').sort({ memoryUpdatedAt: 1 }).limit(5).lean();
      for (const c of candidates) await this.processConversation(c._id).catch(e => {
        if (e.code !== 'CONVERSATION_BUSY') console.warn('Atualização de memória pendente:', e.message);
      });
      const episodes = await Episode.find({ indexed: false, ...due() }).sort({ createdAt: 1 }).limit(10).lean();
      for (const episode of episodes) await this.indexEpisode(episode);
    } finally { this.running = false; }
  }
  start() {
    if (this.timer) return;
    const run = () => this.tick().catch(e => console.error('Processador de memória:', e.message));
    run(); this.timer = setInterval(run, positive('MEMORY_POLL_MS', 5000)); this.timer.unref();
  }
  stop() { clearInterval(this.timer); this.timer = null; }
}
export default new MemoryWorker();
