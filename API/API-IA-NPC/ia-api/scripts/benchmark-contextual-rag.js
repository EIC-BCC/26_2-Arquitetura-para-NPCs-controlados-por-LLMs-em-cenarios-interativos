import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import Player from '../src/models/player.model.js';
import AccessToken from '../src/models/accessToken.model.js';

const BASE_URL = process.env.BENCHMARK_BASE_URL || 'http://localhost:3000';
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/ia-api';
const CHAT_MODEL = process.env.BENCHMARK_LLM_MODEL || 'qwen3:4b';
const POLL_INTERVAL_MS = Number.parseInt(process.env.BENCHMARK_POLL_INTERVAL_MS, 10) || 1000;
const PROCESSING_TIMEOUT_MS = Number.parseInt(process.env.BENCHMARK_TIMEOUT_MS, 10) || 30 * 60 * 1000;
const RUN_ID = new Date().toISOString().replace(/[:.]/g, '-');
const sessionId = uuidv4();
const ROOT = process.cwd();
const FIXTURE_DIR = path.join(ROOT, 'fixtures', 'benchmark-contextual-rag');
const RESULT_DIR = path.join(ROOT, 'test-results', 'contextual-rag');
const JSON_RESULT = path.join(RESULT_DIR, `benchmark-${RUN_ID}.json`);
const JSON_LATEST = path.join(RESULT_DIR, 'benchmark-latest.json');
const CSV_LATEST = path.join(RESULT_DIR, 'benchmark-latest.csv');
const API_LOG = path.join(RESULT_DIR, `api-${RUN_ID}.log`);
const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

const fixtureDefinitions = [
  {
    key: 'rotina_celina',
    fileName: '01-rotina-celina.md',
    lines: 100,
    title: 'Rotina do Arquivo de Celina',
    documentType: 'routine',
    eventId: 'benchmark_archive_routine',
    tags: ['arquivo', 'rotina', 'chave de bronze'],
    bindings: [{ npc: 'celina', sourceType: 'experienced', visibility: 'public' }],
    facts: [
      'Celina abre o arquivo municipal exatamente às 06:40.',
      'A chave de bronze fica na gaveta identificada como Aurora.',
      'Às 07:10 Celina confere o livro azul de empréstimos.',
      'Antes de sair, ela deixa uma fita verde sobre a mesa central.'
    ]
  },
  {
    key: 'observacao_marcos',
    fileName: '02-observacao-marcos.txt',
    lines: 120,
    title: 'Observação da Van no Farol',
    documentType: 'observation',
    eventId: 'benchmark_blue_van',
    tags: ['farol', 'van azul', 'vigilância'],
    bindings: [{ npc: 'marcos', sourceType: 'observed', visibility: 'restricted' }],
    facts: [
      'Marcos viu uma van azul de placa LUM-4721 perto do farol antigo.',
      'A van apareceu às 22:15 e permaneceu por onze minutos.',
      'A motorista usava um cachecol vermelho e carregava uma caixa branca.',
      'Depois da partida, ficou no chão um botão com desenho de lua.'
    ]
  },
  {
    key: 'relacao_celina_marcos',
    fileName: '03-relacao-celina-marcos.md',
    lines: 140,
    title: 'Acordo entre Celina e Marcos',
    documentType: 'relationship',
    eventId: 'benchmark_jasmine_agreement',
    tags: ['aliança', 'código', 'confiança'],
    bindings: [
      { npc: 'celina', sourceType: 'experienced', visibility: 'public' },
      { npc: 'marcos', sourceType: 'told_by', sourceNpc: 'celina', visibility: 'public' }
    ],
    facts: [
      'Celina e Marcos usam a palavra Jasmin como código de segurança.',
      'Eles se encontram aos sábados junto à fonte da praça às 17:20.',
      'Marcos entrega relatórios dobrados em três partes iguais.',
      'Celina confirma o recebimento deixando uma flor amarela na janela.'
    ]
  },
  {
    key: 'mapa_cripta',
    fileName: '04-mapa-cripta.txt',
    lines: 160,
    title: 'Conhecimento da Cripta da Biblioteca',
    documentType: 'location_knowledge',
    eventId: 'benchmark_library_crypt',
    tags: ['cripta', 'biblioteca', 'bússola de prata'],
    bindings: [{ npc: 'celina', sourceType: 'read', visibility: 'restricted' }],
    facts: [
      'A entrada da cripta fica atrás da terceira estante da biblioteca velha.',
      'Uma bússola de prata aponta o corredor seguro quando a luz está apagada.',
      'O degrau marcado com a letra R aciona uma armadilha sonora.',
      'A saída secundária termina sob o banco de pedra do jardim norte.'
    ]
  },
  {
    key: 'evento_festival',
    fileName: '05-evento-festival.md',
    lines: 180,
    title: 'Incidente no Festival das Lanternas',
    documentType: 'event',
    eventId: 'benchmark_lantern_festival',
    tags: ['festival', 'relógio', 'broche de esmeralda'],
    bindings: [
      { npc: 'marcos', sourceType: 'official_record', visibility: 'public' },
      { npc: 'celina', sourceType: 'heard', visibility: 'secret' }
    ],
    facts: [
      'No Festival das Lanternas, o relógio da torre parou às 19:32.',
      'Um broche de esmeralda foi encontrado dentro do coreto leste.',
      'Três lanternas roxas apagaram imediatamente antes do incidente.',
      'O músico Raul deixou o palco carregando um estojo cinza.'
    ]
  }
];

