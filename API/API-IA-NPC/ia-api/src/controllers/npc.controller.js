import mongoose from 'mongoose';
import Npc from '../models/npc.model.js';
import Document from '../models/document.model.js';
import documentIngestionService from '../services/documentIngestion.service.js';
import { normalizeKnowledgeBindings } from '../services/knowledgeMetadata.service.js';

const isValidObjectId = id => mongoose.Types.ObjectId.isValid(id);
const parseArray = (value, fieldName) => {
  if (value === undefined) {
    return [];
  }
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      // A mensagem uniforme é lançada abaixo.
    }
  }
  throw new Error(`${fieldName} deve ser um array`);
};

const normalizeKnowledgeDocuments = (value, npcId) => {
  const items = parseArray(value, 'documents');
  const seen = new Set();
  return items.map((item, index) => {
    if (!item || typeof item !== 'object' || !isValidObjectId(item.documentId)) {
      throw new Error(`documents[${index}].documentId deve ser um ObjectId válido`);
    }
    const documentId = item.documentId.toString();
    if (seen.has(documentId)) {
      throw new Error(`documents contém documentId duplicado: ${documentId}`);
    }
    seen.add(documentId);
    const [binding] = normalizeKnowledgeBindings([{
      npcId: npcId.toString(),
      sourceType: item.sourceType,
      sourceNpcId: item.sourceNpcId,
      knowledgeDate: item.knowledgeDate,
      visibility: item.visibility
    }]);
    return { documentId, binding };
  });
};

const findMissingReferences = async knowledgeDocuments => {
  const documentIds = knowledgeDocuments.map(item => item.documentId);
  const sourceNpcIds = knowledgeDocuments
    .map(item => item.binding.sourceNpcId)
    .filter(Boolean);
  const [documents, sourceNpcs] = await Promise.all([
    Document.find({ _id: { $in: documentIds } }).select('_id'),
    Npc.find({ _id: { $in: sourceNpcIds } }).select('_id')
  ]);
  const documentSet = new Set(documents.map(item => item._id.toString()));
  const npcSet = new Set(sourceNpcs.map(item => item._id.toString()));
  return {
    missingDocumentIds: documentIds.filter(id => !documentSet.has(id)),
    missingNpcIds: sourceNpcIds.filter(id => !npcSet.has(id))
  };
};

const scheduleIngestion = documentId => {
  setImmediate(() => {
    documentIngestionService.reprocessDocument(documentId.toString())
      .catch(error => console.error('Erro ao reprocessar documento:', error.message));
  });
};

const applyNpcKnowledgeDocuments = async (npc, nextItems) => {
  const nextByDocument = new Map(nextItems.map(item => [item.documentId, item.binding]));
  const previousIds = npc.allowedDocuments.map(String);
  const nextIds = Array.from(nextByDocument.keys());
  const removedIds = previousIds.filter(id => !nextByDocument.has(id));
  const touchedIds = Array.from(new Set([...previousIds, ...nextIds]));

  const currentDocuments = await Document.find({ _id: { $in: touchedIds } });
  const byId = new Map(currentDocuments.map(document => [document._id.toString(), document]));

  const orphaned = removedIds.filter(documentId => {
    const document = byId.get(documentId);
    return document && document.knowledgeBindings.length === 1 &&
      document.knowledgeBindings[0].npcId.toString() === npc._id.toString();
  });
  if (orphaned.length > 0) {
    const error = new Error('A operação deixaria documentos sem vínculo de conhecimento');
    error.status = 409;
    error.documentIds = orphaned;
    throw error;
  }

  for (const documentId of touchedIds) {
    const document = byId.get(documentId);
    if (!document) {
      continue;
    }

    const otherBindings = document.knowledgeBindings
      .filter(binding => binding.npcId.toString() !== npc._id.toString())
      .map(binding => binding.toObject ? binding.toObject() : binding);
    const nextBinding = nextByDocument.get(documentId);
    document.knowledgeBindings = nextBinding
      ? [...otherBindings, nextBinding]
      : otherBindings;
    document.allowedNpcIds = document.knowledgeBindings.map(binding => binding.npcId);
    document.status = 'pending';
    document.processingStage = null;
    document.progress = 0;
    document.errorMessage = null;
    await document.save();
    scheduleIngestion(document._id);
  }

  npc.allowedDocuments = nextIds;
  await npc.save();
};

