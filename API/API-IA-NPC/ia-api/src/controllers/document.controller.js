import mongoose from 'mongoose';
import Document from '../models/document.model.js';
import Npc from '../models/npc.model.js';
import documentIngestionService from '../services/documentIngestion.service.js';
import {
  getBindingNpcIds,
  validateDocumentMetadata
} from '../services/knowledgeMetadata.service.js';
import fs from 'fs';

const isValidObjectId = id => mongoose.Types.ObjectId.isValid(id);
const PUBLIC_PROJECTION = '-path -processedPath -knowledgeBindings -aiMetadata';

const removeFileIfPresent = filePath => {
  if (filePath && fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
};

const bindingReferenceIds = bindings => Array.from(new Set(
  bindings.flatMap(binding => [
    binding.npcId,
    binding.sourceNpcId
  ]).filter(Boolean).map(String)
));

const findMissingNpcIds = async bindings => {
  const ids = bindingReferenceIds(bindings);
  const found = await Npc.find({ _id: { $in: ids } }).select('_id');
  const foundSet = new Set(found.map(item => item._id.toString()));
  return ids.filter(id => !foundSet.has(id));
};

const syncNpcDocumentLinks = async (documentId, previousNpcIds, nextNpcIds) => {
  const previousSet = new Set((previousNpcIds || []).map(String));
  const nextSet = new Set((nextNpcIds || []).map(String));
  const removed = Array.from(previousSet).filter(id => !nextSet.has(id));
  const added = Array.from(nextSet).filter(id => !previousSet.has(id));

  await Promise.all([
    ...added.map(npcId =>
      Npc.findByIdAndUpdate(npcId, { $addToSet: { allowedDocuments: documentId } })
    ),
    ...removed.map(npcId =>
      Npc.findByIdAndUpdate(npcId, { $pull: { allowedDocuments: documentId } })
    )
  ]);
};

const scheduleIngestion = documentId => {
  setImmediate(() => {
    documentIngestionService.ingestDocument(documentId.toString())
      .catch(error => console.error('Erro na ingestão em background:', error.message));
  });
};

export const uploadDocument = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Nenhum arquivo foi enviado' });
    }

    const { title, documentType, eventId, tags, knowledgeBindings } = req.body;
    if (!title) {
      removeFileIfPresent(req.file.path);
      return res.status(400).json({ error: 'Título é obrigatório' });
    }

    let metadata;
    try {
      metadata = validateDocumentMetadata({
        documentType,
        eventId,
        tags,
        knowledgeBindings
      });
    } catch (error) {
      removeFileIfPresent(req.file.path);
      return res.status(400).json({ error: error.message });
    }

    const missingNpcIds = await findMissingNpcIds(metadata.knowledgeBindings);
    if (missingNpcIds.length > 0) {
      removeFileIfPresent(req.file.path);
      return res.status(404).json({
        error: 'NPCs não encontrados',
        missingNpcIds
      });
    }

    const allowedNpcIds = getBindingNpcIds(metadata.knowledgeBindings);
    const document = await Document.create({
      title: title.trim(),
      originalName: req.file.originalname,
      path: req.file.path,
      ...metadata,
      allowedNpcIds,
      status: 'pending',
      progress: 0,
      fileSize: req.file.size,
      mimeType: req.file.mimetype
    });
    await syncNpcDocumentLinks(document._id, [], allowedNpcIds);
    scheduleIngestion(document._id);

    return res.status(202).json({
      message: 'Documento enviado e enriquecimento contextual agendado',
      document: {
        id: document._id,
        title: document.title,
        status: document.status,
        createdAt: document.createdAt
      }
    });
  } catch (error) {
    if (req.file && !res.headersSent) {
      removeFileIfPresent(req.file.path);
    }
    console.error('Erro ao fazer upload:', error.message);
    return res.status(500).json({ error: 'Erro ao fazer upload do documento' });
  }
};

export const listDocuments = async (req, res) => {
  try {
    const filter = req.query.status ? { status: req.query.status } : {};
    const documents = await Document.find(filter)
      .populate('allowedNpcIds', 'name')
      .select(PUBLIC_PROJECTION);
    return res.status(200).json({ count: documents.length, documents });
  } catch (error) {
    return res.status(500).json({ error: 'Erro ao listar documentos' });
  }
};

export const getDocumentById = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'ID de documento inválido' });
    }
    const document = await Document.findById(req.params.id)
      .populate('allowedNpcIds', 'name')
      .select(PUBLIC_PROJECTION);
    if (!document) {
      return res.status(404).json({ error: 'Documento não encontrado' });
    }
    return res.status(200).json(document);
  } catch (error) {
    return res.status(500).json({ error: 'Erro ao obter documento' });
  }
};

