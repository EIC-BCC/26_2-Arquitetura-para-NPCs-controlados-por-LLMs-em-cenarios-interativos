import documentIngestionService from './documentIngestion.service.js';
import ragIntelligenceService, {
  buildSearchQuery
} from './ragIntelligence.service.js';
import Document from '../models/document.model.js';

const readPositiveInteger = (name, fallback) => {
  const value = Number.parseInt(process.env[name], 10);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};

export const formatChunkForPrompt = chunk => {
  const visibilityRule = chunk.visibility === 'restricted'
    ? '[CONHECIMENTO RESTRITO: use somente quando diretamente relevante e revele apenas o necessário.]'
    : '[CONHECIMENTO PÚBLICO]';

  return [
    visibilityRule,
    `Origem do conhecimento: ${chunk.sourceType}`,
    `Data do conhecimento: ${chunk.knowledgeDate}`,
    `Contexto do trecho: ${chunk.context}`,
    `Trecho original: ${chunk.text}`
  ].join('\n');
};

class RAGService {
  async retrieveContext(query, npc, documentIds = [], history = [], limit = 5) {
    let allowedDocumentIds = documentIds;
    if (!documentIds || documentIds.length === 0) {
      const docs = await Document.find({
        allowedNpcIds: npc._id,
        status: 'processed'
      }).select('_id');
      allowedDocumentIds = docs.map(doc => doc._id.toString());
    }

    if (allowedDocumentIds.length === 0) {
      return {
        context: '',
        sources: [],
        chunks: [],
        queryAnalysis: null
      };
    }

    const queryAnalysis = await ragIntelligenceService.analyzeQuery(query, history, npc);
    const searchQuery = buildSearchQuery(queryAnalysis);
    const rerankCandidates = readPositiveInteger('RAG_RERANK_CANDIDATES', 20);
    const candidates = await documentIngestionService.searchRelevantChunks(
      searchQuery,
      npc._id.toString(),
      allowedDocumentIds,
      rerankCandidates
    );
    const chunks = await ragIntelligenceService.rerank(
      query,
      queryAnalysis,
      candidates,
      limit,
      npc
    );

    const context = chunks.map(formatChunkForPrompt).join('\n\n---\n\n');
    const sourceSet = new Set(chunks.map(chunk => chunk.documentId));
    const sources = await Document.find({
      _id: { $in: Array.from(sourceSet) }
    }).select('title originalName');

    return {
      context,
      sources: sources.map(doc => ({
        id: doc._id.toString(),
        title: doc.title,
        originalName: doc.originalName
      })),
      chunks: chunks.map(chunk => ({
        id: chunk.id,
        score: chunk.score,
        rerankScore: chunk.rerankScore ?? null,
        text: chunk.text,
        context: chunk.context,
        visibility: chunk.visibility,
        documentId: chunk.documentId
      })),
      queryAnalysis
    };
  }
}

export default new RAGService();
