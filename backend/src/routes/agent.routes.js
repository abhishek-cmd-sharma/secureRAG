import express from 'express';
import { body } from 'express-validator';
import {
  handleAgentChat,
  getAgentCapabilities,
  getTaskStatus,
  cancelTask,
  retryTask,
  approveTask,
  downloadDeliverable,
  getMemories,
  updateMemorySettings,
  createMemory,
  updateMemory,
  deleteMemory,
  clearMemories
} from '../controllers/agent.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';

const router = express.Router();

router.use(authenticate);

router.get('/capabilities', getAgentCapabilities);

router.post(
  '/chat',
  [
    body('message')
      .optional()
      .isString()
      .isLength({ max: 4000 })
      .withMessage('Message cannot exceed 4000 characters.')
  ],
  handleAgentChat
);

// Multi-step task progress, cancellation, and retry endpoints
router.get('/tasks/:taskId', getTaskStatus);
router.post('/tasks/:taskId/cancel', cancelTask);
router.post(
  '/tasks/:taskId/retry',
  [body('conversationId').trim().notEmpty().withMessage('conversationId is required.')],
  retryTask
);
router.post(
  '/tasks/:taskId/approve',
  [
    body('conversationId').trim().notEmpty().withMessage('conversationId is required.'),
    body('approved').optional().isBoolean()
  ],
  approveTask
);

// Secure downloadable deliverables
router.get('/deliverables/:id/download', downloadDeliverable);

// User-controlled AI Memory endpoints
router.get('/memories', getMemories);
router.patch(
  '/memories/settings',
  [body('memoryEnabled').isBoolean().withMessage('memoryEnabled must be a boolean.')],
  updateMemorySettings
);
router.post(
  '/memories',
  [
    body('title').trim().notEmpty().isLength({ max: 80 }),
    body('content').trim().notEmpty().isLength({ max: 500 })
  ],
  createMemory
);
router.patch('/memories/:id', updateMemory);
router.delete('/memories/:id', deleteMemory);
router.delete('/memories', clearMemories);

export default router;