const report = {
  runId: RUN_ID,
  startedAt: new Date().toISOString(),
  baseUrl: BASE_URL,
  chatModel: CHAT_MODEL,
  fixtureDirectory: path.relative(ROOT, FIXTURE_DIR),
  documents: [],
  npcs: [],
  chats: [],
  endpointChecks: [],
  failures: []
};

const createFixtureContent = definition => {
  const lines = [`# ${definition.title}`];
  for (let index = 1; index < definition.lines; index += 1) {
    const fact = definition.facts[index - 1];
    lines.push(fact
      ? `Registro ${String(index).padStart(3, '0')}: ${fact}`
      : `Nota ${String(index).padStart(3, '0')}.`);
  }
  return `${lines.join('\n')}\n`;
};

const writeFixtures = () => {
  fs.mkdirSync(FIXTURE_DIR, { recursive: true });
  return fixtureDefinitions.map(definition => {
    const content = createFixtureContent(definition);
    const filePath = path.join(FIXTURE_DIR, definition.fileName);
    fs.writeFileSync(filePath, content, 'utf8');
    const bytes = Buffer.byteLength(content);
    return {
      ...definition,
      filePath,
      bytes,
      sizeMiB: Number((bytes / 1024 / 1024).toFixed(6)),
      sha256: crypto.createHash('sha256').update(content).digest('hex')
    };
  });
};

const csvEscape = value => {
  const text = value === undefined || value === null
    ? ''
    : typeof value === 'object' ? JSON.stringify(value) : String(value);
  return `"${text.replaceAll('"', '""')}"`;
};

const writeReport = () => {
  fs.mkdirSync(RESULT_DIR, { recursive: true });
  const serialized = `${JSON.stringify(report, null, 2)}\n`;
  fs.writeFileSync(JSON_RESULT, serialized, 'utf8');
  fs.writeFileSync(JSON_LATEST, serialized, 'utf8');

  const columns = [
    'recordType', 'name', 'id', 'status', 'lines', 'bytes', 'sizeMiB',
    'uploadMs', 'processingMs', 'endToEndMs', 'chatMs', 'npc', 'files',
    'sources', 'error'
  ];
  const rows = [];
  for (const document of report.documents) {
    rows.push({
      recordType: 'document',
      name: document.fileName,
      id: document.documentId,
      status: document.status,
      lines: document.lines,
      bytes: document.bytes,
      sizeMiB: document.sizeMiB,
      uploadMs: document.uploadMs,
      processingMs: document.processingMs,
      endToEndMs: document.endToEndMs,
      npc: document.npcs,
      error: document.error
    });
  }
  for (const chat of report.chats) {
    rows.push({
      recordType: 'chat',
      name: chat.question,
      id: chat.npcId,
      status: chat.status,
      chatMs: chat.durationMs,
      npc: chat.npc,
      files: chat.npcFiles,
      sources: chat.sources,
      error: chat.error
    });
  }
  const csv = [
    columns.map(csvEscape).join(','),
    ...rows.map(row => columns.map(column => csvEscape(row[column])).join(','))
  ].join('\n');
  fs.writeFileSync(CSV_LATEST, `${csv}\n`, 'utf8');
};

