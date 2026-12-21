import express from 'express';
import * as npcController from '../controllers/npc.controller.js';
import { authMiddleware, adminMiddleware } from '../middlewares/auth.middleware.js';

const router = express.Router();

/**
 * Rotas públicas (sem autenticação)
 * NOTA: Rotas de listagem estão públicas no MVP para facilitar testes.
 * Em produção, considerar restringir com authMiddleware.
 */

// GET /npcs - Listar todos os NPCs
router.get('/', npcController.listNPCs);

// GET /npcs/:id - Obter um NPC específico
router.get('/:id', npcController.getNPCById);

/**
 * Rotas protegidas (admin)
 */

// POST /npcs - Criar novo NPC
router.post('/', authMiddleware, adminMiddleware, npcController.createNPC);

// PATCH /npcs/:id - Atualizar NPC
router.patch('/:id', authMiddleware, adminMiddleware, npcController.updateNPC);

// PATCH /npcs/:id/documents - Atualizar documentos permitidos
router.patch('/:id/documents', authMiddleware, adminMiddleware, npcController.updateNPCDocuments);

// DELETE /npcs/:id - Deletar NPC
router.delete('/:id', authMiddleware, adminMiddleware, npcController.deleteNPC);

export default router;
