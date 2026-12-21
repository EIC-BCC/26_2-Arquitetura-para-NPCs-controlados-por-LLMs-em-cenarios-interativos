import test from 'node:test';
import assert from 'node:assert/strict';
import contextualEnrichmentService, {
  buildContextualizedText,
  mapWithConcurrency
} from '../src/services/contextualEnrichment.service.js';
import ragIntelligenceService from '../src/services/ragIntelligence.service.js';
import documentIngestionService from '../src/services/documentIngestion.service.js';
import ollamaService from '../src/services/ollama.service.js';
import qdrantService from '../src/services/qdrant.service.js';
import { formatChunkForPrompt } from '../src/services/rag.service.js';
import axios from 'axios';

const emptyLabels = () => ({
  entities: [],
  locations: [],
  objects: [],
  events: [],
  topics: [],
  keywords: [],
  temporalReferences: []
});

test('contextualizedText contém metadados, labels, contexto e texto original', () => {
  const value = buildContextualizedText({
    document: {
      documentType: 'observation',
      eventId: 'case-1',
      tags: ['roubo']
    },
    binding: {
      sourceType: 'observed',
      knowledgeDate: new Date('2024-03-15T22:30:00.000Z'),
      visibility: 'restricted'
    },
    documentLabels: {
      summary: 'Depoimento sobre um roubo.',
      ...emptyLabels(),
      objects: ['chapéu marrom']
    },
    chunkLabels: { ...emptyLabels(), locations: ['Rua das Flores'] },
    context: 'Carlos descreve o suspeito que viu.',
    text: 'O homem carregava uma mochila.'
  });

  assert.match(value, /Tipo de documento: observation/);
  assert.match(value, /objects: chapéu marrom/);
  assert.match(value, /Contexto do trecho: Carlos/);
  assert.match(value, /Trecho original: O homem/);
});

test('mapWithConcurrency respeita o limite configurado', async () => {
  let active = 0;
  let maximum = 0;
  const results = await mapWithConcurrency([1, 2, 3, 4], 2, async value => {
    active += 1;
    maximum = Math.max(maximum, active);
    await new Promise(resolve => setTimeout(resolve, 5));
    active -= 1;
    return value * 2;
  });

  assert.deepEqual(results, [2, 4, 6, 8]);
  assert.equal(maximum, 2);
});

test('contextualiza o mesmo chunk separadamente para cada NPC', async () => {
  const original = ollamaService.generateStructured;
  let contextCall = 0;
  const models = [];
  ollamaService.generateStructured = async (prompt, schema, options) => {
    models.push(options.model);
    if (prompt.includes('Analise o documento')) {
      return {
        summary: 'Resumo factual.',
        ...emptyLabels(),
        entities: ['Carlos']
      };
    }
    contextCall += 1;
    return {
      chunks: [{
        chunkIndex: 0,
        context: `Contexto da perspectiva ${contextCall}`,
        ...emptyLabels()
      }]
    };
  };

  try {
    const document = {
      title: 'Relato',
      documentType: 'observation',
      eventId: 'case-1',
      tags: [],
      knowledgeBindings: [
        {
          npcId: { _id: '64b7f4d2e2b7f70a12345678', name: 'Carlos' },
          sourceType: 'observed',
          knowledgeDate: new Date('2024-03-15'),
          visibility: 'public'
        },
        {
          npcId: { _id: '64b7f4d2e2b7f70a12345679', name: 'Maria' },
          sourceType: 'heard',
          knowledgeDate: new Date('2024-03-16'),
          visibility: 'restricted'
        }
      ]
    };
    const result = await contextualEnrichmentService.enrich(
      document,
      'Carlos viu um homem de chapéu.',
      [{ text: 'Carlos viu um homem de chapéu.', startIndex: 0, endIndex: 32 }]
    );

    assert.equal(result.enrichedChunks.length, 2);
    assert.notEqual(result.enrichedChunks[0].npcId, result.enrichedChunks[1].npcId);
    assert.notEqual(result.enrichedChunks[0].context, result.enrichedChunks[1].context);
    assert.deepEqual([...new Set(models)], ['qwen3:4b']);
  } finally {
    ollamaService.generateStructured = original;
  }
});

test('Ollama local preserva JSON Schema nativo e limite solicitado', async () => {
  const original = axios.post;
  let requestBody;
  axios.post = async (url, body) => {
    requestBody = body;
    return { data: { message: { content: '{"name":"Celina"}' } } };
  };

  try {
    const schema = {
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name']
    };
    const result = await ollamaService.generateStructured('Prompt local', schema, {
      model: 'qwen3:4b',
      attempts: 1,
      maxTokens: 321
    });
    assert.deepEqual(result, { name: 'Celina' });
    assert.deepEqual(requestBody.format, schema);
    assert.equal(requestBody.think, false);
    assert.equal(requestBody.options.num_predict, 321);
    assert.equal(requestBody.messages[0].content, 'Prompt local');
  } finally {
    axios.post = original;
  }
});

