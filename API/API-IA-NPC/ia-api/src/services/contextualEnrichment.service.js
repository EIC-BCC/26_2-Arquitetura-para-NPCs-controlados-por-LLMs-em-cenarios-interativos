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

const DOCUMENT_METADATA_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', maxLength: 1200 },
    ...LABEL_PROPERTIES
  },
  required: ['summary', ...LABEL_FIELDS]
};

const SUMMARY_SCHEMA = {
  type: 'object',
  properties: { summary: { type: 'string', maxLength: 1200 } },
  required: ['summary']
};

const CONTEXT_BATCH_SCHEMA = {
  type: 'object',
  properties: {
    chunks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          chunkIndex: { type: 'integer' },
          context: { type: 'string', minLength: 1, maxLength: 800 },
          ...LABEL_PROPERTIES
        },
        required: ['chunkIndex', 'context', ...LABEL_FIELDS]
      }
    }
  },
  required: ['chunks']
};

const readPositiveInteger = (name, fallback) => {
  const value = Number.parseInt(process.env[name], 10);
  return Number.isInteger(value) && value > 0 ? value : fallback;
};

export const mapWithConcurrency = async (items, concurrency, mapper) => {
  const results = new Array(items.length);
  let nextIndex = 0;

  const worker = async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await mapper(items[index], index);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker())
  );
  return results;
};

const displayNpc = npc => npc?.name || npc?._id?.toString() || npc?.toString() || '';
const isoDate = value => new Date(value).toISOString();
const labelText = labels => LABEL_FIELDS
  .map(field => labels[field]?.length ? `${field}: ${labels[field].join(', ')}` : '')
  .filter(Boolean)
  .join('\n');

export const buildContextualizedText = ({
  document,
  binding,
  documentLabels,
  chunkLabels,
  context,
  text
}) => [
  `Tipo de documento: ${document.documentType}`,
  `Evento: ${document.eventId}`,
  document.tags?.length ? `Tags editoriais: ${document.tags.join(', ')}` : '',
  `Origem do conhecimento: ${binding.sourceType}`,
  `Data do conhecimento: ${isoDate(binding.knowledgeDate)}`,
  `Visibilidade: ${binding.visibility}`,
  documentLabels.summary ? `Resumo do documento: ${documentLabels.summary}` : '',
  labelText(documentLabels),
  `Contexto do trecho: ${context}`,
  labelText(chunkLabels),
  `Trecho original: ${text}`
].filter(Boolean).join('\n');

class ContextualEnrichmentService {
  _model() {
    return process.env.CONTEXTUALIZATION_MODEL || 'qwen3:4b';
  }

