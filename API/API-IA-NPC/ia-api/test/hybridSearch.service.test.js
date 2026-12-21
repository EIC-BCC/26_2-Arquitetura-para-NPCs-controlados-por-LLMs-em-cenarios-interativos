import test from 'node:test';
import assert from 'node:assert/strict';
import {
  reciprocalRankFusion,
  rankLexicalWithBm25,
  tokenize
} from '../src/services/hybridSearch.service.js';

const point = (id, text, score = 0) => ({
  id,
  score,
  payload: {
    documentId: '64b7f4d2e2b7f70a12345678',
    text
  }
});

test('tokenize normaliza acentos e remove palavras irrelevantes', () => {
  assert.deepEqual(
    tokenize('Você viu o CHAPÉU marrom na estação?'),
    ['viu', 'chapeu', 'marrom', 'estacao']
  );
});

test('BM25 prioriza o chunk com os termos exatos da pergunta', () => {
  const results = rankLexicalWithBm25('chapéu marrom', [
    point('a', 'Um veículo preto deixou o local.'),
    point('b', 'A testemunha viu um homem usando chapéu marrom.'),
    point('c', 'O chapéu estava perto da janela.')
  ], 3);

  assert.equal(results[0].id, 'b');
  assert.ok(results[0].lexicalScore > results[1].lexicalScore);
});

test('RRF inclui candidatos semânticos e lexicais e respeita o top K', () => {
  const vectorResults = [
    point('semantic', 'Descrição semanticamente próxima.', 0.92),
    point('shared', 'Homem com chapéu.', 0.81)
  ];
  const lexicalResults = [
    { ...point('exact', 'chapéu marrom'), lexicalScore: 3.2 },
    { ...point('shared', 'Homem com chapéu.'), lexicalScore: 1.4 }
  ];

  const results = reciprocalRankFusion(vectorResults, lexicalResults, 2);

  assert.equal(results.length, 2);
  assert.equal(results[0].id, 'shared');
  assert.ok(results.some(result => result.vectorScore !== null));
  assert.ok(results.some(result => result.lexicalScore !== null));
});
