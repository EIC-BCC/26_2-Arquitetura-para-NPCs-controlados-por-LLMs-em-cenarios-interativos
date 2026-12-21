import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { randomUUID, createHash } from 'node:crypto';
import express from 'express';
import chatRoutes from '../src/routes/chat.routes.js';
import Player from '../src/models/player.model.js';
import Token from '../src/models/accessToken.model.js';
import Npc from '../src/models/npc.model.js';
import '../src/models/document.model.js';
import dialogue from '../src/services/dialogue.service.js';
import { dateKey } from '../src/services/memoryRetrieval.service.js';
import Conversation from '../src/models/conversation.model.js';
import Episode from '../src/models/memoryEpisode.model.js';
import memory from '../src/services/chatMemory.service.js';
import worker from '../src/services/memoryWorker.service.js';
import retrieval from '../src/services/memoryRetrieval.service.js';
import ollama from '../src/services/ollama.service.js';
import vectors from '../src/services/memoryVector.service.js';

test('Mongo real: isolamento, reservas, outbox, falhas, tempo e limpeza', { skip: process.env.MEMORY_INTEGRATION !== '1' }, async t => {
  const dbName = `npc_memory_test_${randomUUID().replaceAll('-', '')}`;
  await mongoose.connect(process.env.MONGO_URI, { dbName, serverSelectionTimeoutMS: 10000 });
  await Conversation.init(); await Episode.init();
  const scope = { sessionId: randomUUID(), playerId: new mongoose.Types.ObjectId(), npcId: new mongoose.Types.ObjectId() };
  const original = ollama.generateStructured; const index = vectors.index; const cleanup = vectors.cleanup;
  try {
    await memory.ensure(scope);
    await t.test('unique scope and legacy separation', async () => {
      await Promise.all(Array.from({ length: 5 }, () => memory.ensure(scope)));
      await Conversation.create({ playerId: scope.playerId, npcId: scope.npcId });
      assert.equal(await Conversation.countDocuments(scope), 1);
      for (const key of ['sessionId', 'playerId', 'npcId']) {
        const other = { ...scope, [key]: key === 'sessionId' ? randomUUID() : new mongoose.Types.ObjectId() };
        await memory.ensure(other); assert.deepEqual(await memory.getRecentHistory(other.playerId, other.npcId, other.sessionId), []);
      }
    });
    await t.test('busy, timeout fencing and release', async () => {
      const lease = await memory.acquire(scope);
      await assert.rejects(memory.acquire(scope), e => e.code === 'CONVERSATION_BUSY');
      await Conversation.updateOne(scope, { $set: { 'chatLease.expiresAt': new Date(0) } });
      const newer = await memory.acquire(scope);
      await assert.rejects(memory.saveConversationExchange({ ...lease, check() {} }, 'old', 'old'), e => e.code === 'CONVERSATION_CHANGED');
      await memory.saveConversationExchange({ ...newer, check() {} }, 'Primeira pergunta: chave?', 'NPC prometeu uma pista.');
      await Conversation.updateOne(scope, { $unset: { chatLease: '' } });
      await assert.rejects(memory.withLease(scope, 'chatLease', async () => { throw new Error('failed'); }), /failed/);
      assert.equal((await Conversation.findOne(scope)).chatLease, undefined);
    });
    await t.test('heartbeat renews and deadline rejects late write', async () => {
      const old = { lease: process.env.MEMORY_LEASE_MS, renew: process.env.MEMORY_LEASE_RENEW_MS, timeout: process.env.CHAT_TIMEOUT_MS };
      try {
        process.env.MEMORY_LEASE_MS = '180'; process.env.MEMORY_LEASE_RENEW_MS = '30';
        await memory.withLease(scope, 'chatLease', async lease => {
          const initial = +new Date(lease.conversation.chatLease.expiresAt);
          await new Promise(resolve => setTimeout(resolve, 250));
          const renewed = await Conversation.findOne(scope).lean();
          assert.ok(+new Date(renewed.chatLease.expiresAt) > initial);
          await assert.rejects(memory.acquire(scope), e => e.code === 'CONVERSATION_BUSY');
        });
        process.env.CHAT_TIMEOUT_MS = '30';
        let late;
        await assert.rejects(memory.withLease(scope, 'chatLease', async lease => {
          late = lease;
          await new Promise(resolve => setTimeout(resolve, 100));
        }), e => e.code === 'CONVERSATION_CHANGED');
        await assert.rejects(memory.saveConversationExchange(late, 'late', 'late'), e => e.code === 'CONVERSATION_CHANGED');
      } finally {
        for (const [key, value] of Object.entries({ MEMORY_LEASE_MS: old.lease, MEMORY_LEASE_RENEW_MS: old.renew, CHAT_TIMEOUT_MS: old.timeout })) {
          if (value === undefined) delete process.env[key]; else process.env[key] = value;
        }
      }
    });
    for (let i = 0; i < 2; i++) await memory.withLease(scope, 'chatLease', lease => memory.saveConversationExchange(lease, `pergunta ${i}`, `resposta ${i}`));
    const c = await Conversation.findOne(scope).lean();
    let llmCalls = 0;
    ollama.generateStructured = async () => {
      llmCalls++;
      return { summary: 'Jogador perguntou sobre a chave.', operations: [{ action: 'create', targetId: '', type: 'promise', author: 'assistant', content: 'NPC prometeu uma pista', messageIds: [String(c.messages[1]._id)] }],
        episodes: [{ type: 'claim', author: 'user', content: 'Jogador perguntou pela chave', messageIds: [String(c.messages[0]._id)] }] };
    };
    await t.test('checkpoint and outbox recover without duplicate summarization', async () => {
      await worker.processConversation(c._id);
      let saved = await Conversation.findById(c._id).lean(); assert.equal(saved.cursor, 6); assert.equal(saved.outbox.length, 1);
      await worker.processConversation(c._id); await worker.processConversation(c._id);
      assert.equal(llmCalls, 1); assert.equal(await Episode.countDocuments(), 1);
      saved = await Conversation.findById(c._id).lean(); assert.equal(saved.outbox.length, 0);
    });
    await t.test('index failure retry and recovery', async () => {
      vectors.index = async () => { throw new Error('offline'); };
      await worker.indexEpisode(await Episode.findOne().lean());
      assert.equal((await Episode.findOne()).indexed, false);
      vectors.index = async () => {};
      await worker.indexEpisode(await Episode.findOne().lean()); assert.equal((await Episode.findOne()).indexed, true);
    });
    await t.test('temporal first last promise and partial day', async () => {
      const current = await Conversation.findById(c._id).lean();
      assert.match((await retrieval.temporal(current, { intent: 'first_question' })).messages[0].content, /Primeira/);
      assert.equal((await retrieval.temporal(current, { intent: 'last_question' })).messages[0].content, 'pergunta 1');
      assert.equal((await retrieval.temporal(current, { intent: 'last_promise' })).records.length, 1);
    });
    await t.test('semantic validates Mongo scope and omits recent duplicates', async () => {
      const search = vectors.search; const analyze = retrieval.analyze;
      try {
        const current = await Conversation.findById(c._id, { messages: { $slice: -2 } }).lean();
        const episode = await Episode.findOne().lean();
        const unrelated = { ...episode, _id: randomUUID(), sessionId: randomUUID() };
        await Episode.create(unrelated);
        vectors.search = async () => [{ id: unrelated._id }, { id: episode._id }, { id: 'invented' }];
        retrieval.analyze = async () => ({ query: 'chave', intent: 'semantic', date: '' });
        const recovered = await retrieval.retrieve(current, 'chave', 'C');
        assert.deepEqual(recovered.evidence.map(e => e._id), [episode._id]);
        const full = await Conversation.findById(c._id).lean();
        assert.equal((await retrieval.retrieve(full, 'chave', 'C')).evidence.length, 0);
        vectors.search = async () => { throw new Error('offline'); };
        assert.match((await retrieval.retrieve(current, 'chave', 'C')).text, /Jogador/);
        await Episode.deleteOne({ _id: unrelated._id });
      } finally { vectors.search = search; retrieval.analyze = analyze; }
    });
    await t.test('Qdrant real applies all filters and deletes only old versions', async () => {
      const embed = ollama.generateEmbedding;
      const ids = [];
      const vectorScope = { ...c, _id: new mongoose.Types.ObjectId(), sessionId: randomUUID(), playerId: new mongoose.Types.ObjectId(), npcId: new mongoose.Types.ObjectId() };
      try {
        ollama.generateEmbedding = async () => [1, ...Array(767).fill(0)];
        for (const axis of ['valid', 'sessionId', 'playerId', 'npcId', 'version']) {
          const item = { _id: randomUUID(), conversationId: vectorScope._id, sessionId: vectorScope.sessionId,
            playerId: vectorScope.playerId, npcId: vectorScope.npcId, version: 1, content: 'teste', type: 'claim', author: 'user', messageIds: ['x'] };
          if (axis !== 'valid') item[axis] = axis === 'version' ? 2 : axis === 'sessionId' ? randomUUID() : new mongoose.Types.ObjectId();
          ids.push(item._id); await index.call(vectors, item);
        }
        assert.deepEqual((await vectors.search('teste', vectorScope, 10)).map(h => h.id), [ids[0]]);
        await cleanup.call(vectors, { ...vectorScope, version: 2 });
        assert.equal((await vectors.search('teste', vectorScope, 10)).length, 0);
        assert.deepEqual((await vectors.search('teste', { ...vectorScope, version: 2 }, 10)).map(h => h.id), [ids[4]]);
      } finally { ollama.generateEmbedding = embed; await vectors.deleteIds(ids); }
    });
    await t.test('invalid generation preserves checkpoint', async () => {
      for (let i = 0; i < 3; i++) await memory.withLease(scope, 'chatLease', lease => memory.saveConversationExchange(lease, 'nova', 'nova'));
      ollama.generateStructured = async () => { throw new Error('invalid'); };
      await assert.rejects(worker.processConversation(c._id), /invalid/);
      const saved = await Conversation.findById(c._id); assert.equal(saved.cursor, 6); assert.ok(saved.retryAt);
    });
    await t.test('temporal day marks partial coverage and preserves order', async () => {
      await memory.withLease(scope, 'chatLease', lease => memory.saveConversationExchange(lease, 'mais', 'mais'));
      const current = await Conversation.findById(c._id).lean();
      const day = dateKey(current.messages[0].timestamp);
      const result = await retrieval.temporal(current, { intent: 'date', date: day });
      assert.equal(result.partial, true); assert.equal(result.messages.length, 12);
      assert.deepEqual(result.messages.map(m => m.sequence), Array.from({ length: 12 }, (_, i) => i + 1));
    });
    await t.test('late indexing after cleanup reopens durable deletion', async () => {
      const resetScope = { ...scope, sessionId: randomUUID() };
      await memory.ensure(resetScope);
      const resetC = await Conversation.findOne(resetScope).lean();
      const item = await Episode.create({ _id: randomUUID(), conversationId: resetC._id, ...resetScope, version: 1, content: 'antigo' });
      vectors.cleanup = async () => {};
      vectors.index = async () => {
        await memory.clearHistory(resetScope.playerId, resetScope.npcId, resetScope.sessionId);
        await worker.cleanup(await Conversation.findById(resetC._id).lean());
      };
      await worker.indexEpisode(item.toObject());
      assert.equal((await Conversation.findById(resetC._id)).cleanupPending, true);
      await worker.cleanup(await Conversation.findById(resetC._id).lean());
      assert.equal((await Conversation.findById(resetC._id)).cleanupPending, false);
    });
    await t.test('HTTP authentication, session contract, source format and busy response', async () => {
      const player = await Player.create({ name: 'Teste', email: `${randomUUID()}@example.test`, status: 'approved' });
      const token = randomUUID();
      await Token.create({ playerId: player._id, tokenHash: createHash('sha256').update(token).digest('hex'), scopes: ['chat'] });
      const npc = await Npc.create({ name: 'Artur', description: 'Teste', personality: 'Calmo' });
      const app = express(); app.use(express.json()); app.use('/chat', chatRoutes);
      const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
      const base = `http://127.0.0.1:${server.address().port}`;
      const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
      const sessionId = randomUUID(); const generate = dialogue.generate;
      try {
        dialogue.generate = async () => ({ response: 'Resposta', ragResult: { sources: [{ id: 'doc', title: 'Fonte' }] } });
        const post = body => fetch(`${base}/chat`, { method: 'POST', headers, body: JSON.stringify(body) });
        assert.equal((await post({ npcId: npc._id, message: 'Oi' })).status, 400);
        assert.equal((await fetch(`${base}/chat/${npc._id}/history?sessionId=${sessionId}`)).status, 401);
        const result = await post({ sessionId, npcId: npc._id, message: 'Oi', playerId: new mongoose.Types.ObjectId() });
        assert.equal(result.status, 200); assert.deepEqual((await result.json()).sources, [{ id: 'doc', title: 'Fonte' }]);
        const history = await fetch(`${base}/chat/${npc._id}/history?sessionId=${sessionId}`, { headers });
        assert.equal((await history.json()).messagesCount, 2);
        const newSession = await fetch(`${base}/chat/${npc._id}/history?sessionId=${randomUUID()}`, { headers });
        assert.equal((await newSession.json()).messagesCount, 0);
        const held = await memory.acquire({ sessionId, playerId: player._id, npcId: npc._id });
        const busy = await post({ sessionId, npcId: npc._id, message: 'Outra' });
        assert.equal(busy.status, 409); assert.equal((await busy.json()).code, 'CONVERSATION_BUSY');
        const clear = await fetch(`${base}/chat/${npc._id}/history?sessionId=${sessionId}`, { method: 'DELETE', headers });
        assert.equal(clear.status, 200);
        await assert.rejects(memory.saveConversationExchange({ ...held, check() {} }, 'late', 'late'));
      } finally { dialogue.generate = generate; await new Promise(resolve => server.close(resolve)); }
    });
    await t.test('clear invalidates in-flight chat and queued vectors even offline', async () => {
      const lease = await memory.acquire(scope);
      await memory.clearHistory(scope.playerId, scope.npcId, scope.sessionId);
      await assert.rejects(memory.saveConversationExchange({ ...lease, check() {} }, 'old', 'old'), e => e.code === 'CONVERSATION_CHANGED');
      let saved = await Conversation.findOne(scope).lean(); assert.equal(saved.version, 2); assert.equal(saved.summary, '');
      vectors.cleanup = async () => { throw new Error('offline'); };
      await assert.rejects(worker.cleanup(saved), /offline/);
      assert.equal((await Conversation.findOne(scope)).cleanupPending, true);
      vectors.cleanup = async () => {};
      saved = await Conversation.findOne(scope).lean(); await worker.cleanup(saved);
      assert.equal(await Episode.countDocuments(), 0); assert.equal((await Conversation.findOne(scope)).cleanupPending, false);
    });
  } finally {
    ollama.generateStructured = original; vectors.index = index; vectors.cleanup = cleanup;
    await mongoose.connection.dropDatabase(); await mongoose.disconnect();
  }
});