export const updateDocument = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: 'ID de documento inválido' });
    }

    const current = await Document.findById(id);
    if (!current) {
      return res.status(404).json({ error: 'Documento não encontrado' });
    }
    if (['pending', 'processing'].includes(current.status)) {
      return res.status(409).json({ error: 'Documento já está em processamento' });
    }

    let metadata;
    try {
      metadata = validateDocumentMetadata({
        documentType: req.body.documentType ?? current.documentType,
        eventId: req.body.eventId ?? current.eventId,
        tags: req.body.tags ?? current.tags,
        knowledgeBindings: req.body.knowledgeBindings ?? current.knowledgeBindings
      });
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }

    const missingNpcIds = await findMissingNpcIds(metadata.knowledgeBindings);
    if (missingNpcIds.length > 0) {
      return res.status(404).json({ error: 'NPCs não encontrados', missingNpcIds });
    }

    const previousNpcIds = current.allowedNpcIds.map(String);
    const allowedNpcIds = getBindingNpcIds(metadata.knowledgeBindings);
    const document = await Document.findByIdAndUpdate(
      id,
      {
        title: req.body.title?.trim() || current.title,
        ...metadata,
        allowedNpcIds,
        status: 'pending',
        processingStage: null,
        progress: 0,
        errorMessage: null
      },
      { returnDocument: 'after', runValidators: true }
    ).select(PUBLIC_PROJECTION);

    await syncNpcDocumentLinks(document._id, previousNpcIds, allowedNpcIds);
    scheduleIngestion(document._id);

    return res.status(202).json({
      message: 'Documento atualizado e reprocessamento agendado',
      document
    });
  } catch (error) {
    console.error('Erro ao atualizar documento:', error.message);
    return res.status(500).json({ error: 'Erro ao atualizar documento' });
  }
};

export const getDocumentStatus = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'ID de documento inválido' });
    }
    const document = await Document.findById(req.params.id)
      .select('title status processingStage progress attempts errorMessage createdAt updatedAt processingStartedAt processingCompletedAt');
    if (!document) {
      return res.status(404).json({ error: 'Documento não encontrado' });
    }
    return res.status(200).json({
      id: document._id,
      title: document.title,
      status: document.status,
      processingStage: document.processingStage,
      progress: document.progress,
      attempts: document.attempts,
      errorMessage: document.errorMessage || null,
      processingStartedAt: document.processingStartedAt || null,
      processingCompletedAt: document.processingCompletedAt || null,
      createdAt: document.createdAt,
      updatedAt: document.updatedAt
    });
  } catch (error) {
    return res.status(500).json({ error: 'Erro ao obter status' });
  }
};

export const reprocessDocument = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'ID de documento inválido' });
    }
    const document = await Document.findById(req.params.id);
    if (!document) {
      return res.status(404).json({ error: 'Documento não encontrado' });
    }
    if (['pending', 'processing'].includes(document.status)) {
      return res.status(409).json({ error: 'Documento já está em processamento' });
    }

    document.status = 'pending';
    document.processingStage = null;
    document.progress = 0;
    document.errorMessage = null;
    await document.save();
    scheduleIngestion(document._id);

    return res.status(202).json({
      message: 'Reprocessamento contextual agendado',
      document: { id: document._id, status: document.status }
    });
  } catch (error) {
    return res.status(500).json({ error: 'Erro ao reprocessar documento' });
  }
};

export const getDocumentEnrichment = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: 'ID de documento inválido' });
    }
    if (req.query.npcId && !isValidObjectId(req.query.npcId)) {
      return res.status(400).json({ error: 'ID de NPC inválido' });
    }

    const document = await Document.findById(id)
      .populate('knowledgeBindings.npcId', 'name')
      .populate('knowledgeBindings.sourceNpcId', 'name');
    if (!document) {
      return res.status(404).json({ error: 'Documento não encontrado' });
    }

    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100);
    const page = await documentIngestionService.getDocumentEnrichment(id, {
      npcId: req.query.npcId || null,
      cursor: req.query.cursor || null,
      limit
    });

    return res.status(200).json({
      document: {
        id: document._id,
        title: document.title,
        documentType: document.documentType,
        eventId: document.eventId,
        tags: document.tags,
        knowledgeBindings: document.knowledgeBindings,
        aiMetadata: document.aiMetadata
      },
      chunks: page.points.map(point => ({ id: point.id, ...point.payload })),
      nextCursor: page.nextCursor
    });
  } catch (error) {
    console.error('Erro ao consultar enrichment:', error.message);
    return res.status(500).json({ error: 'Erro ao consultar enrichment' });
  }
};

export const deleteDocument = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: 'ID de documento inválido' });
    }
    const document = await Document.findById(id);
    if (!document) {
      return res.status(404).json({ error: 'Documento não encontrado' });
    }

    await syncNpcDocumentLinks(document._id, document.allowedNpcIds, []);
    await documentIngestionService.deleteDocumentVectors(document._id.toString());
    await Document.findByIdAndDelete(id);
    if (document.path && fs.existsSync(document.path) && !document.path.includes('fixtures/')) {
      fs.unlinkSync(document.path);
    }
    return res.status(200).json({ message: 'Documento deletado com sucesso' });
  } catch (error) {
    return res.status(500).json({ error: 'Erro ao deletar documento' });
  }
};
