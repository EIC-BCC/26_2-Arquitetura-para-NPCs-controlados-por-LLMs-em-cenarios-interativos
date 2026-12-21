import mongoose from 'mongoose';

const accessTokenSchema = new mongoose.Schema(
  {
    playerId: { 
      type: mongoose.Schema.Types.ObjectId, 
      ref: 'Player', 
      required: true 
    },
    tokenHash: { type: String, required: true, unique: true },
    scopes: [{ type: String }],
    active: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export default mongoose.model('AccessToken', accessTokenSchema);