export const createNPC = async (req, res) => {
  try {
    const { name, description, personality } = req.body;
    if (!name || !description || !personality) {
      return res.status(400).json({
        error: 'Nome, descrição e personalidade são obrigatórios'
      });
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'allowedDocuments')) {
      return res.status(400).json({
        error: 'allowedDocuments não é mais aceito; use knowledgeDocuments'
      });
    }

    const npc = new Npc({ name, description, personality, allowedDocuments: [] });
    let knowledgeDocuments;
    try {
      knowledgeDocuments = normalizeKnowledgeDocuments(
        req.body.knowledgeDocuments || [],
        npc._id
      );
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }

    const missing = await findMissingReferences(knowledgeDocuments);
    if (missing.missingDocumentIds.length || missing.missingNpcIds.length) {
      return res.status(404).json({ error: 'Referências não encontradas', ...missing });
    }

    await npc.save();
    if (knowledgeDocuments.length > 0) {
      await applyNpcKnowledgeDocuments(npc, knowledgeDocuments);
    }
    await npc.populate('allowedDocuments', 'title originalName');

    return res.status(201).json({ message: 'NPC criado com sucesso', npc });
  } catch (error) {
    return res.status(500).json({ error: 'Erro ao criar NPC' });
  }
};

export const listNPCs = async (req, res) => {
  try {
    const npcs = await Npc.find().populate('allowedDocuments', 'title originalName');
    return res.status(200).json({ count: npcs.length, npcs });
  } catch (error) {
    return res.status(500).json({ error: 'Erro ao listar NPCs' });
  }
};

export const getNPCById = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'ID de NPC inválido' });
    }
    const npc = await Npc.findById(req.params.id)
      .populate('allowedDocuments', 'title originalName');
    if (!npc) {
      return res.status(404).json({ error: 'NPC não encontrado' });
    }
    return res.status(200).json(npc);
  } catch (error) {
    return res.status(500).json({ error: 'Erro ao obter NPC' });
  }
};

export const updateNPC = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'ID de NPC inválido' });
    }
    const fields = {};
    for (const field of ['name', 'description', 'personality']) {
      if (req.body[field] !== undefined) {
        fields[field] = req.body[field];
      }
    }
    const npc = await Npc.findByIdAndUpdate(
      req.params.id,
      fields,
      { returnDocument: 'after', runValidators: true }
    ).populate('allowedDocuments', 'title originalName');
    if (!npc) {
      return res.status(404).json({ error: 'NPC não encontrado' });
    }
    return res.status(200).json({ message: 'NPC atualizado com sucesso', npc });
  } catch (error) {
    return res.status(500).json({ error: 'Erro ao atualizar NPC' });
  }
};

export const updateNPCDocuments = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: 'ID de NPC inválido' });
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'documentIds')) {
      return res.status(400).json({
        error: 'documentIds não é mais aceito; use documents com metadados completos'
      });
    }

    const npc = await Npc.findById(id);
    if (!npc) {
      return res.status(404).json({ error: 'NPC não encontrado' });
    }

    let knowledgeDocuments;
    try {
      knowledgeDocuments = normalizeKnowledgeDocuments(req.body.documents, npc._id);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
    const missing = await findMissingReferences(knowledgeDocuments);
    if (missing.missingDocumentIds.length || missing.missingNpcIds.length) {
      return res.status(404).json({ error: 'Referências não encontradas', ...missing });
    }

    await applyNpcKnowledgeDocuments(npc, knowledgeDocuments);
    await npc.populate('allowedDocuments', 'title originalName');
    return res.status(202).json({
      message: 'Conhecimento do NPC atualizado e reprocessamento agendado',
      npc
    });
  } catch (error) {
    if (error.status === 409) {
      return res.status(409).json({ error: error.message, documentIds: error.documentIds });
    }
    return res.status(500).json({ error: 'Erro ao atualizar documentos do NPC' });
  }
};

export const deleteNPC = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({ error: 'ID de NPC inválido' });
    }
    const npc = await Npc.findById(id);
    if (!npc) {
      return res.status(404).json({ error: 'NPC não encontrado' });
    }

    const documents = await Document.find({ 'knowledgeBindings.npcId': id });
    const orphaned = documents
      .filter(document => document.knowledgeBindings.length === 1)
      .map(document => document._id);
    if (orphaned.length > 0) {
      return res.status(409).json({
        error: 'Reassocie ou remova os documentos antes de deletar este NPC',
        documentIds: orphaned
      });
    }

    for (const document of documents) {
      document.knowledgeBindings = document.knowledgeBindings
        .filter(binding => binding.npcId.toString() !== id);
      document.allowedNpcIds = document.knowledgeBindings.map(binding => binding.npcId);
      document.status = 'pending';
      document.progress = 0;
      await document.save();
      scheduleIngestion(document._id);
    }
    await Npc.findByIdAndDelete(id);
    return res.status(200).json({ message: 'NPC deletado com sucesso' });
  } catch (error) {
    return res.status(500).json({ error: 'Erro ao deletar NPC' });
  }
};
