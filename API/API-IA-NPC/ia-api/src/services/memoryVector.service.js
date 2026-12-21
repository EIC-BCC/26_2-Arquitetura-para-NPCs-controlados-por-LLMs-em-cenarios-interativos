import axios from 'axios';
import ollama from './ollama.service.js';
export const COLLECTION = 'npc_memories';
const base = () => process.env.QDRANT_URL || 'http://localhost:6333';
const options = () => ({ timeout: 10000 });
export const memoryFilter = c => ({ must: ['sessionId', 'playerId', 'npcId', 'version'].map(key => ({
  key, match: { value: key === 'version' ? c[key] : String(c[key]) }
})) });
export const oldVersionFilter = c => ({ must: [
  { key: 'conversationId', match: { value: String(c._id) } }, { key: 'version', range: { lt: c.version } }
] });
class MemoryVectorService {
  async index(episode) {
    const vector = await ollama.generateEmbedding(episode.content);
    try { await axios.put(`${base()}/collections/${COLLECTION}`, {
      vectors: { size: vector.length, distance: 'Cosine' }
    }, options()); } catch (error) {
      if (![409].includes(error.response?.status) && !String(error.response?.data?.status?.error || '').includes('already exists')) throw error;
    }
    await axios.put(`${base()}/collections/${COLLECTION}/points?wait=true`, { points: [{
      id: episode._id, vector, payload: { ...episode, conversationId: String(episode.conversationId),
        playerId: String(episode.playerId), npcId: String(episode.npcId) }
    }] }, options());
  }
  async search(query, c, limit) {
    const vector = await ollama.generateEmbedding(query);
    try {
      const result = await axios.post(`${base()}/collections/${COLLECTION}/points/search`, {
        vector, filter: memoryFilter(c), limit, with_payload: false
      }, options());
      return result.data.result;
    } catch (error) { if (error.response?.status === 404) return []; throw error; }
  }
  async cleanup(c) {
    try { await axios.post(`${base()}/collections/${COLLECTION}/points/delete?wait=true`, { filter: oldVersionFilter(c) }, options()); }
    catch (error) { if (error.response?.status !== 404) throw error; }
  }
  async deleteIds(ids) {
    try { await axios.post(`${base()}/collections/${COLLECTION}/points/delete?wait=true`, { points: ids }, options()); }
    catch (error) { if (error.response?.status !== 404) throw error; }
  }
}
export default new MemoryVectorService();
