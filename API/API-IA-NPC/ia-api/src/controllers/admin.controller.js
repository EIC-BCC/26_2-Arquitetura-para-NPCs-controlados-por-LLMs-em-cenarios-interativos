import mongoose from 'mongoose';
import Player from '../models/player.model.js';
import AccessToken from '../models/accessToken.model.js';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';

const isValidObjectId = id => mongoose.Types.ObjectId.isValid(id);

/**
 * Listar todos os players (admin)
 */
export const adminListPlayers = async (req, res) => {
  try {
    const { status } = req.query;

    const filter = status ? { status } : {};
    const players = await Player.find(filter);

    res.status(200).json({
      count: players.length,
      players: players
    });
  } catch (error) {
    console.error('Erro ao listar players:', error.message);
    res.status(500).json({
      error: 'Erro ao listar players'
    });
  }
};

/**
 * Aprovar um player
 */
export const approvePlayer = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        error: 'ID de player inválido'
      });
    }

    const player = await Player.findByIdAndUpdate(
      id,
      { status: 'approved' },
      { returnDocument: 'after' }
    );

    if (!player) {
      return res.status(404).json({
        error: 'Player não encontrado'
      });
    }

    res.status(200).json({
      message: 'Player aprovado com sucesso',
      player: player
    });
  } catch (error) {
    console.error('Erro ao aprovar player:', error.message);
    res.status(500).json({
      error: 'Erro ao aprovar player'
    });
  }
};

/**
 * Bloquear um player
 */
export const blockPlayer = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        error: 'ID de player inválido'
      });
    }

    const player = await Player.findByIdAndUpdate(
      id,
      { status: 'blocked' },
      { returnDocument: 'after' }
    );

    if (!player) {
      return res.status(404).json({
        error: 'Player não encontrado'
      });
    }

    res.status(200).json({
      message: 'Player bloqueado com sucesso',
      player: player
    });
  } catch (error) {
    console.error('Erro ao bloquear player:', error.message);
    res.status(500).json({
      error: 'Erro ao bloquear player'
    });
  }
};

/**
 * Gerar um token para um player
 */
export const generateToken = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        error: 'ID de player inválido'
      });
    }
    const { scopes = ['chat'] } = req.body;

    // Verificar se player existe
    const player = await Player.findById(id);
    if (!player) {
      return res.status(404).json({
        error: 'Player não encontrado'
      });
    }

    // Revogar tokens anteriores do player (opcional)
    await AccessToken.updateMany(
      { playerId: id },
      { active: false }
    );

    // Gerar novo token
    const token = uuidv4();
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

    const accessToken = new AccessToken({
      playerId: id,
      tokenHash: tokenHash,
      scopes: scopes,
      active: true
    });

    await accessToken.save();

    res.status(201).json({
      message: 'Token gerado com sucesso',
      token: token, // Retornar apenas uma vez
      scopes: scopes,
      expiresIn: null, // Tokens sem expiração para MVP
      note: 'Guarde este token em um local seguro'
    });
  } catch (error) {
    console.error('Erro ao gerar token:', error.message);
    res.status(500).json({
      error: 'Erro ao gerar token'
    });
  }
};

/**
 * Revogar um token
 */
export const revokeToken = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        error: 'ID de token inválido'
      });
    }

    const accessToken = await AccessToken.findByIdAndUpdate(
      id,
      { active: false },
      { returnDocument: 'after' }
    );

    if (!accessToken) {
      return res.status(404).json({
        error: 'Token não encontrado'
      });
    }

    res.status(200).json({
      message: 'Token revogado com sucesso'
    });
  } catch (error) {
    console.error('Erro ao revogar token:', error.message);
    res.status(500).json({
      error: 'Erro ao revogar token'
    });
  }
};

/**
 * Listar tokens de um player
 */
export const listPlayerTokens = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        error: 'ID de player inválido'
      });
    }

    const tokens = await AccessToken.find({ playerId: id }).select('scopes active createdAt');

    res.status(200).json({
      playerId: id,
      count: tokens.length,
      tokens: tokens
    });
  } catch (error) {
    console.error('Erro ao listar tokens:', error.message);
    res.status(500).json({
      error: 'Erro ao listar tokens'
    });
  }
};