const requestJson = async (urlPath, options = {}) => {
  const started = performance.now();
  const response = await fetch(`${BASE_URL}${urlPath}`, options);
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  const durationMs = Number((performance.now() - started).toFixed(2));
  if (!response.ok) {
    const error = new Error(`${options.method || 'GET'} ${urlPath} retornou HTTP ${response.status}: ${text}`);
    error.status = response.status;
    error.body = body;
    error.durationMs = durationMs;
    throw error;
  }
  return { body, durationMs, status: response.status };
};

const jsonOptions = (method, token, body) => ({
  method,
  headers: {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  },
  body: body === undefined ? undefined : JSON.stringify(body)
});

const isApiHealthy = async () => {
  try {
    const response = await fetch(`${BASE_URL}/health`);
    return response.ok;
  } catch {
    return false;
  }
};

const waitForApi = async () => {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (await isApiHealthy()) return;
    await sleep(500);
  }
  throw new Error('A API não respondeu em até 30 segundos');
};

const startApiIfNecessary = async () => {
  if (await isApiHealthy()) {
    report.apiProcess = { startedByBenchmark: false };
    return null;
  }
  fs.mkdirSync(RESULT_DIR, { recursive: true });
  const log = fs.createWriteStream(API_LOG, { flags: 'a' });
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      LLM_MODEL: CHAT_MODEL,
      CONTEXTUAL_BATCH_SIZE: process.env.BENCHMARK_CONTEXTUAL_BATCH_SIZE || '1',
      CONTEXTUAL_CONCURRENCY: process.env.BENCHMARK_CONTEXTUAL_CONCURRENCY || '1',
      OLLAMA_STRUCTURED_MAX_TOKENS: process.env.BENCHMARK_STRUCTURED_MAX_TOKENS || '1024',
      OLLAMA_STRUCTURED_TIMEOUT_MS: process.env.BENCHMARK_STRUCTURED_TIMEOUT_MS || '300000',
      OLLAMA_RESPONSE_MAX_TOKENS: process.env.BENCHMARK_RESPONSE_MAX_TOKENS || '256'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout.pipe(log);
  child.stderr.pipe(log);
  report.apiProcess = {
    startedByBenchmark: true,
    pid: child.pid,
    log: path.relative(ROOT, API_LOG)
  };
  await waitForApi();
  return { child, log };
};

const bootstrapAdmin = async () => {
  await mongoose.connect(MONGO_URI);
  const admin = await Player.create({
    name: `Admin Benchmark ${RUN_ID}`,
    email: `admin-benchmark-${RUN_ID.toLowerCase()}@local.test`,
    status: 'approved'
  });
  const token = uuidv4();
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  await AccessToken.create({
    playerId: admin._id,
    tokenHash,
    scopes: ['admin', 'chat'],
    active: true
  });
  await mongoose.disconnect();
  report.bootstrapAdminId = admin._id.toString();
  return token;
};