test('Ollama Cloud omite format, usa reasoning baixo e aceita JSON puro ou cercado', async () => {
  const original = axios.post;
  const requests = [];
  const responses = [
    '{"name":"Marcos"}',
    '```json\n{"name":"Celina"}\n```'
  ];
  axios.post = async (url, body) => {
    requests.push(body);
    return { data: { message: { content: responses.shift() } } };
  };

  try {
    const schema = {
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name']
    };
    const first = await ollamaService.generateStructured('Analise', schema, {
      model: 'gpt-oss:120b-cloud', attempts: 1, maxTokens: 512
    });
    const second = await ollamaService.generateStructured('Analise novamente', schema, {
      model: 'gpt-oss:120b-cloud', attempts: 1, maxTokens: 512
    });

    assert.deepEqual(first, { name: 'Marcos' });
    assert.deepEqual(second, { name: 'Celina' });
    assert.equal(requests[0].format, undefined);
    assert.equal(requests[0].think, 'low');
    assert.equal(requests[0].options.num_predict, 512);
    assert.match(requests[0].messages[0].content, /JSON Schema/);
    assert.match(requests[0].messages[0].content, /"required":\["name"\]/);
  } finally {
    axios.post = original;
  }
});

test('JSON Cloud inválido repete e falha definitivamente', async () => {
  const original = axios.post;
  let calls = 0;
  axios.post = async () => {
    calls += 1;
    return { data: { message: { content: calls === 1 ? 'não é JSON' : '{"wrong":true}' } } };
  };

  try {
    const schema = {
      type: 'object',
      properties: { name: { type: 'string' } },
      required: ['name']
    };
    await assert.rejects(
      () => ollamaService.generateStructured('Analise', schema, {
        model: 'gpt-oss:120b-cloud', attempts: 2
      }),
      /após 2 tentativas/
    );
    assert.equal(calls, 2);
  } finally {
    axios.post = original;
  }
});

test('analyzer e reranker usam o modelo Cloud e ignoram IDs inventados', async () => {
  const original = ollamaService.generateStructured;
  const originalAnalyzerModel = process.env.QUERY_ANALYZER_MODEL;
  const originalRerankerModel = process.env.RERANKER_MODEL;
  const calls = [];
  process.env.QUERY_ANALYZER_MODEL = 'gpt-oss:120b-cloud';
  process.env.RERANKER_MODEL = 'gpt-oss:120b-cloud';
  ollamaService.generateStructured = async (prompt, schema, options) => {
    calls.push(options);
    if (prompt.includes('Transforme a mensagem')) {
      return {
        standaloneQuery: 'Onde está a chave de bronze?',
        directKnowledgeRequest: true,
        ...emptyLabels(),
        objects: ['chave de bronze']
      };
    }
    return {
      ranking: [
        { id: 'inventado', relevance: 1, reason: 'inválido' },
        { id: 'b', relevance: 0.9, reason: 'correspondência factual' }
      ]
    };
  };

  try {
    const npc = { name: 'Celina' };
    const analysis = await ragIntelligenceService.analyzeQuery('E a chave?', [], npc);
    const candidates = [
      { id: 'a', visibility: 'public', text: 'Outro trecho' },
      { id: 'b', visibility: 'public', text: 'A chave está no arquivo' }
    ];
    const reranked = await ragIntelligenceService.rerank(
      'E a chave?', analysis, candidates, 2, npc
    );

    assert.equal(analysis.standaloneQuery, 'Onde está a chave de bronze?');
    assert.deepEqual(reranked.map(candidate => candidate.id), ['b', 'a']);
    assert.equal(calls[0].model, 'gpt-oss:120b-cloud');
    assert.equal(calls[0].maxTokens, 512);
    assert.equal(calls[1].model, 'gpt-oss:120b-cloud');
    assert.equal(calls[1].maxTokens, 2048);
  } finally {
    ollamaService.generateStructured = original;
    if (originalAnalyzerModel === undefined) delete process.env.QUERY_ANALYZER_MODEL;
    else process.env.QUERY_ANALYZER_MODEL = originalAnalyzerModel;
    if (originalRerankerModel === undefined) delete process.env.RERANKER_MODEL;
    else process.env.RERANKER_MODEL = originalRerankerModel;
  }
});

