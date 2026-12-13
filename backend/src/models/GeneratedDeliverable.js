import mongoose from 'mongoose';

const generatedDeliverableSchema = new mongoose.Schema(
  {
    organizationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Organization',
      required: true
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Conversation',
      default: null
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160
    },
    format: {
      type: String,
      enum: ['pdf', 'docx', 'xlsx', 'csv'],
      required: true
    },
    fileName: {
      type: String,
      required: true
    },
    mimeType: {
      type: String,
      required: true
    },
    storagePath: {
      type: String,
      default: ''
    },
    gridfsFileId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null
    },
    storageType: {
      type: String,
      enum: ['gridfs', 'local'],
      default: 'gridfs'
    },
    sizeBytes: {
      type: Number,
      required: true
    },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    }
  },
  {
    timestamps: true
  }
);

generatedDeliverableSchema.index({ organizationId: 1, userId: 1, createdAt: -1 });

export const GeneratedDeliverable = mongoose.model('GeneratedDeliverable', generatedDeliverableSchema);