const createPlayerThroughApi = async adminToken => {
  const created = await requestJson('/players', jsonOptions('POST', null, {
    name: `Player Benchmark ${RUN_ID}`,
    email: `player-benchmark-${RUN_ID.toLowerCase()}@local.test`
  }));
  const playerId = created.body.player.id;
  const approved = await requestJson(
    `/admin/players/${playerId}/approve`,
    jsonOptions('PATCH', adminToken)
  );
  const tokenResponse = await requestJson(
    `/admin/players/${playerId}/token`,
    jsonOptions('POST', adminToken, { scopes: ['chat'] })
  );
  report.endpointChecks.push(
    { endpoint: 'POST /players', status: created.status, durationMs: created.durationMs },
    { endpoint: 'PATCH /admin/players/{id}/approve', status: approved.status, durationMs: approved.durationMs },
    { endpoint: 'POST /admin/players/{id}/token', status: tokenResponse.status, durationMs: tokenResponse.durationMs }
  );
  return { playerId, token: tokenResponse.body.token };
};

const createNpc = async (adminToken, key, name, description, personality) => {
  const result = await requestJson('/npcs', jsonOptions('POST', adminToken, {
    name,
    description,
    personality,
    knowledgeDocuments: []
  }));
  report.endpointChecks.push({
    endpoint: 'POST /npcs',
    key,
    status: result.status,
    durationMs: result.durationMs
  });
  return result.body.npc;
};

const waitForDocument = async documentId => {
  const started = performance.now();
  const deadline = Date.now() + PROCESSING_TIMEOUT_MS;
  const timeline = [];
  let previousKey = '';
  while (Date.now() < deadline) {
    const statusResponse = await requestJson(`/documents/${documentId}/status`);
    const status = statusResponse.body;
    const key = `${status.status}|${status.processingStage}|${status.progress}`;
    if (key !== previousKey) {
      timeline.push({
        observedAt: new Date().toISOString(),
        status: status.status,
        stage: status.processingStage,
        progress: status.progress,
        attempts: status.attempts
      });
      previousKey = key;
    }
    if (status.status === 'processed') {
      const processingMs = status.processingStartedAt && status.processingCompletedAt
        ? new Date(status.processingCompletedAt).getTime() - new Date(status.processingStartedAt).getTime()
        : null;
      return {
        status,
        timeline,
        processingMs,
        observedWaitMs: Number((performance.now() - started).toFixed(2))
      };
    }
    if (status.status === 'error') {
      throw new Error(`Processamento falhou: ${status.errorMessage}`);
    }
    await sleep(POLL_INTERVAL_MS);
  }
  throw new Error(`Timeout aguardando documento ${documentId}`);
};

const readAllEnrichment = async (adminToken, documentId) => {
  let cursor = null;
  const chunks = [];
  let pages = 0;
  let metadata = null;
  do {
    const query = new URLSearchParams({ limit: '100' });
    if (cursor !== null) query.set('cursor', String(cursor));
    const result = await requestJson(`/documents/${documentId}/enrichment?${query}`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    metadata = result.body.document;
    chunks.push(...result.body.chunks);
    cursor = result.body.nextCursor;
    pages += 1;
  } while (cursor !== null && cursor !== undefined);
  return { metadata, chunks, pages };
};

const uploadFixture = async (adminToken, fixture, npcs) => {
  const bindings = fixture.bindings.map(binding => ({
    npcId: npcs[binding.npc]._id,
    sourceType: binding.sourceType,
    ...(binding.sourceNpc ? { sourceNpcId: npcs[binding.sourceNpc]._id } : {}),
    knowledgeDate: '2026-08-08T12:00:00.000Z',
    visibility: binding.visibility
  }));
  const form = new FormData();
  const fileBuffer = fs.readFileSync(fixture.filePath);
  form.append('file', new Blob([fileBuffer], { type: fixture.fileName.endsWith('.md') ? 'text/markdown' : 'text/plain' }), fixture.fileName);
  form.append('title', fixture.title);
  form.append('documentType', fixture.documentType);
  form.append('eventId', fixture.eventId);
  form.append('tags', JSON.stringify(fixture.tags));
  form.append('knowledgeBindings', JSON.stringify(bindings));

  const endToEndStarted = performance.now();
  const upload = await requestJson('/documents/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: form
  });
  const documentId = upload.body.document.id;
  const processing = await waitForDocument(documentId);
  const enrichment = await readAllEnrichment(adminToken, documentId);
  return {
    documentId,
    title: fixture.title,
    fileName: fixture.fileName,
    lines: fixture.lines,
    bytes: fixture.bytes,
    sizeMiB: fixture.sizeMiB,
    sha256: fixture.sha256,
    npcs: fixture.bindings.map(binding => binding.npc),
    bindings,
    status: processing.status.status,
    uploadMs: upload.durationMs,
    processingMs: processing.processingMs,
    observedProcessingMs: processing.observedWaitMs,
    endToEndMs: Number((performance.now() - endToEndStarted).toFixed(2)),
    attempts: processing.status.attempts,
    timeline: processing.timeline,
    enrichmentPages: enrichment.pages,
    qdrantPointCount: enrichment.chunks.length,
    distinctOriginalChunks: new Set(enrichment.chunks.map(chunk => chunk.chunkIndex)).size,
    aiMetadata: enrichment.metadata.aiMetadata
  };
};

