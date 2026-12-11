import mongoose from 'mongoose';

const userMemorySchema = new mongoose.Schema(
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
      required: [true, 'Memory title is required'],
      trim: true,
      maxlength: [80, 'Memory title cannot exceed 80 characters']
    },
    content: {
      type: String,
      required: [true, 'Memory content is required'],
      trim: true,
      maxlength: [500, 'Memory content cannot exceed 500 characters']
    },
    category: {
      type: String,
      enum: ['preference', 'project', 'workflow', 'custom'],
      default: 'preference'
    },
    projectKey: {
      type: String,
      trim: true,
      maxlength: [80, 'Project key cannot exceed 80 characters'],
      default: ''
    },
    tags: [
      {
        type: String,
        trim: true,
        maxlength: 40
      }
    ],
    expiresAt: {
      type: Date,
      default: null
    },
    lastUsedAt: {
      type: Date,
      default: null
    },
    source: {
      type: String,
      enum: ['user', 'agent'],
      default: 'user'
    }
  },
  {
    timestamps: true
  }
);

userMemorySchema.index({ organizationId: 1, userId: 1, updatedAt: -1 });

export const UserMemory = mongoose.model('UserMemory', userMemorySchema);
