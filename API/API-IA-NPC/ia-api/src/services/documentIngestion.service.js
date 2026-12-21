import { v4 as uuidv4 } from 'uuid';
import documentParserService from './documentParser.service.js';
import ollamaService from './ollama.service.js';
import qdrantService from './qdrant.service.js';
import contextualEnrichmentService, {
  mapWithConcurrency
} from './contextualEnrichment.service.js';
import {
  rankLexicalWithBm25,
  reciprocalRankFusion
} from './hybridSearch.service.js';
import Document from '../models/document.model.js';

const DOCUMENTS_COLLECTION = 'documents';
const readPositiveInteger = (name, fallback) => {
  const value = Number.parseInt(process.env[name], 10);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};
const readWeight = (name, fallback) => {
  const value = Number.parseFloat(process.env[name]);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};

class DocumentIngestionService {
  async _updateProgress(documentId, processingStage, progress) {
    await Document.findByIdAndUpdate(documentId, {
      status: 'processing',
      processingStage,
      progress,
      errorMessage: null
    });
  }

  async ingestDocument(documentId) {
    let vectorsMayExist = false;

    try {
      const document = await Document.findById(documentId)
        .populate('knowledgeBindings.npcId', 'name description')
        .populate('knowledgeBindings.sourceNpcId', 'name');
      if (!document) {
        throw new Error('Documento não encontrado para ingestão');
      }

      await Document.findByIdAndUpdate(documentId, {
        $set: {
          status: 'processing',
          processingStage: 'parsing',
          progress: 5,
          errorMessage: null,
          processingStartedAt: new Date(),
          processingCompletedAt: null
        },
        $inc: { attempts: 1 }
      });
      await qdrantService.createCollection(DOCUMENTS_COLLECTION);

      const rawText = await documentParserService.parseText(document.path);
      const documentText = documentParserService.normalizeText(rawText);
      const chunks = documentParserService.chunkText(documentText, 1000, 200);
      if (chunks.length === 0) {
        throw new Error('Documento não contém texto indexável');
      }

      const { aiMetadata, enrichedChunks } = await contextualEnrichmentService.enrich(
        document,
        documentText,
        chunks,
        (stage, progress) => this._updateProgress(documentId, stage, progress)
      );

      await this._updateProgress(documentId, 'embedding', 65);
      const concurrency = readPositiveInteger('CONTEXTUAL_CONCURRENCY', 2);
      const embeddings = await mapWithConcurrency(
        enrichedChunks,
        concurrency,
        chunk => ollamaService.generateEmbedding(chunk.contextualizedText)
      );

      const points = enrichedChunks.map((chunk, index) => ({
        id: uuidv4(),
        vector: embeddings[index],
        payload: {
          documentId: document._id.toString(),
          npcId: chunk.npcId,
          chunkIndex: chunk.chunkIndex,
          text: chunk.text,
          context: chunk.context,
          contextualizedText: chunk.contextualizedText,
          startIndex: chunk.startIndex,
          endIndex: chunk.endIndex,
          documentType: document.documentType,
          eventId: document.eventId,
          tags: document.tags,
          sourceType: chunk.binding.sourceType,
          sourceNpcId: chunk.binding.sourceNpcId,
          knowledgeDate: new Date(chunk.binding.knowledgeDate).toISOString(),
          visibility: chunk.binding.visibility,
          documentLabels: aiMetadata,
          chunkLabels: chunk.labels
        }
      }));

      await this._updateProgress(documentId, 'indexing', 85);
      await this.deleteDocumentVectors(documentId.toString());
      vectorsMayExist = true;

      const insertionBatchSize = readPositiveInteger('QDRANT_INSERT_BATCH_SIZE', 100);
      for (let index = 0; index < points.length; index += insertionBatchSize) {
        await qdrantService.insertVectors(
          DOCUMENTS_COLLECTION,
          points.slice(index, index + insertionBatchSize)
        );
      }

      await Document.findByIdAndUpdate(documentId, {
        status: 'processed',
        processingStage: null,
        progress: 100,
        processedPath: document.path,
        aiMetadata,
        errorMessage: null,
        processingCompletedAt: new Date()
      });

      return {
        success: true,
        documentId: documentId.toString(),
        sourceChunks: chunks.length,
        indexedPoints: points.length
      };
    } catch (error) {
      if (vectorsMayExist) {
        await this.deleteDocumentVectors(documentId.toString())
          .catch(cleanupError => console.error('Erro ao limpar vetores parciais:', cleanupError.message));
      }
      await Document.findByIdAndUpdate(documentId, {
        status: 'error',
        processingStage: null,
        progress: 0,
        errorMessage: error.message,
        processingCompletedAt: new Date()
      }).catch(updateError => console.error('Erro ao atualizar status:', updateError.message));

      console.error(`Erro ao ingerir documento ${documentId}:`, error.message);
      throw error;
    }
  }

