import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import Player from '../src/models/player.model.js';
import AccessToken from '../src/models/accessToken.model.js';

const sessionId = uuidv4();
const ROOT = process.cwd();
const BASE_URL = process.env.BENCHMARK_BASE_URL || 'http://localhost:3000';
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/ia-api';
const RESULT_DIR = path.join(ROOT, 'test-results', 'contextual-rag');
const LATEST_PATH = path.join(RESULT_DIR, 'benchmark-latest.json');
const report = JSON.parse(fs.readFileSync(LATEST_PATH, 'utf8'));
const RUN_PATH = path.join(RESULT_DIR, `benchmark-${report.runId}.json`);
const CHAT_CSV = path.join(RESULT_DIR, 'benchmark-chats-latest.csv');
const API_LOG = path.join(RESULT_DIR, `api-chat-resume-${report.runId}.log`);
const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

const writeReport = () => {
  const serialized = `${JSON.stringify(report, null, 2)}\n`;
  fs.writeFileSync(LATEST_PATH, serialized, 'utf8');
  fs.writeFileSync(RUN_PATH, serialized, 'utf8');
  const columns = ['npc', 'npcId', 'question', 'status', 'durationMs', 'files', 'sources', 'secretSourceExcluded', 'error'];
  const escape = value => {
    const text = value === undefined || value === null
      ? ''
      : typeof value === 'object' ? JSON.stringify(value) : String(value);
    return `"${text.replaceAll('"', '""')}"`;
  };
  const rows = report.chats.map(chat => columns.map(column => escape(
    column === 'files' ? chat.npcFiles : chat[column]
  )).join(','));
  fs.writeFileSync(CHAT_CSV, `${[columns.map(escape).join(','), ...rows].join('\n')}\n`, 'utf8');
};

const requestJson = async (urlPath, options = {}) => {
  const started = performance.now();
  const response = await fetch(`${BASE_URL}${urlPath}`, options);
  const text = await response.text();
  let body;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  const durationMs = Number((performance.now() - started).toFixed(2));
  if (!response.ok) {
    const error = new Error(`${options.method || 'GET'} ${urlPath} retornou HTTP ${response.status}: ${text}`);
    error.status = response.status;
    error.durationMs = durationMs;
    throw error;
  }
  return { body, status: response.status, durationMs };
};

