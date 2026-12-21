import ollamaService from './ollama.service.js';
import {
  LABEL_FIELDS,
  normalizeLabels
} from './knowledgeMetadata.service.js';

const LABEL_PROPERTIES = Object.fromEntries(
  LABEL_FIELDS.map(field => [
    field,
    {
      type: 'array',
      maxItems: 2,
      items: { type: 'string', maxLength: 120 }
    }
  ])
);

const QUERY_SCHEMA = {
  type: 'object',
  properties: {
    standaloneQuery: { type: 'string', maxLength: 500 },
    directKnowledgeRequest: { type: 'boolean' },
    ...LABEL_PROPERTIES
  },
  required: ['standaloneQuery', 'directKnowledgeRequest', ...LABEL_FIELDS]
};

const RERANK_SCHEMA = {
  type: 'object',
  properties: {
    ranking: {
      type: 'array',
      maxItems: 20,
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          relevance: { type: 'number' },
          reason: { type: 'string', maxLength: 160 }
        },
        required: ['id', 'relevance', 'reason']
      }
    }
  },
  required: ['ranking']
};

const readPositiveInteger = (name, fallback) => {
  const value = Number.parseInt(process.env[name], 10);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};

const chatModel = () => process.env.LLM_MODEL || 'gpt-oss:120b-cloud';

export const buildSearchQuery = analysis => {
  const labels = LABEL_FIELDS.flatMap(field => analysis[field] || []);
  return [analysis.standaloneQuery, ...labels].filter(Boolean).join('\n');
};

class RagIntelligenceService {
  async analyzeQuery(query, history, npc) {
    const fallback = {
      standaloneQuery: query,
      directKnowledgeRequest: false,
      ...Object.fromEntries(LABEL_FIELDS.map(field => [field, []]))
    };

    if (process.env.RAG_LLM_QUERY_ANALYSIS === 'false') {
      const recentQuestions = (history || [])
        .filter(message => message.role === 'user' && typeof message.content === 'string')
        .slice(-2)
        .map(message => message.content.slice(0, 400));
      return { ...fallback, standaloneQuery: [query, ...recentQuestions].join('\n') };
    }

    try {
      const historyText = (history || [])
        .map(message => `${message.role}: ${message.content}`)
        .join('\n');
      const value = await ollamaService.generateStructured(
        `Transforme a mensagem atual em uma consulta autônoma para recuperação RAG.
Use o histórico somente para resolver referências e pronomes. Não responda à pergunta.
Extraia labels apoiadas pela consulta e indique se o jogador pede diretamente uma informação.

NPC: ${npc.name}
Histórico:
${historyText || '(vazio)'}

Mensagem atual:
${query}`,
        QUERY_SCHEMA,
        {
          model: process.env.QUERY_ANALYZER_MODEL || chatModel(),
          timeout: readPositiveInteger('RAG_AI_TIMEOUT_MS', readPositiveInteger('OLLAMA_STRUCTURED_TIMEOUT_MS', 300000)),
          attempts: readPositiveInteger('RAG_AI_MAX_RETRIES', 2),
          maxTokens: readPositiveInteger('QUERY_ANALYZER_MAX_TOKENS', 512)
        }
      );

      if (typeof value?.standaloneQuery !== 'string' || !value.standaloneQuery.trim()) {
        throw new Error('standaloneQuery ausente');
      }

      return {
        standaloneQuery: value.standaloneQuery.trim(),
        directKnowledgeRequest: Boolean(value.directKnowledgeRequest),
        ...normalizeLabels(value)
      };
    } catch (error) {
      console.warn('Query analyzer indisponível; usando consulta original:', error.message);
      return fallback;
    }
  }

  async rerank(query, analysis, candidates, limit, npc) {
    if (process.env.RAG_LLM_RERANK === 'false' || candidates.length <= 1) {
      return candidates.slice(0, limit);
    }

    try {
      const candidateText = candidates.map(candidate => `
<candidato id="${candidate.id}">
visibilidade: ${candidate.visibility}
origem: ${candidate.sourceType}
contexto: ${candidate.context}
trecho: ${candidate.text}
labels: ${JSON.stringify(candidate.chunkLabels || {})}
</candidato>`).join('\n');

      const value = await ollamaService.generateStructured(
        `Reranqueie chunks para responder à pergunta do jogador como o NPC indicado.
Priorize correspondência factual, entidades, objetos, locais, datas e evento.
Não invente IDs e não responda à pergunta. Chunks restricted podem ser relevantes,
mas devem ser tratados cautelosamente na resposta final.

NPC: ${npc.name}
Pergunta: ${query}
Consulta autônoma: ${analysis.standaloneQuery}
Pergunta direta: ${analysis.directKnowledgeRequest}

${candidateText}`,
        RERANK_SCHEMA,
        {
          model: process.env.RERANKER_MODEL || chatModel(),
          timeout: readPositiveInteger('RAG_AI_TIMEOUT_MS', readPositiveInteger('OLLAMA_STRUCTURED_TIMEOUT_MS', 300000)),
          attempts: readPositiveInteger('RAG_AI_MAX_RETRIES', 2),
          maxTokens: readPositiveInteger('RERANKER_MAX_TOKENS', 2048)
        }
      );

      if (!Array.isArray(value?.ranking)) {
        throw new Error('Ranking ausente');
      }

      const byId = new Map(candidates.map(candidate => [candidate.id, candidate]));
      const seen = new Set();
      const ordered = [];
      for (const item of value.ranking) {
        if (typeof item?.id !== 'string' || !byId.has(item.id) || seen.has(item.id)) {
          continue;
        }
        seen.add(item.id);
        ordered.push({
          ...byId.get(item.id),
          rerankScore: Number.isFinite(item.relevance) ? item.relevance : null,
          rerankReason: typeof item.reason === 'string' ? item.reason : ''
        });
      }

      for (const candidate of candidates) {
        if (!seen.has(candidate.id)) {
          ordered.push(candidate);
        }
      }
      return ordered.slice(0, limit);
    } catch (error) {
      console.warn('Reranker indisponível; usando ranking RRF:', error.message);
      return candidates.slice(0, limit);
    }
  }
}

export default new RagIntelligenceService();
