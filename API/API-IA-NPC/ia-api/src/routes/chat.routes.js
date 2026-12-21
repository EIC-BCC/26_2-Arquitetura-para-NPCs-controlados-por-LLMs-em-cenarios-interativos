import express from 'express';
import * as chatController from '../controllers/chat.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';

import { validateSession } from '../middlewares/session.middleware.js';

const router = express.Router();

/**
 * Todas as rotas de chat requerem autenticação
 */
router.use(authMiddleware);
router.use(validateSession);

/**
 * Rotas de conversa
 */

// POST /chat - Enviar mensagem para um NPC
router.post('/', chatController.sendMessage);

// GET /chat/:npcId/history - Obter histórico de conversa
router.get('/:npcId/history', chatController.getConversationHistory);

// DELETE /chat/:npcId/history - Limpar histórico
router.delete('/:npcId/history', chatController.clearConversationHistory);

// GET /chat/:npcId/stats - Obter estatísticas da conversa
router.get('/:npcId/stats', chatController.getConversationStats);

export default router;
