import mongoose from 'mongoose';

const npcSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    personality: { type: String, required: true },
    allowedDocuments: [{ 
      type: mongoose.Schema.Types.ObjectId, 
      ref: 'Document' 
    }]
  },
  { timestamps: true }
);

export default mongoose.model('Npc', npcSchema);