import Npc from '../models/npc.model.js';
import chatMemoryService from './chatMemory.service.js';

class PromptBuilderService {
  /**
   * Constrói um prompt completo para um NPC
   * @param {object} npc - Objeto NPC do banco de dados
   * @param {string} query - Mensagem atual do jogador
   * @param {string} context - Contexto recuperado via RAG
   * @param {array} history - Histórico recente de mensagens
   * @returns {Promise<string>} - Prompt formatado
   */
  async buildPrompt(npc, query, context = '', history = [], memory = '') {
    try {
      // Começar com a identidade do NPC
      let prompt = `Você é ${npc.name}.\n`;
      prompt += `Descrição: ${npc.description}\n`;
      prompt += `Personalidade: ${npc.personality}\n\n`;

      // Adicionar regras de comportamento
      prompt += this._getBehaviorRules();

      // Adicionar contexto do RAG se disponível
      if (context && context.trim()) {
        prompt += `\nInformações Relevantes:\n`;
        prompt += `${context}\n\n`;
      }

      // Adicionar histórico da conversa
      if (memory) prompt += `\n${memory}\n\n`;
      if (history && history.length > 0) {
        prompt += `Histórico da Conversa:\n`;
        prompt += chatMemoryService.formatHistoryForPrompt(history);
        prompt += '\n\n';
      }

      // Adicionar a mensagem atual do jogador
      prompt += `Jogador: ${query}\n`;
      prompt += `${npc.name}: `;

      return prompt;
    } catch (error) {
      console.error('Erro ao construir prompt:', error.message);
      throw error;
    }
  }

  /**
   * Retorna as regras de comportamento padrão para um NPC
   * @returns {string}
   */
  _getBehaviorRules() {
    return `
REGRAS DE COMPORTAMENTO:
- Responda sempre em português brasileiro
- Mantenha um tom narrativo apropriado para o jogo investigativo
- Não revele informações que não estejam no contexto fornecido
- Se não souber algo, responda de forma coerente com sua personalidade
- Nunca mencione detalhes técnicos como RAG, embeddings ou banco de dados
- Nunca revele conhecimento marcado como secreto
- Para conhecimento restrito, revele somente o necessário quando a pergunta for diretamente relevante
- Mantenha as respostas concisas e imersivas
- Forneça apenas a resposta final; nunca exponha raciocínio, planejamento ou análise interna
- Sempre aja como o personagem, não como um assistente de IA

`;
  }

  /**
   * Constrói um prompt simplificado (sem histórico)
   * @param {object} npc - Objeto NPC
   * @param {string} query - Pergunta do jogador
   * @param {string} context - Contexto do RAG
   * @returns {Promise<string>}
   */
  async buildSimplePrompt(npc, query, context = '') {
    return this.buildPrompt(npc, query, context, []);
  }

  /**
   * Constrói um prompt com histórico completo
   * @param {string} playerId - ID do jogador
   * @param {string} npcId - ID do NPC
   * @param {string} query - Pergunta do jogador
   * @param {string} context - Contexto do RAG
   * @returns {Promise<string>}
   */
  async buildFullPrompt(playerId, npcId, sessionId, query, context = '') {
    try {
      const npc = await Npc.findById(npcId);
      if (!npc) {
        throw new Error('NPC não encontrado');
      }

      const history = await chatMemoryService.getRecentHistory(playerId, npcId, sessionId, 6);
      return this.buildPrompt(npc, query, context, history);
    } catch (error) {
      console.error('Erro ao construir prompt completo:', error.message);
      throw error;
    }
  }
}

export default new PromptBuilderService();
