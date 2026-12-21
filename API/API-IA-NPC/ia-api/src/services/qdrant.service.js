import axios from 'axios';

const QDRANT_URL = process.env.QDRANT_URL || 'http://localhost:6333';
const VECTOR_SIZE = 768; // Tamanho do embedding do nomic-embed-text

class QdrantService {
  _buildNpcDocumentFilter(npcId, allowedDocumentIds = []) {
    const filter = {
      must: [
        {
          key: 'npcId',
          match: {
            value: npcId
          }
        }
      ],
      must_not: [
        {
          key: 'visibility',
          match: {
            value: 'secret'
          }
        }
      ]
    };

    if (allowedDocumentIds.length > 0) {
      filter.must.push({
        key: 'documentId',
        match: {
          any: allowedDocumentIds
        }
      });
    }

    return filter;
  }

  /**
   * Cria uma collection no Qdrant
   * @param {string} collectionName - Nome da collection
   * @returns {Promise<void>}
   */
  async createCollection(collectionName) {
    try {
      // Verificar se a collection já existe
      const exists = await this.collectionExists(collectionName);
      if (exists) {
        console.log(`Collection '${collectionName}' já existe`);
        return;
      }

      // Criar nova collection
      const response = await axios.put(
        `${QDRANT_URL}/collections/${collectionName}`,
        {
          vectors: {
            size: VECTOR_SIZE,
            distance: 'Cosine'
          }
        }
      );

      console.log(`Collection '${collectionName}' criada com sucesso`);
      return response.data;
    } catch (error) {
      // Erro ao verificar/criar collection
      console.error(`Erro ao criar/verificar collection '${collectionName}':`, error.message);
      if (error.response?.data) {
        console.error('Detalhes do erro Qdrant:', error.response.data);
      }
      throw error;
    }
  }

  /**
   * Remove uma collection do Qdrant
   * @param {string} collectionName - Nome da collection
   * @returns {Promise<void>}
   */
  async deleteCollection(collectionName) {
    try {
      const response = await axios.delete(`${QDRANT_URL}/collections/${collectionName}`);
      return response.data;
    } catch (error) {
      if (error.response?.status === 404) {
        return null;
      }

      console.error('Erro ao deletar collection:', error.message);
      throw error;
    }
  }

  /**
   * Insere um vetor na collection
   * @param {string} collectionName - Nome da collection
   * @param {string} pointId - ID único do ponto
   * @param {number[]} vector - Vetor embedding
   * @param {object} payload - Metadados associados
   * @returns {Promise<void>}
   */
  async insertVector(collectionName, pointId, vector, payload) {
    try {
      const response = await axios.put(
        `${QDRANT_URL}/collections/${collectionName}/points?wait=true`,
        {
          points: [
            {
              id: pointId,
              vector: vector,
              payload: payload
            }
          ]
        }
      );

      return response.data;
    } catch (error) {
      console.error('Erro ao inserir vetor:', error.message);
      throw error;
    }
  }

  /**
   * Insere múltiplos vetores na collection
   * @param {string} collectionName - Nome da collection
   * @param {array} points - Array de pontos com id, vector e payload
   * @returns {Promise<void>}
   */
  async insertVectors(collectionName, points) {
    try {
      const response = await axios.put(
        `${QDRANT_URL}/collections/${collectionName}/points?wait=true`,
        { points }
      );

      return response.data;
    } catch (error) {
      console.error('Erro ao inserir múltiplos vetores:', error.message);
      throw error;
    }
  }

  /**
   * Busca vetores similares com filtros
   * @param {string} collectionName - Nome da collection
   * @param {number[]} vector - Vetor de busca
   * @param {number} limit - Limite de resultados
   * @param {object} filter - Filtro para a busca
   * @returns {Promise<array>} - Array com resultados similares
   */
  async searchVectors(collectionName, vector, limit = 5, filter = null) {
    try {
      const payload = {
        vector: vector,
        limit: limit,
        with_payload: true,
        with_vectors: false
      };

      if (filter) {
        payload.filter = filter;
      }

      const response = await axios.post(
        `${QDRANT_URL}/collections/${collectionName}/points/search`,
        payload
      );

      return response.data.result;
    } catch (error) {
      console.error('Erro ao buscar vetores:', error.message);
      throw error;
    }
  }

  /**
   * Busca vetores similares filtrados por NPC
   * @param {string} collectionName - Nome da collection
   * @param {number[]} vector - Vetor de busca
   * @param {string} npcId - ID do NPC
   * @param {number} limit - Limite de resultados
   * @returns {Promise<array>}
   */
  async searchVectorsByNPC(collectionName, vector, npcId, limit = 5) {
    const filter = this._buildNpcDocumentFilter(npcId);

    return this.searchVectors(collectionName, vector, limit, filter);
  }

  /**
   * Busca vetores similares filtrados por documento
   * @param {string} collectionName - Nome da collection
   * @param {number[]} vector - Vetor de busca
   * @param {string} documentId - ID do documento
   * @param {number} limit - Limite de resultados
   * @returns {Promise<array>}
   */
  async searchVectorsByDocument(collectionName, vector, documentId, limit = 5) {
    const filter = {
      must: [
        {
          key: 'documentId',
          match: {
            value: documentId
          }
        }
      ]
    };

    return this.searchVectors(collectionName, vector, limit, filter);
  }