  async _generateValidated(prompt, schema, validator) {
    const attempts = readPositiveInteger('CONTEXTUAL_MAX_RETRIES', 3);
    let lastError;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        const value = await ollamaService.generateStructured(prompt, schema, {
          model: this._model(),
          attempts: 1
        });
        return validator(value);
      } catch (error) {
        lastError = error;
        if (attempt < attempts) {
          await new Promise(resolve => setTimeout(resolve, 500 * (2 ** (attempt - 1))));
        }
      }
    }

    throw new Error(`Enriquecimento inválido após ${attempts} tentativas: ${lastError.message}`);
  }

  async summarizeDocument(documentText) {
    const directLimit = readPositiveInteger('CONTEXTUAL_DIRECT_CHAR_LIMIT', 60000);
    if (documentText.length <= directLimit) {
      return '';
    }

    const segmentSize = Math.max(12000, Math.floor(directLimit / 3));
    let summaries = [];
    for (let start = 0; start < documentText.length; start += segmentSize) {
      const segment = documentText.slice(start, start + segmentSize);
      const result = await this._generateValidated(
        `Resuma fielmente o segmento abaixo, preservando pessoas, locais, objetos, eventos e datas. Responda apenas no schema solicitado.\n\n<segmento>\n${segment}\n</segmento>`,
        SUMMARY_SCHEMA,
        value => {
          if (typeof value?.summary !== 'string' || !value.summary.trim()) {
            throw new Error('Resumo hierárquico vazio');
          }
          return value.summary.trim();
        }
      );
      summaries.push(result);
    }

    while (summaries.join('\n').length > directLimit) {
      const next = [];
      for (let index = 0; index < summaries.length; index += 8) {
        const group = summaries.slice(index, index + 8).join('\n---\n');
        next.push(await this._generateValidated(
          `Consolide os resumos abaixo sem inventar fatos. Preserve nomes, locais, objetos, eventos e datas.\n\n${group}`,
          SUMMARY_SCHEMA,
          value => {
            if (typeof value?.summary !== 'string' || !value.summary.trim()) {
              throw new Error('Resumo consolidado vazio');
            }
            return value.summary.trim();
          }
        ));
      }
      summaries = next;
    }

    return summaries.join('\n---\n');
  }

  async extractDocumentMetadata(document, documentText, hierarchicalSummary = '') {
    const source = hierarchicalSummary || documentText;
    const prompt = `Analise o documento para uma Knowledge Base narrativa de NPC.
Não invente fatos. Extraia labels literais ou claramente sustentadas pelo texto.

Metadados editoriais:
- título: ${document.title}
- tipo: ${document.documentType}
- evento: ${document.eventId}
- tags: ${document.tags.join(', ')}

<documento>
${source}
</documento>

Produza um resumo factual e os arrays solicitados no schema.`;

    return this._generateValidated(prompt, DOCUMENT_METADATA_SCHEMA, value => {
      if (typeof value?.summary !== 'string' || !value.summary.trim()) {
        throw new Error('Resumo do documento vazio');
      }
      return {
        summary: value.summary.trim(),
        ...normalizeLabels(value)
      };
    });
  }

  _contextSource(documentText, chunks, batch, hierarchicalSummary) {
    if (!hierarchicalSummary) {
      return `<documento_completo>\n${documentText}\n</documento_completo>`;
    }

    const indexes = new Set();
    for (const chunk of batch) {
      indexes.add(Math.max(0, chunk.chunkIndex - 1));
      indexes.add(chunk.chunkIndex);
      indexes.add(Math.min(chunks.length - 1, chunk.chunkIndex + 1));
    }
    const neighborhood = Array.from(indexes)
      .sort((left, right) => left - right)
      .map(index => `[chunk ${index}] ${chunks[index].text}`)
      .join('\n');

    return `<resumo_global>\n${hierarchicalSummary}\n</resumo_global>
<trechos_vizinhos>
${neighborhood}
</trechos_vizinhos>`;
  }

  async contextualize(document, documentText, chunks, documentLabels, hierarchicalSummary) {
    const batchSize = readPositiveInteger('CONTEXTUAL_BATCH_SIZE', 5);
    const concurrency = readPositiveInteger('CONTEXTUAL_CONCURRENCY', 2);
    const indexedChunks = chunks.map((chunk, chunkIndex) => ({ ...chunk, chunkIndex }));
    const batches = [];
    for (let index = 0; index < indexedChunks.length; index += batchSize) {
      batches.push(indexedChunks.slice(index, index + batchSize));
    }

    const tasks = document.knowledgeBindings.flatMap(binding =>
      batches.map(batch => ({ binding, batch }))
    );

    const results = await mapWithConcurrency(tasks, concurrency, async ({ binding, batch }) => {
      const prompt = `Contextualize cada chunk para melhorar recuperação RAG.
Cada contexto deve ter aproximadamente 50–100 tokens, situar o trecho no documento
e considerar como o NPC adquiriu o conhecimento. Não invente fatos.

NPC detentor: ${displayNpc(binding.npcId)}
Origem: ${binding.sourceType}
NPC fonte: ${displayNpc(binding.sourceNpcId) || 'não aplicável'}
Data: ${isoDate(binding.knowledgeDate)}
Visibilidade: ${binding.visibility}
Documento: ${document.title}
Tipo: ${document.documentType}
Evento: ${document.eventId}
Resumo: ${documentLabels.summary}

${this._contextSource(documentText, indexedChunks, batch, hierarchicalSummary)}

<chunks>
${batch.map(chunk => `[chunk ${chunk.chunkIndex}]\n${chunk.text}`).join('\n---\n')}
</chunks>

Retorne exatamente um item para cada chunk e extraia labels específicas de cada trecho.`;

      const batchSchema = {
        ...CONTEXT_BATCH_SCHEMA,
        properties: {
          chunks: {
            ...CONTEXT_BATCH_SCHEMA.properties.chunks,
            minItems: batch.length,
            maxItems: batch.length,
            items: {
              ...CONTEXT_BATCH_SCHEMA.properties.chunks.items,
              properties: {
                ...CONTEXT_BATCH_SCHEMA.properties.chunks.items.properties,
                chunkIndex: { type: 'integer', enum: batch.map(chunk => chunk.chunkIndex) }
              }
            }
          }
        }
      };
      const contextualized = await this._generateValidated(
        prompt,
        batchSchema,
        value => {
          if (!Array.isArray(value?.chunks) || value.chunks.length !== batch.length) {
            throw new Error('Quantidade de chunks contextualizados é inválida');
          }
          const byIndex = new Map(value.chunks.map(item => [item.chunkIndex, item]));
          return batch.map(chunk => {
            const item = byIndex.get(chunk.chunkIndex);
            if (!item || typeof item.context !== 'string' || !item.context.trim()) {
              throw new Error(`Contexto ausente para chunk ${chunk.chunkIndex}`);
            }
            return {
              ...chunk,
              npcId: binding.npcId?._id?.toString() || binding.npcId.toString(),
              binding: {
                sourceType: binding.sourceType,
                sourceNpcId: binding.sourceNpcId?._id?.toString() ||
                  binding.sourceNpcId?.toString() || null,
                knowledgeDate: binding.knowledgeDate,
                visibility: binding.visibility
              },
              context: item.context.trim(),
              labels: normalizeLabels(item)
            };
          });
        }
      );

      return contextualized;
    });

    return results.flat().map(item => ({
      ...item,
      contextualizedText: buildContextualizedText({
        document,
        binding: item.binding,
        documentLabels,
        chunkLabels: item.labels,
        context: item.context,
        text: item.text
      })
    }));
  }

  async enrich(document, documentText, chunks, onProgress = async () => {}) {
    await onProgress('summarizing', 20);
    const hierarchicalSummary = await this.summarizeDocument(documentText);
    await onProgress('labeling', 30);
    const aiMetadata = await this.extractDocumentMetadata(
      document,
      documentText,
      hierarchicalSummary
    );
    await onProgress('contextualizing', 40);
    const enrichedChunks = await this.contextualize(
      document,
      documentText,
      chunks,
      aiMetadata,
      hierarchicalSummary
    );

    return { aiMetadata, enrichedChunks };
  }
}

export default new ContextualEnrichmentService();
