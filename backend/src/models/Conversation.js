import mongoose from 'mongoose';

const citationSchema = new mongoose.Schema(
  {
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      required: true
    },
    docName: {
      type: String,
      required: true
    },
    page: {
      type: Number,
      default: 1
    },
    chunkId: {
      type: String,
      default: ''
    },
    excerpt: {
      type: String,
      required: true
    },
    matchScore: {
      type: String,
      default: '95%'
    }
  },
  { _id: false }
);

const webSourceSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    url: { type: String, required: true },
    domain: { type: String, default: '' },
    snippet: { type: String, default: '' },
    publishedDate: { type: String, default: null },
    sourceType: { type: String, enum: ['official', 'web'], default: 'web' },
    reliability: { type: String, enum: ['high', 'medium', 'low'], default: 'medium' }
  },
  { _id: false }
);

const taskStepSchema = new mongoose.Schema(
  {
    stepId: { type: String, required: true },
    description: { type: String, required: true },
    tool: { type: String, default: '' },
    args: { type: mongoose.Schema.Types.Mixed, default: {} },
    dependencies: [{ type: String }],
    status: {
      type: String,
      enum: ['pending', 'running', 'completed', 'failed', 'skipped'],
      default: 'pending'
    },
    resultSummary: { type: String, default: '' },
    error: { type: String, default: '' },
    attempts: { type: Number, default: 0 },
    requiresApproval: { type: Boolean, default: false },
    approved: { type: Boolean, default: false }
  },
  { _id: false }
);

const taskPlanSchema = new mongoose.Schema(
  {
    taskId: { type: String, required: true },
    goal: { type: String, default: '' },
    status: {
      type: String,
      enum: ['queued', 'pending', 'running', 'awaiting_approval', 'completed', 'partial', 'failed', 'cancelled'],
      default: 'pending'
    },
    progressMessage: { type: String, default: '' },
    stopReason: { type: String, default: '' },
    verification: { type: mongoose.Schema.Types.Mixed, default: null },
    steps: [taskStepSchema]
  },
  { _id: false }
);

const deliverableSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    format: { type: String, enum: ['pdf', 'docx', 'xlsx', 'csv'], required: true },
    fileName: { type: String, required: true },
    mimeType: { type: String, default: '' },
    sizeBytes: { type: Number, default: 0 },
    downloadUrl: { type: String, required: true }
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema(
  {
    sender: {
      type: String,
      enum: ['user', 'assistant'],
      required: true
    },
    text: {
      type: String,
      required: true,
      maxlength: 25000
    },
    citations: [citationSchema],
    webSources: [webSourceSchema],
    deliverables: [deliverableSchema],
    toolSteps: [
      {
        tool: String,
        label: String,
        status: String
      }
    ],
    taskPlan: {
      type: taskPlanSchema,
      default: null
    },
    model: {
      type: String,
      default: ''
    },
    contextUsed: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    isDenied: {
      type: Boolean,
      default: false
    },
    feedback: {
      type: String,
      enum: ['up', 'down', null],
      default: null
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: true }
);

const conversationSchema = new mongoose.Schema(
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
    title: {
      type: String,
      default: 'New Inquiry',
      trim: true,
      maxlength: 150
    },
    attachedDocumentIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Document'
      }
    ],
    summary: {
      type: String,
      default: ''
    },
    messages: [messageSchema]
  },
  {
    timestamps: true
  }
);

conversationSchema.index({ organizationId: 1, userId: 1, updatedAt: -1 });

export const Conversation = mongoose.model('Conversation', conversationSchema);
