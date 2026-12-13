import mongoose from 'mongoose';

const documentChunkSchema = new mongoose.Schema(
  {
    documentId: {
      type: String,
      required: true,
      index: true
    },
    userId: {
      type: String,
      default: '',
      index: true
    },
    organizationId: {
      type: String,
      required: true,
      index: true
    },
    chunkIndex: {
      type: Number,
      required: true
    },
    chunkId: {
      type: String,
      required: true
    },
    docName: {
      type: String,
      default: 'Document'
    },
    content: {
      type: String,
      required: true
    },
    embedding: {
      type: [Number],
      required: true,
      select: false // Never load 768-dim vectors into memory unless explicitly needed
    },
    metadata: {
      page: { type: Number, default: 1 },
      slide: { type: Number, default: null },
      sheet: { type: String, default: null },
      section: { type: String, default: null },
      chunkType: { type: String, default: 'text' },
      accessLevel: { type: String, default: 'Internal' },
      allowedRoles: {
        type: [String],
        default: ['admin', 'manager', 'employee']
      }
    }
  },
  {
    collection: 'securerag_chunks',
    timestamps: true
  }
);

documentChunkSchema.index({ organizationId: 1, documentId: 1, chunkIndex: 1 }, { unique: true });
documentChunkSchema.index({ userId: 1, documentId: 1 });

export const DocumentChunk =
  mongoose.models.DocumentChunk || mongoose.model('DocumentChunk', documentChunkSchema);
