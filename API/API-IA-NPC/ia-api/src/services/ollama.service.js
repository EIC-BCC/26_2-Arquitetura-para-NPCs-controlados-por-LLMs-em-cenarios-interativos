import { beginUsage } from './usageMetrics.js';
import axios from 'axios';

const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const LLM_MODEL = process.env.LLM_MODEL || 'gpt-oss:120b-cloud';
const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL || 'nomic-embed-text';
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

const isCloudModel = model => typeof model === 'string' && model.endsWith('-cloud');

const parseJsonResponse = content => {
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Ollama retornou uma resposta JSON vazia');
  }

  const trimmed = content.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return JSON.parse(fenced ? fenced[1] : trimmed);
};

const validateSchema = (value, schema, path = '$') => {
  if (!schema || typeof schema !== 'object') return;

  const matchesType = {
    object: candidate => candidate !== null && typeof candidate === 'object' && !Array.isArray(candidate),
    array: Array.isArray,
    string: candidate => typeof candidate === 'string',
    number: candidate => typeof candidate === 'number' && Number.isFinite(candidate),
    integer: Number.isInteger,
    boolean: candidate => typeof candidate === 'boolean'
  };

  if (schema.type && (!matchesType[schema.type] || !matchesType[schema.type](value))) {
    throw new Error(`${path} deve ser do tipo ${schema.type}`);
  }
  if (schema.enum && !schema.enum.includes(value)) {
    throw new Error(`${path} possui valor fora do enum`);
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      throw new Error(`${path} deve ter ao menos ${schema.minLength} caracteres`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      throw new Error(`${path} excede ${schema.maxLength} caracteres`);
    }
  }
  if (Array.isArray(value)) {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      throw new Error(`${path} excede ${schema.maxItems} itens`);
    }
    value.forEach((item, index) => validateSchema(item, schema.items, `${path}[${index}]`));
  }
  if (schema.type === 'object') {
    for (const required of schema.required || []) {
      if (!Object.hasOwn(value, required)) {
        throw new Error(`${path}.${required} é obrigatório`);
      }
    }
    for (const [key, propertySchema] of Object.entries(schema.properties || {})) {
      if (Object.hasOwn(value, key)) {
        validateSchema(value[key], propertySchema, `${path}.${key}`);
      }
    }
  }
};

class OllamaService {
  _formatOllamaError(error) {
    const status = error.response?.status;
    const data = error.response?.data;
    const ollamaMessage = typeof data === 'string' ? data : data?.error;

    if (status && ollamaMessage) {
      return `HTTP ${status}: ${ollamaMessage}`;
    }

    if (status) {
      return `HTTP ${status}: ${error.message}`;
    }

    return error.message;
  }

  /**
   * Gera uma resposta usando o modelo LLM
   * @param {string} prompt - O prompt a ser enviado
   * @returns {Promise<string>} - A resposta gerada
   */
  async generateResponse(prompt, { signal } = {}) {
    const finishUsage = beginUsage('generation', LLM_MODEL);
    try {
      const configuredMaxTokens = Number.parseInt(
        process.env.OLLAMA_RESPONSE_MAX_TOKENS,
        10
      );
      const maxTokens = Number.isInteger(configuredMaxTokens) && configuredMaxTokens > 0
        ? configuredMaxTokens
        : 512;
      const response = await axios.post(`${OLLAMA_URL}/api/generate`, {
        model: LLM_MODEL,
        prompt: prompt,
        stream: false,
        think: isCloudModel(LLM_MODEL) ? 'low' : false,
        options: {
          temperature: 0.7,
          top_p: 0.9,
          top_k: 40,
          num_predict: maxTokens
        }
      }, { signal, timeout: Number(process.env.CHAT_TIMEOUT_MS) || 180000 });
      finishUsage(response.data);
      return response.data.response.trim();
    } catch (error) {
      const formattedError = this._formatOllamaError(error);
      console.error('Erro ao gerar resposta no Ollama:', formattedError);
      console.error('Tamanho do prompt enviado ao Ollama:', prompt.length);
      throw new Error(`Falha ao gerar resposta: ${formattedError}`);
    }
  }