test('query analyzer e reranker usam fallback quando a IA falha', async () => {
  const original = ollamaService.generateStructured;
  ollamaService.generateStructured = async () => {
    throw new Error('offline');
  };

  try {
    const npc = { name: 'Carlos' };
    const analysis = await ragIntelligenceService.analyzeQuery(
      'E o chapéu?',
      [{ role: 'user', content: 'Quem saiu do prédio?' }],
      npc
    );
    assert.equal(analysis.standaloneQuery, 'E o chapéu?');

    const candidates = [{ id: 'a' }, { id: 'b' }];
    const reranked = await ragIntelligenceService.rerank(
      'pergunta',
      analysis,
      candidates,
      1,
      npc
    );
    assert.deepEqual(reranked, [{ id: 'a' }]);
  } finally {
    ollamaService.generateStructured = original;
  }
});

test('falha de enriquecimento é repetida e depois propagada', async () => {
  const originalGenerate = ollamaService.generateStructured;
  const originalRetries = process.env.CONTEXTUAL_MAX_RETRIES;
  let calls = 0;
  process.env.CONTEXTUAL_MAX_RETRIES = '2';
  ollamaService.generateStructured = async () => {
    calls += 1;
    throw new Error('saída inválida');
  };

  try {
    await assert.rejects(
      () => contextualEnrichmentService.extractDocumentMetadata(
        { title: 'Doc', documentType: 'event', eventId: 'case-1', tags: [] },
        'Texto',
        ''
      ),
      /após 2 tentativas/
    );
    assert.equal(calls, 2);
  } finally {
    ollamaService.generateStructured = originalGenerate;
    if (originalRetries === undefined) {
      delete process.env.CONTEXTUAL_MAX_RETRIES;
    } else {
      process.env.CONTEXTUAL_MAX_RETRIES = originalRetries;
    }
  }
});

test('conhecimento restricted é explicitamente marcado para o prompt', () => {
  const value = formatChunkForPrompt({
    visibility: 'restricted',
    sourceType: 'heard',
    knowledgeDate: '2024-03-15T00:00:00.000Z',
    context: 'Contexto',
    text: 'Trecho'
  });
  assert.match(value, /CONHECIMENTO RESTRITO/);
  assert.match(value, /revele apenas o necessário/);
});

test('busca lexical usa contextualizedText e preserva filtro secret do Qdrant', async () => {
  const originals = {
    collectionExists: qdrantService.collectionExists,
    search: qdrantService.searchVectorsByNPCAndDocuments,
    scroll: qdrantService.scrollPointsByNPCAndDocuments,
    embedding: ollamaService.generateEmbedding
  };
  qdrantService.collectionExists = async () => true;
  ollamaService.generateEmbedding = async () => [0.1];
  qdrantService.searchVectorsByNPCAndDocuments = async () => [];
  qdrantService.scrollPointsByNPCAndDocuments = async () => [{
    id: 'lexical',
    payload: {
      documentId: '64b7f4d2e2b7f70a12345678',
      npcId: '64b7f4d2e2b7f70a12345679',
      text: 'Trecho sem os termos exatos.',
      contextualizedText: 'Objeto observado: chapéu marrom.',
      visibility: 'public'
    }
  }];

  try {
    const results = await documentIngestionService.searchRelevantChunks(
      'chapéu marrom',
      '64b7f4d2e2b7f70a12345679',
      ['64b7f4d2e2b7f70a12345678'],
      5
    );
    assert.equal(results[0].id, 'lexical');
    assert.ok(results[0].lexicalScore > 0);
    assert.equal(results[0].text, 'Trecho sem os termos exatos.');

    const filter = qdrantService._buildNpcDocumentFilter(
      '64b7f4d2e2b7f70a12345679',
      ['64b7f4d2e2b7f70a12345678']
    );
    assert.equal(filter.must[0].key, 'npcId');
    assert.equal(filter.must_not[0].match.value, 'secret');
  } finally {
    qdrantService.collectionExists = originals.collectionExists;
    qdrantService.searchVectorsByNPCAndDocuments = originals.search;
    qdrantService.scrollPointsByNPCAndDocuments = originals.scroll;
    ollamaService.generateEmbedding = originals.embedding;
  }
});

test('auditoria do Qdrant usa documento, NPC, cursor e limite', async () => {
  const original = axios.post;
  let request;
  axios.post = async (url, payload) => {
    request = { url, payload };
    return {
      data: {
        result: {
          points: [{ id: 'point-1', payload: { text: 'Trecho' } }],
          next_page_offset: 'point-2'
        }
      }
    };
  };

  try {
    const result = await qdrantService.scrollDocumentEnrichment(
      'documents',
      'doc-1',
      { npcId: 'npc-1', cursor: 'point-0', limit: 10 }
    );
    assert.equal(request.payload.limit, 10);
    assert.equal(request.payload.offset, 'point-0');
    assert.equal(request.payload.filter.must[0].match.value, 'doc-1');
    assert.equal(request.payload.filter.must[1].match.value, 'npc-1');
    assert.equal(result.nextCursor, 'point-2');
  } finally {
    axios.post = original;
  }
});