const jsonOptions = (method, token, body) => ({
  method,
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`
  },
  body: JSON.stringify(body)
});

const healthy = async () => {
  try { return (await fetch(`${BASE_URL}/health`)).ok; } catch { return false; }
};

const startApi = async () => {
  if (await healthy()) return null;
  const log = fs.createWriteStream(API_LOG, { flags: 'w' });
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      LLM_MODEL: 'gpt-oss:120b-cloud',
      QUERY_ANALYZER_MODEL: 'gpt-oss:120b-cloud',
      RERANKER_MODEL: 'gpt-oss:120b-cloud',
      QUERY_ANALYZER_MAX_TOKENS: '512',
      RERANKER_MAX_TOKENS: '2048',
      OLLAMA_STRUCTURED_MAX_TOKENS: '2048',
      OLLAMA_STRUCTURED_TIMEOUT_MS: '300000',
      OLLAMA_RESPONSE_MAX_TOKENS: '512',
      RAG_AI_MAX_RETRIES: '2',
      RAG_RERANK_CANDIDATES: '20'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout.pipe(log);
  child.stderr.pipe(log);
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (await healthy()) return { child, log };
    await sleep(500);
  }
  throw new Error('API não iniciou em 30 segundos');
};

const createPlayerToken = async () => {
  await mongoose.connect(MONGO_URI);
  const resumeId = `${report.runId}-${Date.now()}`;
  const player = await Player.create({
    name: `Player Chat Resume ${resumeId}`,
    email: `chat-resume-${resumeId.toLowerCase()}@local.test`,
    status: 'approved'
  });
  const token = uuidv4();
  await AccessToken.create({
    playerId: player._id,
    tokenHash: crypto.createHash('sha256').update(token).digest('hex'),
    scopes: ['chat'],
    active: true
  });
  await mongoose.disconnect();
  return { playerId: player._id.toString(), token };
};

const main = async () => {
  let api = null;
  const started = Date.now();
  try {
    const player = await createPlayerToken();
    api = await startApi();
    report.chatResume = {
      startedAt: new Date(started).toISOString(),
      playerId: player.playerId,
      llmModel: 'gpt-oss:120b-cloud',
      queryAnalyzerModel: 'gpt-oss:120b-cloud',
      rerankerModel: 'gpt-oss:120b-cloud',
      queryAnalyzerMaxTokens: 512,
      rerankerMaxTokens: 2048,
      responseMaxTokens: 512,
      ragAiMaxRetries: 2,
      rerankCandidates: 20,
      retrievalMode: 'analyzer Cloud, busca híbrida com RRF e reranker Cloud',
      previousLocalAverageMs: 177340
    };
    report.chats = [];
    report.failures = report.failures.filter(failure => failure.phase !== 'chat');

    const npcByKey = Object.fromEntries(report.npcs.map(npc => [npc.key, npc]));
    const festivalDocument = report.documents.find(document => document.fileName === '05-evento-festival.md');
    const cases = [
      { npc: 'celina', question: 'Onde fica a chave de bronze e a que horas você abre o arquivo?' },
      { npc: 'marcos', question: 'Qual era a placa da van azul e em que horário ela apareceu perto do farol?' },
      { npc: 'celina', question: 'Como se entra na cripta e qual objeto indica o corredor seguro?' },
      { npc: 'marcos', question: 'A que horas o relógio parou no festival e onde estava o broche de esmeralda?' },
      { npc: 'celina', question: 'Conte o horário em que o relógio parou no Festival das Lanternas.' }
    ];

    for (const item of cases) {
      const npc = npcByKey[item.npc];
      const startedChat = performance.now();
      try {
        const result = await requestJson('/chat', jsonOptions('POST', player.token, {
          sessionId, npcId: npc.id,
          message: item.question
        }));
        const sources = result.body.sources || [];
        report.chats.push({
          npc: npc.name,
          npcKey: item.npc,
          npcId: npc.id,
          npcFiles: npc.files,
          question: item.question,
          status: result.status,
          durationMs: Number((performance.now() - startedChat).toFixed(2)),
          answer: result.body.message,
          sources,
          secretSourceExcluded: item.npc === 'celina' && festivalDocument
            ? !sources.some(source => source.id === festivalDocument.documentId)
            : null
        });
      } catch (error) {
        report.chats.push({
          npc: npc.name,
          npcKey: item.npc,
          npcId: npc.id,
          npcFiles: npc.files,
          question: item.question,
          status: error.status || 'error',
          durationMs: Number((performance.now() - startedChat).toFixed(2)),
          error: error.message
        });
        report.failures.push({ phase: 'chat', npc: item.npc, error: error.message });
      }
      writeReport();
    }

    for (const npc of Object.values(npcByKey)) {
      const [history, stats] = await Promise.all([
        requestJson(`/chat/${npc.id}/history?sessionId=${sessionId}`, { headers: { Authorization: `Bearer ${player.token}` } }),
        requestJson(`/chat/${npc.id}/stats?sessionId=${sessionId}`, { headers: { Authorization: `Bearer ${player.token}` } })
      ]);
      report.endpointChecks.push(
        { endpoint: 'GET /chat/{npcId}/history', npcId: npc.id, status: history.status, durationMs: history.durationMs, messagesCount: history.body.messagesCount },
        { endpoint: 'GET /chat/{npcId}/stats', npcId: npc.id, status: stats.status, durationMs: stats.durationMs, result: stats.body }
      );
    }
    report.chatResume.finishedAt = new Date().toISOString();
    report.chatResume.durationMs = Date.now() - started;
    const successfulDurations = report.chats
      .filter(chat => chat.status === 200)
      .map(chat => chat.durationMs)
      .sort((left, right) => left - right);
    if (successfulDurations.length) {
      report.chatResume.averageMs = Number((
        successfulDurations.reduce((sum, value) => sum + value, 0) / successfulDurations.length
      ).toFixed(2));
      report.chatResume.medianMs = successfulDurations[Math.floor(successfulDurations.length / 2)];
      report.chatResume.improvementFactor = Number((
        report.chatResume.previousLocalAverageMs / report.chatResume.averageMs
      ).toFixed(2));
    }
    report.finishedAt = report.chatResume.finishedAt;
    writeReport();
  } finally {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
    if (api?.child) {
      api.child.kill();
      api.log.end();
    }
  }
};

main().catch(error => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
