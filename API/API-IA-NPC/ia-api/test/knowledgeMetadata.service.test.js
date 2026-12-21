import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeKnowledgeBindings,
  normalizeLabels,
  normalizeStringList,
  validateDocumentMetadata
} from '../src/services/knowledgeMetadata.service.js';

const npcId = '64b7f4d2e2b7f70a12345678';
const sourceNpcId = '64b7f4d2e2b7f70a12345679';

test('normaliza tags e labels removendo duplicatas sem perder grafia', () => {
  assert.deepEqual(
    normalizeStringList([' Roubo ', 'roubo', 'Chapéu marrom'], 'tags'),
    ['Roubo', 'Chapéu marrom']
  );
  assert.deepEqual(
    normalizeLabels({ entities: ['Carlos', 'carlos'] }).entities,
    ['Carlos']
  );
});

test('valida os metadados editoriais e bindings obrigatórios', () => {
  const metadata = validateDocumentMetadata({
    documentType: 'observation',
    eventId: 'case-1',
    tags: '["roubo", "testemunha"]',
    knowledgeBindings: JSON.stringify([{
      npcId,
      sourceType: 'observed',
      knowledgeDate: '2024-03-15T22:30:00.000Z',
      visibility: 'restricted'
    }])
  });

  assert.equal(metadata.documentType, 'observation');
  assert.deepEqual(metadata.tags, ['roubo', 'testemunha']);
  assert.equal(metadata.knowledgeBindings[0].npcId, npcId);
  assert.ok(metadata.knowledgeBindings[0].knowledgeDate instanceof Date);
});

test('sourceNpcId é obrigatório e deve ser diferente do detentor em told_by', () => {
  assert.throws(
    () => normalizeKnowledgeBindings([{
      npcId,
      sourceType: 'told_by',
      knowledgeDate: '2024-03-15',
      visibility: 'public'
    }]),
    /sourceNpcId é obrigatório/
  );

  assert.throws(
    () => normalizeKnowledgeBindings([{
      npcId,
      sourceNpcId: npcId,
      sourceType: 'told_by',
      knowledgeDate: '2024-03-15',
      visibility: 'public'
    }]),
    /não pode ser igual/
  );

  const [binding] = normalizeKnowledgeBindings([{
    npcId,
    sourceNpcId,
    sourceType: 'told_by',
    knowledgeDate: '2024-03-15',
    visibility: 'public'
  }]);
  assert.equal(binding.sourceNpcId, sourceNpcId);
});

test('rejeita bindings duplicados, enums inválidos e JSON inválido', () => {
  assert.throws(
    () => normalizeKnowledgeBindings('{invalid'),
    /JSON válido/
  );
  assert.throws(
    () => normalizeKnowledgeBindings([
      {
        npcId,
        sourceType: 'observed',
        knowledgeDate: '2024-03-15',
        visibility: 'public'
      },
      {
        npcId,
        sourceType: 'read',
        knowledgeDate: '2024-03-16',
        visibility: 'restricted'
      }
    ]),
    /npcId duplicado/
  );
  assert.throws(
    () => validateDocumentMetadata({
      documentType: 'unknown',
      eventId: 'case-1',
      knowledgeBindings: []
    }),
    /documentType é inválido/
  );
});
