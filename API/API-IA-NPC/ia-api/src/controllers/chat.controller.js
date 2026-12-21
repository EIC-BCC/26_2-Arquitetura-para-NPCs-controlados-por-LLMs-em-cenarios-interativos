import mongoose from 'mongoose';
import Npc from '../models/npc.model.js';
import chatMemoryService from '../services/chatMemory.service.js';
import dialogue from '../services/dialogue.service.js';
import { scopeOf } from '../services/chatMemory.service.js';

const isValidObjectId = id => mongoose.Types.ObjectId.isValid(id);
/**
 * Enviar mensagem para um NPC
 */
export const sendMessage = async (req, res) => {
  try {
    const { npcId, message } = req.body;
    const playerId = req.player._id;

    // Validar entrada
    if (!npcId || typeof message !== 'string' || !message) {
      return res.status(400).json({
        error: 'npcId e message são obrigatórios'
      });
    }

    if (!isValidObjectId(npcId)) {
      return res.status(400).json({
        error: 'ID de NPC inválido'
      });
    }

    if (message.trim().length === 0) {
      return res.status(400).json({
        error: 'Mensagem não pode estar vazia'
      });
    }

    // Verificar se player é o autenticado
    if (req.params.playerId && req.params.playerId !== playerId.toString()) {
      return res.status(403).json({
        error: 'Acesso negado'
      });
    }

    // Verificar se NPC existe
    const npc = await Npc.findById(npcId).populate({
    path: 'allowedDocuments',
    match: { status: 'processed' }
    });
    if (!npc) {
      return res.status(404).json({
        error: 'NPC não encontrado'
      });
    }

    const scope = scopeOf(playerId, npcId, req.sessionId);
    await chatMemoryService.ensure(scope);
    const { response, ragResult } = await chatMemoryService.withLease(scope, 'chatLease', async lease => {
      const generated = await dialogue.generate(npc, message, lease.conversation, { signal: lease.signal });
      await chatMemoryService.saveConversationExchange(lease, message, generated.response);
      return generated;
    });

    // Retornar resposta
    res.status(200).json({
      npcId: npcId,
      npcName: npc.name,
      message: response,
      sources: ragResult.sources.map(s => ({
        id: s.id,
        title: s.title
      })),
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    if (error.status === 409) return res.status(409).json({ error: error.message, code: error.code });
    console.error('Erro ao processar mensagem:', error.message);

    if (error.message.includes('indexado no Qdrant')) {
      return res.status(503).json({
        error: 'Nenhum documento foi indexado no Qdrant',
        details: error.message
      });
    }

    if (error.message.includes('ID de NPC inválido')) {
      return res.status(400).json({
        error: 'ID de NPC inválido'
      });
    }

    if (error.message.includes('disponível')) {
      return res.status(503).json({
        error: 'Serviço indisponível (Ollama offline?)'
      });
    }

    res.status(500).json({
      error: 'Erro ao processar mensagem',
      details: error.message
    });
  }
};

/**
 * Obter histórico de conversa
 */
export const getConversationHistory = async (req, res) => {
  try {
    const { npcId } = req.params;
    const playerId = req.player._id;

    if (!isValidObjectId(npcId)) {
      return res.status(400).json({
        error: 'ID de NPC inválido'
      });
    }

    const npc = await Npc.findById(npcId).select('_id');
    if (!npc) {
      return res.status(404).json({
        error: 'NPC não encontrado'
      });
    }

    const conversation = await chatMemoryService.getRecentHistory(
      playerId,
      npcId,
      req.sessionId,
      100
    );

    res.status(200).json({
      playerId: playerId,
      npcId: npcId,
      messagesCount: conversation.length,
      messages: conversation
    });
  } catch (error) {
    console.error('Erro ao obter histórico:', error.message);
    res.status(500).json({
      error: 'Erro ao obter histórico'
    });
  }
};

/**
 * Limpar histórico de conversa
 */
export const clearConversationHistory = async (req, res) => {
  try {
    const { npcId } = req.params;
    const playerId = req.player._id;

    if (!isValidObjectId(npcId)) {
      return res.status(400).json({
        error: 'ID de NPC inválido'
      });
    }

    const npc = await Npc.findById(npcId).select('_id');
    if (!npc) {
      return res.status(404).json({
        error: 'NPC não encontrado'
      });
    }

    await chatMemoryService.clearHistory(playerId, npcId, req.sessionId);

    res.status(200).json({
      message: 'Histórico limpo com sucesso'
    });
  } catch (error) {
    console.error('Erro ao limpar histórico:', error.message);
    res.status(500).json({
      error: 'Erro ao limpar histórico'
    });
  }
};

/**
 * Obter estatísticas de uma conversa
 */
export const getConversationStats = async (req, res) => {
  try {
    const { npcId } = req.params;
    const playerId = req.player._id;

    if (!isValidObjectId(npcId)) {
      return res.status(400).json({
        error: 'ID de NPC inválido'
      });
    }

    const npc = await Npc.findById(npcId).select('_id');
    if (!npc) {
      return res.status(404).json({
        error: 'NPC não encontrado'
      });
    }

    const stats = await chatMemoryService.getConversationStats(playerId, npcId, req.sessionId);

    res.status(200).json({
      playerId: playerId,
      npcId: npcId,
      ...stats
    });
  } catch (error) {
    console.error('Erro ao obter estatísticas:', error.message);
    res.status(500).json({
      error: 'Erro ao obter estatísticas'
    });
  }
};
