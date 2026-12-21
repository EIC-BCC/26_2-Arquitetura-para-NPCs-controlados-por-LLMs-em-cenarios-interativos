import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { applyExtraction } from '../src/services/memoryExtraction.js';
import { dateKey, resolveDate, selectRecords } from '../src/services/memoryRetrieval.service.js';
import { memoryFilter, oldVersionFilter } from '../src/services/memoryVector.service.js';
import { validateSession } from '../src/middlewares/session.middleware.js';
import { leaseFilter, scopeOf } from '../src/services/chatMemory.service.js';
const messages = Array.from({ length: 6 }, (_, i) => ({ _id: `m${i}`, sequence: i + 1,
  role: i % 2 ? 'assistant' : 'user', content: 'fala', timestamp: new Date(2026, 0, 1, 12, i) }));
const conversation = { _id: 'c', sessionId: randomUUID(), playerId: 'p', npcId: 'n', version: 1,
  cursor: 0, records: [{ id: 'promise', type: 'promise', content: 'NPC prometeu uma pista', author: 'assistant', status: 'active' }] };
const output = () => ({ summary: 'O jogador afirmou encontrar uma chave.', operations: [], episodes: [] });
test('omissao preserva promessa e cursor aponta ultima mensagem incorporada', () => {
  const result = applyExtraction(conversation, messages, output());
  assert.equal(result.records[0].status, 'active'); assert.equal(result.cursor, 6); assert.equal(result.cursorMessageId, 'm5');
  assert.throws(() => applyExtraction({ ...conversation, cursor: 6 }, messages, output()), /sequência/);
});
test('operacoes requerem evidencia nova e transicoes validas', () => {
  const value = output();
  value.operations.push({ action: 'resolve', targetId: 'promise', content: 'NPC entregou a pista', author: 'assistant', type: 'promise', messageIds: ['m1'] });
  assert.equal(applyExtraction(conversation, messages, value).records[0].status, 'resolved');
  value.operations[0].messageIds = ['old'];
  assert.throws(() => applyExtraction(conversation, messages, value), /Evidência/);
  value.operations[0].messageIds = ['m1']; value.operations[0].targetId = 'inventado';
  assert.throws(() => applyExtraction(conversation, messages, value), /Transição/);
});
test('correcao preserva registro anterior e gera IDs reproduziveis', () => {
  const value = output(); value.operations.push({ action: 'correct', targetId: 'promise', content: 'NPC corrigiu a promessa', type: 'promise', author: 'assistant', messageIds: ['m3'] });
  const a = applyExtraction(conversation, messages, value); const b = applyExtraction(conversation, messages, value);
  assert.deepEqual(a, b); assert.equal(a.records[0].status, 'corrected'); assert.equal(a.records[1].replacesId, 'promise');
  assert.equal(conversation.records[0].status, 'active');
});
test('episodios preservam autoria e limite configuravel sem IDs inventados', () => {
  const value = output(); value.episodes = [{ content: 'Jogador afirmou ver a chave', type: 'claim', author: 'user', messageIds: ['m0'] }];
  assert.equal(applyExtraction(conversation, messages, value).episodes[0].author, 'user');
  value.episodes[0].author = 'assistant'; assert.throws(() => applyExtraction(conversation, messages, value), /Autoria/);
});
test('filtros obrigatorios isolam partida jogador NPC e versao; limpeza so versoes antigas', () => {
  const filter = memoryFilter(conversation);
  assert.deepEqual(filter.must.map(f => f.key), ['sessionId', 'playerId', 'npcId', 'version']);
  for (const key of ['sessionId', 'playerId', 'npcId', 'version']) assert.notDeepEqual(filter, memoryFilter({ ...conversation, [key]: key === 'version' ? 2 : 'outro' }));
  assert.deepEqual(oldVersionFilter({ ...conversation, version: 2 }).must[1].range, { lt: 2 });
  assert.throws(() => scopeOf('p', 'n'), /sessionId/);
});
test('reserva exige proprietario versao e prazo vigente', () => {
  const filter = leaseFilter(conversation, 'chatLease', 'owner');
  assert.equal(filter['chatLease.owner'], 'owner'); assert.equal(filter.version, 1);
  assert.ok(filter['chatLease.expiresAt'].$gt instanceof Date);
});
test('timezone considera virada local e rejeita data inexistente', () => {
  assert.equal(dateKey('2026-10-27T01:00:00Z', 'America/Sao_Paulo'), '2026-10-26');
  assert.equal(resolveDate('yesterday', new Date('2026-10-27T01:00:00Z')), '2026-10-25');
  assert.throws(() => resolveDate('2026-02-30'), /inválida/);
});
test('selecao limita contexto sem apagar registros ativos', () => {
  const records = Array.from({ length: 15 }, (_, i) => ({ content: i === 0 ? 'chave bronze' : 'outro', status: 'active', updatedAt: new Date(2026, 0, i + 1) }));
  assert.equal(selectRecords(records, 'chave')[0].content, 'chave bronze');
  assert.equal(selectRecords(records, 'chave').length, 10); assert.equal(records.length, 15);
});
test('contrato exige UUID em corpo ou query e normaliza caixa', () => {
  for (const sessionId of [undefined, '', 'x', ['x']]) {
    let status; const res = { status(v) { status = v; return this; }, json() {} };
    validateSession({ method: 'POST', body: { sessionId } }, res, () => assert.fail()); assert.equal(status, 400);
  }
  const id = randomUUID(); const req = { method: 'GET', query: { sessionId: id.toUpperCase() } };
  let called = false; validateSession(req, {}, () => { called = true; }); assert.ok(called); assert.equal(req.sessionId, id);
});
