import express from 'express';
import * as playerController from '../controllers/player.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';

const router = express.Router();

/**
 * Rotas públicas (sem autenticação)
 * NOTA: Para MVP, as rotas de listagem estão públicas para facilitar testes.
 * Em produção, aplicar authMiddleware em GET /players e GET /players/:id
 */

// POST /players - Criar novo player (público para que qualquer um se registre)
router.post('/', playerController.createPlayer);

// GET /players - Listar todos os players (público no MVP)
router.get('/', playerController.getAllPlayers);

// GET /players/:id - Obter um player específico (público no MVP)
router.get('/:id', playerController.getPlayerById);

/**
 * Rotas protegidas (com autenticação)
 */

// PATCH /players/:id - Atualizar player (apenas o próprio ou admin)
router.patch('/:id', authMiddleware, playerController.updatePlayer);

// DELETE /players/:id - Deletar player (apenas o próprio ou admin)
router.delete('/:id', authMiddleware, playerController.deletePlayer);

export default router;
