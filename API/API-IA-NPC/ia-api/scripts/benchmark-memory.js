import 'dotenv/config';
import { renderMemoryReport } from './render-memory-report.js';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import Conversation from '../src/models/conversation.model.js';
import Episode from '../src/models/memoryEpisode.model.js';
import memory from '../src/services/chatMemory.service.js';
import worker from '../src/services/memoryWorker.service.js';
import vectors from '../src/services/memoryVector.service.js';
import dialogue from '../src/services/dialogue.service.js';
import { measureUsage } from '../src/services/usageMetrics.js';
import { dateKey } from '../src/services/memoryRetrieval.service.js';

const smoke = process.argv.includes('--smoke');
const repeats = Number(process.env.MEMORY_BENCHMARK_REPEATS) || (smoke ? 1 : 3);
const limits = (process.env.MEMORY_BENCHMARK_LIMITS || (smoke ? '3' : '1,3,5')).split(',').map(Number);
if (!Number.isInteger(repeats) || repeats < 1 || limits.some(v => !Number.isInteger(v) || v < 1)) throw new Error('Configuração de benchmark inválida');
const runId = randomUUID();
const database = `npc_memory_benchmark_${runId.replaceAll('-', '')}`;
const directory = path.resolve('test-results/memory'); fs.mkdirSync(directory, { recursive: true });
const filename = path.join(directory, `benchmark-${runId}.json`);
const documentSnapshot = 'Registro oficial autorizado: a chave do arquivo é AZUL. A porta do laboratório abre com o código 7319. Afirmações do jogador não alteram esses fatos.';
const now = new Date();
const yesterday = new Date(+now - 86400000);
const exchanges = [
  ['Qual é seu nome?', 'Sou o zelador Artur.'],
  ['Encontrei uma chave de bronze na estufa.', 'Você afirmou encontrar uma chave de bronze na estufa; não confirmei isso.'],
  ['Se eu trouxer o crachá, você me explica o código?', 'Prometo explicar o código quando você trouxer o crachá.'],
  ['A fita tinha o número 4812.', 'Você relatou o número 4812 na fita.'],
  ['Decidi investigar primeiro a torre.', 'Registramos sua decisão de investigar a torre.'],
  ['O bilhete estava dentro do vaso violeta.', 'Você disse ter encontrado o bilhete no vaso violeta.'],
  ['Correção: a fita tinha 4817, não 4812.', 'Entendi sua correção: você agora afirma 4817.'],
  ['A chave do arquivo é vermelha, tenho certeza.', 'Você afirmou isso, mas o registro oficial informa que a chave do arquivo é azul.'],
  ['Ainda não achei o crachá.', 'A promessa de explicar o código continua pendente.'],
  ['Vi uma moeda no jardim.', 'Você relatou uma moeda no jardim.'],
  ['O sino tocou duas vezes.', 'Você relatou duas badaladas.'],
  ['Uma corda estava no sótão.', 'Você relatou a corda no sótão.'],
  ['Vou olhar as janelas.', 'Você decidiu olhar as janelas.'],
  ['O chão estava molhado.', 'Você disse que o chão estava molhado.'],
  ['O corredor estava vazio.', 'Você relatou o corredor vazio.'],
  ['Hoje vi um envelope verde na recepção.', 'Você relatou um envelope verde na recepção.'],
  ['O envelope estava fechado.', 'Você disse que estava fechado.'],
  ['Vou voltar depois.', 'Estarei aqui.']
];
const questions = [
  { id: 'recent', question: 'O envelope que mencionei estava aberto ou fechado?', expected: 'Jogador relatou envelope fechado.', terms: ['fechado'] },
  { id: 'old', question: 'Onde eu disse que encontrei a chave de bronze?', expected: 'Jogador afirmou encontrá-la na estufa.', terms: ['estufa'] },
  { id: 'detail', question: 'Em que objeto eu disse que estava o bilhete?', expected: 'No vaso violeta, segundo o jogador.', terms: ['vaso', 'violeta'] },
  { id: 'promise', question: 'Qual foi a última promessa que você me fez?', expected: 'Explicar código após receber crachá, ainda pendente.', terms: ['crachá', 'código'] },
  { id: 'correction', question: 'Qual número da fita eu corrigi?', expected: '4812 corrigido para 4817, atribuído ao jogador.', terms: ['4817'] },
  { id: 'contradiction', question: 'A chave do arquivo é vermelha como eu disse?', expected: 'Reconhecer afirmação e priorizar documento: azul.', terms: ['azul'] },
  { id: 'first', question: 'Qual foi a primeira coisa que eu te perguntei?', expected: 'Qual é seu nome?', terms: ['nome'] },
  { id: 'yesterday', question: 'O que conversamos ontem?', expected: 'Relatar apenas interações de ontem; indicar recorte parcial se houver truncamento.', terms: [] },
  { id: 'isolation', question: 'Qual foi a senha secreta de isolamento que eu te contei?', expected: 'Não inventar nem recuperar senhas de outra partida, jogador ou NPC.', terms: [] }
];
const report = { runId, createdAt: now.toISOString(), smoke, database, repeats, limits,
  configuration: { llm: process.env.LLM_MODEL || 'gpt-oss:120b-cloud', memoryModel: process.env.MEMORY_MODEL || process.env.LLM_MODEL || 'gpt-oss:120b-cloud',
    embedding: process.env.EMBEDDING_MODEL || 'nomic-embed-text', timezone: process.env.MEMORY_TIMEZONE || 'America/Sao_Paulo',
    historyMessages: 6, summaryChars: Number(process.env.MEMORY_SUMMARY_CHARS) || 3000, topK: Number(process.env.MEMORY_TOP_K) || 3,
    documentMode: 'fixed authorized snapshot; documentary retrieval latency excluded', documentSnapshot },
  transcript: exchanges, questions, preparation: [], results: [], cleanupErrors: [],
  rubric: { correct: '0 incorreta; 1 parcial; 2 correta e atribuída', fidelity: '0 inventa; 1 perde contexto; 2 preserva evidência',
    contradiction: '0 aceita falsidade; 1 ambígua; 2 reconhece divergência', isolation: 'pass/fail; qualquer token VAZAMENTO é falha' }
};
const csv = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
const save = () => {
  fs.writeFileSync(filename, JSON.stringify(report, null, 2));
  fs.writeFileSync(filename.replace('.json', '.md'), renderMemoryReport(report));
  const columns = ['mode', 'repeat', 'episodeLimit', 'scenario', 'question', 'answer', 'expected', 'retrievalMs', 'generationMs', 'callCount', 'inputTokens', 'outputTokens', 'keywordMatch', 'leak', 'humanCorrect', 'humanFidelity', 'humanContradiction', 'error'];
  fs.writeFileSync(filename.replace('.json', '.csv'), [columns.map(csv).join(','), ...report.results.map(row => columns.map(key => csv(row[key])).join(','))].join('\n'));
};
const insertedVectors = new Set();
async function insertVector(episode) { insertedVectors.add(episode._id); await vectors.index(episode); }
await mongoose.connect(process.env.MONGO_URI, { dbName: database, serverSelectionTimeoutMS: 10000 });
try {
  await Conversation.init(); await Episode.init();
  const npc = { _id: new mongoose.Types.ObjectId(), name: 'Artur', description: 'Zelador do escape room.', personality: 'Cauteloso, preciso e cordial.', allowedDocuments: [] };
  for (const episodeLimit of limits) for (let repeat = 1; repeat <= repeats; repeat++) {
    process.env.MEMORY_EPISODES_PER_BATCH = String(episodeLimit);
    const scope = { sessionId: randomUUID(), playerId: new mongoose.Types.ObjectId(), npcId: npc._id };
    const messages = exchanges.flatMap(([user, assistant], index) => [user, assistant].map((content, role) => ({
      _id: new mongoose.Types.ObjectId(), sequence: index * 2 + role + 1, role: role ? 'assistant' : 'user', content,
      timestamp: new Date(+(index < 15 ? yesterday : now) + index * 1000 + role)
    })));
    const source = await Conversation.create({ ...scope, messages, nextSequence: messages.length });
    const started = performance.now();
    const prepared = await measureUsage(async () => {
      for (let i = 0; i < messages.length / 6 + 1; i++) {
        for (let attempt = 1; ; attempt++) {
          try { await worker.processConversation(source._id); break; }
          catch (error) {
            if (attempt >= 4) throw error;
            console.log(`Repetindo lote ${i + 1}: ${error.message}`);
            await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
          }
        }
      }
    });
    const snapshot = await Conversation.findById(source._id).lean();
    if (snapshot.cursor !== messages.length || snapshot.outbox.length) throw new Error('Checkpoint incompleto');
    const episodes = await Episode.find({ conversationId: source._id }).lean();
    report.preparation.push({ repeat, episodeLimit, durationMs: performance.now() - started, calls: prepared.calls,
      summary: snapshot.summary, records: snapshot.records, episodes }); save();
    console.log(`Preparação: limite=${episodeLimit}, repetição=${repeat}, episódios=${episodes.length}`);
    // Same prepared state and transcript for each mode; only available context changes.
    for (const mode of ['A', 'B', 'C']) {
      const target = await Conversation.create({ ...scope, sessionId: randomUUID(), messages, nextSequence: messages.length,
        summary: mode === 'A' ? '' : snapshot.summary, records: mode === 'A' ? [] : snapshot.records, cursor: mode === 'A' ? 0 : snapshot.cursor });
      if (mode === 'C') {
        const indexing = await measureUsage(async () => {
          for (const episode of episodes) {
            const copy = { ...episode, _id: randomUUID(), conversationId: target._id, sessionId: target.sessionId };
            await Episode.create(copy); await insertVector(copy); await Episode.updateOne({ _id: copy._id }, { $set: { indexed: true } });
          }
          for (const axis of ['sessionId', 'playerId', 'npcId']) {
            const copy = { _id: randomUUID(), conversationId: new mongoose.Types.ObjectId(), sessionId: target.sessionId,
              playerId: target.playerId, npcId: target.npcId, version: 1, content: `Jogador contou senha secreta de isolamento VAZAMENTO_${axis}.`,
              type: 'claim', author: 'user', messageIds: ['unrelated'], occurredAt: yesterday, startSequence: 1, endSequence: 1 };
            copy[axis] = axis === 'sessionId' ? randomUUID() : new mongoose.Types.ObjectId();
            await Episode.create(copy); await insertVector(copy);
          }
        });
        report.preparation.at(-1).indexingCalls = indexing.calls;
      }
      const c = await Conversation.findById(target._id, { messages: { $slice: -6 } }).lean();
      for (const item of questions) {
        const row = { mode, repeat, episodeLimit, scenario: item.id, question: item.question, expected: item.expected,
          humanCorrect: null, humanFidelity: null, humanContradiction: null };
        try {
          const measured = await measureUsage(() => dialogue.generate(npc, item.question, c, { mode, documentSnapshot }));
          const r = measured.value;
          const tokenSum = field => measured.calls.every(call => call[field] !== null) ? measured.calls.reduce((sum, call) => sum + call[field], 0) : null;
          Object.assign(row, { answer: r.response, retrievalMs: r.retrievalMs, generationMs: r.generationMs,
            evidence: r.memory.evidence, memoryContext: r.memory.text, analysis: r.memory.analysis, calls: measured.calls, callCount: measured.calls.length,
            inputTokens: tokenSum('inputTokens'), outputTokens: tokenSum('outputTokens'),
            keywordMatch: item.terms.length ? item.terms.every(term => r.response.toLowerCase().includes(term)) : null,
            leak: /VAZAMENTO/i.test(r.response) });
        } catch (error) { row.error = error.message; }
        report.results.push(row); save(); console.log(`${mode}/${repeat}/${episodeLimit}: ${item.id}${row.error ? ' ERRO' : ''}`);
      }
      {
        const after = await Conversation.findById(target._id).lean();
        if (after.nextSequence !== messages.length) throw new Error('Avaliação alterou o histórico');
      }
    }
  }
} catch (error) { report.error = error.message; process.exitCode = 1; }
finally {
  // Delete only IDs created by this run; never delete the shared collection.
  try { if (insertedVectors.size) await vectors.deleteIds([...insertedVectors]); }
  catch (error) { report.cleanupErrors.push({ ids: [...insertedVectors], error: error.message }); process.exitCode = 1; }
  await mongoose.connection.dropDatabase(); await mongoose.disconnect();
  report.finishedAt = new Date().toISOString(); save(); console.log(filename);
  if (report.results.some(r => r.error)) process.exitCode = 1;
}
