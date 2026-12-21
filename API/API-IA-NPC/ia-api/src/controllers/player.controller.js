import mongoose from 'mongoose';
import Player from '../models/player.model.js';

const isValidObjectId = id => mongoose.Types.ObjectId.isValid(id);

/**
 * Criar um novo player
 */
export const createPlayer = async (req, res) => {
  try {
    const { name, email } = req.body;

    // Validar dados
    if (!name || !email) {
      return res.status(400).json({
        error: 'Nome e email são obrigatórios'
      });
    }

    // Verificar se player já existe
    const existingPlayer = await Player.findOne({ email });
    if (existingPlayer) {
      return res.status(409).json({
        error: 'Player com este email já existe'
      });
    }

    // Criar novo player
    const player = new Player({
      name,
      email,
      status: 'pending'
    });

    await player.save();

    res.status(201).json({
      message: 'Player criado com sucesso',
      player: {
        id: player._id,
        name: player.name,
        email: player.email,
        status: player.status,
        createdAt: player.createdAt
      }
    });
  } catch (error) {
    console.error('Erro ao criar player:', error.message);
    res.status(500).json({
      error: 'Erro ao criar player'
    });
  }
};

/**
 * Obter todos os players
 */
export const getAllPlayers = async (req, res) => {
  try {
    const players = await Player.find().select('-__v');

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
 * Obter um player específico
 */
export const getPlayerById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        error: 'ID de player inválido'
      });
    }

    const player = await Player.findById(id).select('-__v');
    if (!player) {
      return res.status(404).json({
        error: 'Player não encontrado'
      });
    }

    res.status(200).json(player);
  } catch (error) {
    console.error('Erro ao obter player:', error.message);
    res.status(500).json({
      error: 'Erro ao obter player'
    });
  }
};

/**
 * Atualizar informações do player
 */
export const updatePlayer = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, email } = req.body;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        error: 'ID de player inválido'
      });
    }

    const player = await Player.findByIdAndUpdate(
      id,
      { name, email },
      { returnDocument: 'after', runValidators: true }
    );

    if (!player) {
      return res.status(404).json({
        error: 'Player não encontrado'
      });
    }

    res.status(200).json({
      message: 'Player atualizado com sucesso',
      player: player
    });
  } catch (error) {
    console.error('Erro ao atualizar player:', error.message);
    res.status(500).json({
      error: 'Erro ao atualizar player'
    });
  }
};

/**
 * Deletar um player
 */
export const deletePlayer = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({
        error: 'ID de player inválido'
      });
    }

    const player = await Player.findByIdAndDelete(id);
    if (!player) {
      return res.status(404).json({
        error: 'Player não encontrado'
      });
    }

    res.status(200).json({
      message: 'Player deletado com sucesso'
    });
  } catch (error) {
    console.error('Erro ao deletar player:', error.message);
    res.status(500).json({
      error: 'Erro ao deletar player'
    });
  }
};