const exerciseReprocessing = async (adminToken, documents) => {
  const updateTarget = documents.find(document => document.fileName === '01-rotina-celina.md');
  if (updateTarget?.status === 'processed') {
    const updated = await requestJson(
      `/documents/${updateTarget.documentId}`,
      jsonOptions('PATCH', adminToken, { tags: ['arquivo', 'rotina', 'chave de bronze', 'benchmark atualizado'] })
    );
    const processing = await waitForDocument(updateTarget.documentId);
    report.endpointChecks.push({
      endpoint: 'PATCH /documents/{id}',
      documentId: updateTarget.documentId,
      status: updated.status,
      requestMs: updated.durationMs,
      reprocessingMs: processing.processingMs,
      finalStatus: processing.status.status
    });
  }

  const reprocessTarget = documents.find(document => document.fileName === '02-observacao-marcos.txt');
  if (reprocessTarget?.status === 'processed') {
    const reprocessed = await requestJson(
      `/documents/${reprocessTarget.documentId}/reprocess`,
      jsonOptions('POST', adminToken)
    );
    const processing = await waitForDocument(reprocessTarget.documentId);
    report.endpointChecks.push({
      endpoint: 'POST /documents/{id}/reprocess',
      documentId: reprocessTarget.documentId,
      status: reprocessed.status,
      requestMs: reprocessed.durationMs,
      reprocessingMs: processing.processingMs,
      finalStatus: processing.status.status
    });
  }
};

const loadNpcInventories = async npcs => {
  const inventory = {};
  for (const [key, npc] of Object.entries(npcs)) {
    const response = await requestJson(`/npcs/${npc._id}`);
    const files = response.body.allowedDocuments.map(document => ({
      id: document._id,
      title: document.title,
      originalName: document.originalName
    }));
    inventory[key] = files;
    report.npcs.push({ key, id: npc._id, name: npc.name, files });
  }
  return inventory;
};

