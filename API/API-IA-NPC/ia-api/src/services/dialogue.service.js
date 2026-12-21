import retrieval from './memoryRetrieval.service.js';
import rag from './rag.service.js';
import prompts from './promptBuilder.service.js';
import ollama from './ollama.service.js';
import { memoryMode, positive } from './memoryConfig.js';
class DialogueService {
  async generate(npc, message, conversation, { mode = memoryMode(), signal, documentSnapshot } = {}) {
    const started = performance.now();
    const memory = await retrieval.retrieve(conversation, message, mode, signal);
    const docIds = npc.allowedDocuments.map(d => String(d._id));
    const ragResult = documentSnapshot !== undefined ? { context: documentSnapshot, sources: [] } : docIds.length ? await rag.retrieveContext(memory.query || message, npc, docIds,
      conversation.messages, positive('RAG_TOP_K', 5)) : { context: '', sources: [] };
    const retrievalMs = performance.now() - started;
    if (signal?.aborted) throw new Error('Operação cancelada');
    const prompt = await prompts.buildPrompt(npc, message, ragResult.context, conversation.messages, memory.text);
    const generationStarted = performance.now();
    const response = await ollama.generateResponse(prompt, { signal });
    return { response, ragResult, memory, retrievalMs, generationMs: performance.now() - generationStarted };
  }
}
export default new DialogueService();