  /**
   * Gera e valida uma resposta JSON usando Structured Outputs do Ollama local.
   */
  async generateStructured(
    prompt,
    schema,
    {
      model = process.env.CONTEXTUALIZATION_MODEL || 'qwen3:4b',
      attempts = 3,
      timeout = Number.parseInt(process.env.OLLAMA_STRUCTURED_TIMEOUT_MS, 10) || 300000,
      signal,
      maxTokens: requestedMaxTokens
    } = {}
  ) {
    let lastError;
    const configuredMaxTokens = Number.parseInt(
      process.env.OLLAMA_STRUCTURED_MAX_TOKENS,
      10
    );
    const maxTokens = Number.isInteger(requestedMaxTokens) && requestedMaxTokens > 0
      ? requestedMaxTokens
      : Number.isInteger(configuredMaxTokens) && configuredMaxTokens > 0
        ? configuredMaxTokens
        : 2048;
    const cloudModel = isCloudModel(model);
    const schemaPrompt = cloudModel
      ? `${prompt}\n\nResponda exclusivamente com um objeto JSON válido, sem Markdown ou explicações. O objeto deve obedecer exatamente a este JSON Schema:\n${JSON.stringify(schema)}`
      : prompt;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const finishUsage = beginUsage('structured', model);
      try {
        const requestBody = {
          model,
          stream: false,
          think: cloudModel ? 'low' : false,
          messages: [{ role: 'user', content: schemaPrompt }],
          options: {
            temperature: 0,
            num_predict: maxTokens
          }
        };
        if (!cloudModel) {
          requestBody.format = schema;
        }
        const response = await axios.post(
          `${OLLAMA_URL}/api/chat`,
          requestBody,
          { timeout, signal }
        );

        finishUsage(response.data);
        const content = response.data?.message?.content;
        const value = parseJsonResponse(content);
        validateSchema(value, schema);
        return value;
      } catch (error) {
        lastError = error;
        if (signal?.aborted) throw error;
        if (attempt < attempts) {
          await delay(500 * (2 ** (attempt - 1)));
        }
      }
    }

    const formattedError = this._formatOllamaError(lastError);
    throw new Error(`Falha na geração estruturada após ${attempts} tentativas: ${formattedError}`);
  }

  /**
   * Gera um embedding para um texto
   * @param {string} text - O texto para o qual gerar embedding
   * @returns {Promise<number[]>} - Array de números representando o embedding
   */
  async generateEmbedding(text) {
    const finishUsage = beginUsage('embedding', EMBEDDING_MODEL);
    try {
      const response = await axios.post(`${OLLAMA_URL}/api/embeddings`, {
        model: EMBEDDING_MODEL,
        prompt: text
      }, { timeout: 15000 });
      finishUsage(response.data);

      return response.data.embedding;
    } catch (error) {
      const formattedError = this._formatOllamaError(error);
      console.error('Erro ao gerar embedding no Ollama:', formattedError);
      throw new Error(`Falha ao gerar embedding: ${formattedError}`);
    }
  }

  /**
   * Gera embeddings para múltiplos textos
   * @param {string[]} texts - Array de textos
   * @returns {Promise<number[][]>} - Array de embeddings
   */
  async generateEmbeddings(texts) {
    try {
      const embeddings = await Promise.all(
        texts.map(text => this.generateEmbedding(text))
      );
      return embeddings;
    } catch (error) {
      console.error('Erro ao gerar múltiplos embeddings:', error.message);
      throw error;
    }
  }

  /**
   * Verifica se o Ollama está disponível
   * @returns {Promise<boolean>}
   */
  async isAvailable() {
    try {
      const response = await axios.get(`${OLLAMA_URL}/api/tags`, { timeout: 5000 });
      return response.status === 200;
    } catch (error) {
      console.warn('Ollama não está disponível:', error.message);
      return false;
    }
  }
}

export default new OllamaService();
