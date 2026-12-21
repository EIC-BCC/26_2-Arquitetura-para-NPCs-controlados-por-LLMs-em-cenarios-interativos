import mongoose from 'mongoose';

const playerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'O nome é obrigatório'],
      trim: true
    },
    email: {
      type: String,
      required: [true, 'O e-mail é obrigatório'],
      unique: true,
      lowercase: true,
      trim: true
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'blocked'],
      default: 'pending'
    }
  },
  {
    // Gerencia automaticamente createdAt e updatedAt
    timestamps: true 
  }
);

const Player = mongoose.model('Player', playerSchema);

export default Player;