  /**
   * Busca com múltiplos filtros (NPC e Documentos)
   * @param {string} collectionName - Nome da collection
   * @param {number[]} vector - Vetor de busca
   * @param {string} npcId - ID do NPC
   * @param {string[]} allowedDocumentIds - Array de IDs de documentos permitidos
   * @param {number} limit - Limite de resultados
   * @returns {Promise<array>}
   */
  async searchVectorsByNPCAndDocuments(
    collectionName,
    vector,
    npcId,
    allowedDocumentIds,
    limit = 5
  ) {
    try {
      const filter = this._buildNpcDocumentFilter(npcId, allowedDocumentIds);

      return await this.searchVectors(collectionName, vector, limit, filter);
    } catch (error) {
      console.error('Erro ao buscar com filtro múltiplo:', error.message);
      throw error;
    }
  }

  /**
   * Percorre pontos com payload, sem carregar os vetores.
   * A paginação para quando atinge maxPoints.
   */
  async scrollPoints(collectionName, filter = null, maxPoints = 1000, pageSize = 256) {
    try {
      const points = [];
      let offset = null;

      while (points.length < maxPoints) {
        const payload = {
          limit: Math.min(pageSize, maxPoints - points.length),
          with_payload: true,
          with_vector: false
        };

        if (filter) {
          payload.filter = filter;
        }
        if (offset !== null) {
          payload.offset = offset;
        }

        const response = await axios.post(
          `${QDRANT_URL}/collections/${collectionName}/points/scroll`,
          payload
        );
        const result = response.data.result;
        const page = result?.points || [];

        points.push(...page);
        offset = result?.next_page_offset ?? null;

        if (page.length === 0 || offset === null) {
          break;
        }
      }

      return points;
    } catch (error) {
      console.error('Erro ao percorrer pontos:', error.message);
      throw error;
    }
  }

  /**
   * Recupera chunks candidatos para busca lexical, respeitando NPC e documentos.
   */
  async scrollPointsByNPCAndDocuments(
    collectionName,
    npcId,
    allowedDocumentIds,
    maxPoints = 1000
  ) {
    const filter = this._buildNpcDocumentFilter(npcId, allowedDocumentIds);
    return this.scrollPoints(collectionName, filter, maxPoints);
  }

  async scrollDocumentEnrichment(
    collectionName,
    documentId,
    { npcId = null, cursor = null, limit = 20 } = {}
  ) {
    const filter = {
      must: [
        {
          key: 'documentId',
          match: { value: documentId }
        }
      ]
    };
    if (npcId) {
      filter.must.push({
        key: 'npcId',
        match: { value: npcId }
      });
    }

    const payload = {
      filter,
      limit,
      with_payload: true,
      with_vector: false
    };
    if (cursor) {
      payload.offset = cursor;
    }

    const response = await axios.post(
      `${QDRANT_URL}/collections/${collectionName}/points/scroll`,
      payload
    );

    return {
      points: response.data.result?.points || [],
      nextCursor: response.data.result?.next_page_offset ?? null
    };
  }

  /**
   * Deleta um ponto da collection
   * @param {string} collectionName - Nome da collection
   * @param {string} pointId - ID do ponto
   * @returns {Promise<void>}
   */
  async deleteVector(collectionName, pointId) {
    try {
      const response = await axios.post(
        `${QDRANT_URL}/collections/${collectionName}/points/delete?wait=true`,
        {
          points: [pointId]
        }
      );

      return response.data;
    } catch (error) {
      console.error('Erro ao deletar vetor:', error.message);
      throw error;
    }
  }

  /**
   * Remove todos os pontos de um documento da collection
   * @param {string} collectionName - Nome da collection
   * @param {string} documentId - ID do documento
   * @returns {Promise<void>}
   */
  async deletePointsByDocument(collectionName, documentId) {
    try {
      const response = await axios.post(
        `${QDRANT_URL}/collections/${collectionName}/points/delete?wait=true`,
        {
          filter: {
            must: [
              {
                key: 'documentId',
                match: {
                  value: documentId
                }
              }
            ]
          }
        }
      );

      return response.data;
    } catch (error) {
      console.error('Erro ao deletar vetores do documento:', error.message);
      throw error;
    }
  }

  /**
   * Verifica se a collection existe
   * @param {string} collectionName - Nome da collection
   * @returns {Promise<boolean>}
   */
  async collectionExists(collectionName) {
    try {
      const response = await axios.get(
        `${QDRANT_URL}/collections/${collectionName}`
      );
      return response.status === 200;
    } catch (error) {
      if (error.response?.status === 404) {
        return false;
      }
      throw error;
    }
  }

  /**
   * Verifica se Qdrant está disponível
   * @returns {Promise<boolean>}
   */
  async isAvailable() {
    try {
      const response = await axios.get(`${QDRANT_URL}/collections`, { timeout: 5000 });
      return response.status === 200;
    } catch (error) {
      console.warn('Qdrant não está disponível:', error.message);
      return false;
    }
  }
}

export default new QdrantService();
