import express from 'express';
import * as adminController from '../controllers/admin.controller.js';
import { authMiddleware, adminMiddleware } from '../middlewares/auth.middleware.js';

const router = express.Router();

/**
 * Todas as rotas de admin requerem autenticação e role de admin
 */
router.use(authMiddleware);
router.use(adminMiddleware);

/**
 * Rotas de players
 */

// GET /admin/players - Listar players com possibilidade de filtrar por status
router.get('/players', adminController.adminListPlayers);

// PATCH /admin/players/:id/approve - Aprovar um player
router.patch('/players/:id/approve', adminController.approvePlayer);

// PATCH /admin/players/:id/block - Bloquear um player
router.patch('/players/:id/block', adminController.blockPlayer);

/**
 * Rotas de tokens
 */

// POST /admin/players/:id/token - Gerar token para um player
router.post('/players/:id/token', adminController.generateToken);

// GET /admin/players/:id/tokens - Listar tokens de um player
router.get('/players/:id/tokens', adminController.listPlayerTokens);

// DELETE /admin/tokens/:id - Revogar um token
router.delete('/tokens/:id', adminController.revokeToken);

export default router;
