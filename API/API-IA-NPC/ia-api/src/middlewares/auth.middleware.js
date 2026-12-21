import AccessToken from '../models/accessToken.model.js';
import Player from '../models/player.model.js';
import crypto from 'crypto';

/**
 * Middleware para validar o token JWT
 * Adiciona informações do player e token aos headers
 */
export const authMiddleware = async (req, res, next) => {
  try {
    // Extrair token do header Authorization
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: 'Token não fornecido ou formato inválido'
      });
    }

    const token = authHeader.substring(7);

    // Verificar se o token está na lista de tokens válidos
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const accessToken = await AccessToken.findOne({
      tokenHash: tokenHash,
      active: true
    }).populate('playerId');

    if (!accessToken) {
      return res.status(401).json({
        error: 'Token inválido ou revogado'
      });
    }

    // Verificar se o player existe e está aprovado
    const player = accessToken.playerId;
    if (!player) {
      return res.status(401).json({
        error: 'Player não encontrado'
      });
    }

    if (player.status === 'pending') {
      return res.status(403).json({
        error: 'Player ainda não foi aprovado'
      });
    }

    if (player.status === 'blocked') {
      return res.status(403).json({
        error: 'Acesso bloqueado'
      });
    }

    // Adicionar informações ao request
    req.player = player;
    req.accessToken = accessToken;
    req.token = token;

    next();
  } catch (error) {
    console.error('Erro no middleware de auth:', error.message);
    res.status(500).json({
      error: 'Erro ao validar autenticação'
    });
  }
};

/**
 * Middleware para validar escopos/permissões
 * @param {string[]} allowedScopes - Array de escopos permitidos
 * @returns {function}
 */
export const scopeMiddleware = (allowedScopes = []) => {
  return (req, res, next) => {
    try {
      if (!req.accessToken) {
        return res.status(401).json({
          error: 'Token de acesso não encontrado'
        });
      }

      const tokenScopes = req.accessToken.scopes || [];

      // Verificar se o token tem permissão
      const hasPermission = allowedScopes.some(scope => 
        tokenScopes.includes(scope)
      );

      if (!hasPermission && allowedScopes.length > 0) {
        return res.status(403).json({
          error: 'Permissão insuficiente',
          requiredScopes: allowedScopes,
          availableScopes: tokenScopes
        });
      }

      next();
    } catch (error) {
      console.error('Erro no middleware de scope:', error.message);
      res.status(500).json({
        error: 'Erro ao validar permissões'
      });
    }
  };
};

/**
 * Middleware para verificar se é administrador
 */
export const adminMiddleware = async (req, res, next) => {
  try {
    if (!req.player) {
      return res.status(401).json({
        error: 'Player não autenticado'
      });
    }

    // Verificar se é admin (você pode implementar lógica adicional aqui)
    const adminScopes = req.accessToken?.scopes || [];
    
    if (!adminScopes.includes('admin')) {
      return res.status(403).json({
        error: 'Acesso restrito a administradores'
      });
    }

    next();
  } catch (error) {
    console.error('Erro no middleware de admin:', error.message);
    res.status(500).json({
      error: 'Erro ao validar permissão de admin'
    });
  }
};

/**
 * Middleware para tratamento de erros
 */
export const errorHandler = (err, req, res, next) => {
  console.error('Erro:', err.message);
  
  const status = err.status || 500;
  const message = err.message || 'Erro interno do servidor';

  res.status(status).json({
    error: message,
    timestamp: new Date().toISOString()
  });
};
