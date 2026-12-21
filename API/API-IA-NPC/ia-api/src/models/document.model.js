import mongoose from 'mongoose';
import {
  DOCUMENT_TYPES,
  LABEL_FIELDS,
  SOURCE_TYPES,
  VISIBILITIES
} from '../services/knowledgeMetadata.service.js';

const knowledgeBindingSchema = new mongoose.Schema(
  {
    npcId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Npc',
      required: true
    },
    sourceType: { type: String, enum: SOURCE_TYPES, required: true },
    sourceNpcId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Npc',
      default: null,
      required() {
        return this.sourceType === 'told_by';
      }
    },
    knowledgeDate: { type: Date, required: true },
    visibility: { type: String, enum: VISIBILITIES, required: true }
  },
  { _id: false }
);

const aiMetadataFields = {
  summary: { type: String, default: '' }
};
for (const field of LABEL_FIELDS) {
  aiMetadataFields[field] = [{ type: String }];
}
const aiMetadataSchema = new mongoose.Schema(aiMetadataFields, { _id: false });

const documentSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    originalName: { type: String, required: true },
    path: { type: String, required: true },
    processedPath: { type: String },
    documentType: { type: String, enum: DOCUMENT_TYPES, required: true },
    eventId: { type: String, required: true, trim: true },
    tags: [{ type: String }],
    knowledgeBindings: {
      type: [knowledgeBindingSchema],
      required: true,
      validate: {
        validator: value => Array.isArray(value) && value.length > 0,
        message: 'knowledgeBindings deve conter ao menos um vínculo'
      }
    },
    aiMetadata: { type: aiMetadataSchema, default: () => ({}) },
    allowedNpcIds: [{ 
      type: mongoose.Schema.Types.ObjectId, 
      ref: 'Npc' 
    }],
    status: { 
      type: String, 
      enum: ['pending', 'processing', 'processed', 'error'], 
      default: 'pending' 
    },
    fileSize: { type: Number },
    mimeType: { type: String },
    errorMessage: { type: String },
    processingStage: {
      type: String,
      enum: [null, 'parsing', 'summarizing', 'labeling', 'contextualizing', 'embedding', 'indexing'],
      default: null
    },
    progress: { type: Number, min: 0, max: 100, default: 0 },
    attempts: { type: Number, min: 0, default: 0 },
    processingStartedAt: { type: Date },
    processingCompletedAt: { type: Date }
  },
  { timestamps: true }
);

export default mongoose.model('Document', documentSchema);
