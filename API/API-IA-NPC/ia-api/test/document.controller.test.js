import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  reprocessDocument,
  uploadDocument
} from '../src/controllers/document.controller.js';
import Document from '../src/models/document.model.js';

const createResponse = () => ({
  statusCode: 200,
  payload: null,
  headersSent: false,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(value) {
    this.payload = value;
    this.headersSent = true;
    return this;
  }
});

test('upload inválido remove o arquivo salvo pelo Multer', async () => {
  const filePath = path.join(os.tmpdir(), `ia-api-invalid-${Date.now()}.txt`);
  fs.writeFileSync(filePath, 'conteúdo');
  const req = {
    file: {
      path: filePath,
      originalname: 'invalid.txt',
      size: 8,
      mimetype: 'text/plain'
    },
    body: {
      title: 'Documento inválido',
      documentType: 'unknown',
      eventId: 'case-1',
      knowledgeBindings: '[]'
    }
  };
  const res = createResponse();

  await uploadDocument(req, res);

  assert.equal(res.statusCode, 400);
  assert.match(res.payload.error, /documentType/);
  assert.equal(fs.existsSync(filePath), false);
});

test('reprocessamento concorrente retorna conflito', async () => {
  const original = Document.findById;
  Document.findById = async () => ({ status: 'processing' });
  const res = createResponse();

  try {
    await reprocessDocument(
      { params: { id: '64b7f4d2e2b7f70a12345678' } },
      res
    );
    assert.equal(res.statusCode, 409);
    assert.match(res.payload.error, /já está em processamento/);
  } finally {
    Document.findById = original;
  }
});