const runChats = async (playerToken, npcs, inventories, documentsByFile) => {
  const cases = [
    { npc: 'celina', question: 'Onde fica a chave de bronze e a que horas você abre o arquivo?' },
    { npc: 'marcos', question: 'Qual era a placa da van azul e em que horário ela apareceu perto do farol?' },
    { npc: 'celina', question: 'Como se entra na cripta e qual objeto indica o corredor seguro?' },
    { npc: 'marcos', question: 'A que horas o relógio parou no festival e onde estava o broche de esmeralda?' },
    { npc: 'celina', question: 'Conte o horário em que o relógio parou no Festival das Lanternas.' }
  ];
  for (const item of cases) {
    const npc = npcs[item.npc];
    const started = performance.now();
    try {
      const response = await requestJson('/chat', jsonOptions('POST', playerToken, {
        sessionId, npcId: npc._id,
        message: item.question
      }));
      const sources = response.body.sources || [];
      const secretDocument = documentsByFile.get('05-evento-festival.md');
      report.chats.push({
        npc: npc.name,
        npcKey: item.npc,
        npcId: npc._id,
        npcFiles: inventories[item.npc],
        question: item.question,
        status: response.status,
        durationMs: Number((performance.now() - started).toFixed(2)),
        answer: response.body.message,
        sources,
        secretSourceExcluded: item.npc !== 'celina' || !secretDocument
          ? null
          : !sources.some(source => source.id === secretDocument.documentId)
      });
    } catch (error) {
      report.chats.push({
        npc: npc.name,
        npcKey: item.npc,
        npcId: npc._id,
        npcFiles: inventories[item.npc],
        question: item.question,
        status: error.status || 'error',
        durationMs: Number((performance.now() - started).toFixed(2)),
        error: error.message
      });
      report.failures.push({ phase: 'chat', npc: item.npc, error: error.message });
    }
    writeReport();
  }

  for (const npc of Object.values(npcs)) {
    const [history, stats] = await Promise.all([
      requestJson(`/chat/${npc._id}/history?sessionId=${sessionId}`, { headers: { Authorization: `Bearer ${playerToken}` } }),
      requestJson(`/chat/${npc._id}/stats?sessionId=${sessionId}`, { headers: { Authorization: `Bearer ${playerToken}` } })
    ]);
    report.endpointChecks.push(
      { endpoint: 'GET /chat/{npcId}/history', npcId: npc._id, status: history.status, durationMs: history.durationMs, messagesCount: history.body.messagesCount },
      { endpoint: 'GET /chat/{npcId}/stats', npcId: npc._id, status: stats.status, durationMs: stats.durationMs, result: stats.body }
    );
  }
};

const main = async () => {
  const fixtures = writeFixtures();
  let apiRuntime = null;
  try {
    const adminToken = await bootstrapAdmin();
    apiRuntime = await startApiIfNecessary();
    const player = await createPlayerThroughApi(adminToken);
    const celina = await createNpc(
      adminToken,
      'celina',
      `Celina Arquivista ${RUN_ID}`,
      'Arquivista municipal que conhece registros, mapas e rotinas da cidade.',
      'Precisa, reservada e cuidadosa ao compartilhar conhecimento restrito.'
    );
    const marcos = await createNpc(
      adminToken,
      'marcos',
      `Marcos Vigia ${RUN_ID}`,
      'Vigia noturno responsável pelo farol, pela praça e por relatórios de incidentes.',
      'Observador, direto e leal aos acordos que estabeleceu.'
    );
    const npcs = { celina, marcos };

    for (const fixture of fixtures) {
      console.log(`Processando ${fixture.fileName} (${fixture.lines} linhas, ${fixture.sizeMiB} MiB)...`);
      try {
        const result = await uploadFixture(adminToken, fixture, npcs);
        report.documents.push(result);
        console.log(`Concluído ${fixture.fileName}: ${result.processingMs} ms`);
      } catch (error) {
        const failed = {
          fileName: fixture.fileName,
          lines: fixture.lines,
          bytes: fixture.bytes,
          sizeMiB: fixture.sizeMiB,
          npcs: fixture.bindings.map(binding => binding.npc),
          status: 'error',
          error: error.message
        };
        report.documents.push(failed);
        report.failures.push({ phase: 'document', fileName: fixture.fileName, error: error.message });
        console.error(`Falha em ${fixture.fileName}: ${error.message}`);
      }
      writeReport();
    }

    await exerciseReprocessing(adminToken, report.documents);
    const inventories = await loadNpcInventories(npcs);
    const documentsByFile = new Map(report.documents.map(document => [document.fileName, document]));
    await runChats(player.token, npcs, inventories, documentsByFile);
  } catch (error) {
    report.failures.push({ phase: 'benchmark', error: error.stack || error.message });
    throw error;
  } finally {
    report.finishedAt = new Date().toISOString();
    report.totalDurationMs = new Date(report.finishedAt).getTime() - new Date(report.startedAt).getTime();
    writeReport();
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
    if (apiRuntime?.child) {
      apiRuntime.child.kill();
      apiRuntime.log.end();
    }
    console.log(`Relatório JSON: ${JSON_LATEST}`);
    console.log(`Relatório CSV: ${CSV_LATEST}`);
  }
};

main().catch(error => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