  async reprocessDocument(documentId) {
    return this.ingestDocument(documentId);
  }

  async searchRelevantChunks(query, npcId, allowedDocumentIds = [], limit = 20) {
    const collectionExists = await qdrantService.collectionExists(DOCUMENTS_COLLECTION);
    if (!collectionExists) {
      throw new Error('Nenhum documento foi indexado no Qdrant. Execute a ingestao antes de testar o chat.');
    }

    const queryEmbedding = await ollamaService.generateEmbedding(query);
    const candidateMultiplier = readPositiveInteger('RAG_VECTOR_CANDIDATE_MULTIPLIER', 4);
    const lexicalScanLimit = readPositiveInteger('RAG_LEXICAL_SCAN_LIMIT', 1000);
    const candidateLimit = Math.max(limit, limit * candidateMultiplier);
    const vectorWeight = readWeight('RAG_VECTOR_WEIGHT', 0.6);
    const lexicalWeight = readWeight('RAG_LEXICAL_WEIGHT', 0.4);

    const vectorSearch = qdrantService.searchVectorsByNPCAndDocuments(
      DOCUMENTS_COLLECTION,
      queryEmbedding,
      npcId,
      allowedDocumentIds,
      candidateLimit
    );
    const lexicalSearch = qdrantService
      .scrollPointsByNPCAndDocuments(
        DOCUMENTS_COLLECTION,
        npcId,
        allowedDocumentIds,
        lexicalScanLimit
      )
      .then(points => ({ points, error: null }))
      .catch(error => ({ points: [], error }));

    const [vectorResults, lexicalOutcome] = await Promise.all([
      vectorSearch,
      lexicalSearch
    ]);
    if (lexicalOutcome.error) {
      console.warn('Busca lexical indisponível; usando busca vetorial:', lexicalOutcome.error.message);
    }

    const lexicalPoints = lexicalOutcome.points.map(point => ({
      ...point,
      payload: {
        ...point.payload,
        originalText: point.payload?.text || '',
        text: point.payload?.contextualizedText || point.payload?.text || ''
      }
    }));
    const lexicalResults = rankLexicalWithBm25(query, lexicalPoints, candidateLimit)
      .map(result => ({
        ...result,
        payload: {
          ...result.payload,
          text: result.payload.originalText
        }
      }));
    const results = reciprocalRankFusion(vectorResults, lexicalResults, limit, {
      vectorWeight,
      lexicalWeight
    });

    return results.map(result => ({
      id: String(result.id),
      score: result.score,
      vectorScore: result.vectorScore,
      lexicalScore: result.lexicalScore,
      ...result.payload,
      text: result.payload.text
    }));
  }

  async getDocumentEnrichment(documentId, options) {
    const exists = await qdrantService.collectionExists(DOCUMENTS_COLLECTION);
    if (!exists) {
      return { points: [], nextCursor: null };
    }
    return qdrantService.scrollDocumentEnrichment(
      DOCUMENTS_COLLECTION,
      documentId,
      options
    );
  }

  async deleteDocumentVectors(documentId) {
    const exists = await qdrantService.collectionExists(DOCUMENTS_COLLECTION);
    if (!exists) {
      return;
    }
    await qdrantService.deletePointsByDocument(DOCUMENTS_COLLECTION, documentId);
  }

  async getStats() {
    const exists = await qdrantService.collectionExists(DOCUMENTS_COLLECTION);
    const documentsCount = await Document.countDocuments({ status: 'processed' });
    return {
      collectionExists: exists,
      documentsProcessed: documentsCount
    };
  }
}

export default new DocumentIngestionService();
