import {
  processAgentRequest,
  getTaskStatusForUser,
  cancelTaskForUser,
  retryAgentTask,
  approveAgentTask
} from '../agent/agent.service.js';
import { getDeliverableForDownload } from '../services/deliverable.service.js';
import { DELIVERABLES_BUCKET, openGridFSDownloadStream } from '../services/gridfs.service.js';
import { getGeminiFunctionDeclarations } from '../agent/toolRegistry.js';
import {
  listUserMemoriesForManagement,
  setUserMemoryEnabled,
  createUserMemory,
  updateUserMemory,
  deleteUserMemory,
  clearAllUserMemories
} from '../agent/memoryService.js';
import { createAuditLog } from '../utils/auditService.js';

/**
 * POST /api/agent/chat
 * Unified natural-language endpoint for general QA, document analysis, and multi-step agent workflows.
 */
export async function handleAgentChat(req, res, next) {
  try {
    const { message, question, documentId, documentIds, conversationId } = req.body;
    const userMessage = message || question;

    const result = await processAgentRequest({
      req,
      user: req.user,
      message: userMessage,
      documentId,
      documentIds,
      conversationId
    });

    res.status(result.isAcceptedAsync ? 202 : 200).json({
      success: true,
      data: result
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/agent/capabilities
 * Returns available agent tools (names and descriptions only; no internal prompts).
 */
export function getAgentCapabilities(req, res) {
  const tools = getGeminiFunctionDeclarations().map(t => ({
    name: t.name,
    description: t.description
  }));

  res.json({
    success: true,
    data: {
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      tools
    }
  });
}

export async function getMemories(req, res, next) {
  try {
    const userOrgId = req.user.organizationId?._id || req.user.organizationId;
    const data = await listUserMemoriesForManagement({
      userId: req.user._id,
      organizationId: userOrgId
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function updateMemorySettings(req, res, next) {
  try {
    const userOrgId = req.user.organizationId?._id || req.user.organizationId;
    const { memoryEnabled } = req.body;
    const data = await setUserMemoryEnabled({
      userId: req.user._id,
      organizationId: userOrgId,
      enabled: Boolean(memoryEnabled)
    });

    await createAuditLog({
      req,
      action: data.memoryEnabled ? 'MEMORY_ENABLED' : 'MEMORY_DISABLED',
      resourceType: 'MEMORY',
      resourceId: String(req.user._id),
      result: 'allowed',
      details: `User set AI memoryEnabled=${data.memoryEnabled}.`
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function createMemory(req, res, next) {
  try {
    const userOrgId = req.user.organizationId?._id || req.user.organizationId;
    const { title, content, category, projectKey, tags, expiresAt, resolveConflict } = req.body;
    const mem = await createUserMemory({
      userId: req.user._id,
      organizationId: userOrgId,
      title,
      content,
      category,
      projectKey,
      tags,
      expiresAt,
      resolveConflict: resolveConflict !== false,
      source: 'user'
    });

    await createAuditLog({
      req,
      action: 'MEMORY_CREATED',
      resourceType: 'MEMORY',
      resourceId: mem.id,
      resourceName: mem.title,
      result: 'allowed',
      details: `User saved AI memory preference (${mem.category}).`
    });

    res.status(201).json({ success: true, data: mem });
  } catch (err) {
    next(err);
  }
}

export async function updateMemory(req, res, next) {
  try {
    const userOrgId = req.user.organizationId?._id || req.user.organizationId;
    const { id } = req.params;
    const { title, content, category } = req.body;
    const mem = await updateUserMemory({
      memoryId: id,
      userId: req.user._id,
      organizationId: userOrgId,
      title,
      content,
      category
    });

    await createAuditLog({
      req,
      action: 'MEMORY_UPDATED',
      resourceType: 'MEMORY',
      resourceId: mem.id,
      resourceName: mem.title,
      result: 'allowed',
      details: 'User updated AI memory entry.'
    });

    res.json({ success: true, data: mem });
  } catch (err) {
    next(err);
  }
}

export async function deleteMemory(req, res, next) {
  try {
    const userOrgId = req.user.organizationId?._id || req.user.organizationId;
    const { id } = req.params;
    const result = await deleteUserMemory({
      memoryId: id,
      userId: req.user._id,
      organizationId: userOrgId
    });

    await createAuditLog({
      req,
      action: 'MEMORY_DELETED',
      resourceType: 'MEMORY',
      resourceId: result.deletedId,
      result: 'allowed',
      details: 'User deleted AI memory entry.'
    });

    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function clearMemories(req, res, next) {
  try {
    const userOrgId = req.user.organizationId?._id || req.user.organizationId;
    const result = await clearAllUserMemories({
      userId: req.user._id,
      organizationId: userOrgId
    });

    await createAuditLog({
      req,
      action: 'MEMORY_CLEARED',
      resourceType: 'MEMORY',
      resourceId: String(req.user._id),
      result: 'allowed',
      details: `User cleared ${result.deletedCount} AI memory entries.`
    });

    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function getTaskStatus(req, res, next) {
  try {
    const { taskId } = req.params;
    const { conversationId } = req.query;
    const taskPlan = await getTaskStatusForUser({
      user: req.user,
      taskId,
      conversationId: conversationId || null
    });
    if (!taskPlan) {
      return res.status(404).json({ success: false, message: 'Task not found or access unauthorized.' });
    }
    res.json({ success: true, data: taskPlan });
  } catch (err) {
    next(err);
  }
}

export async function cancelTask(req, res, next) {
  try {
    const { taskId } = req.params;
    const outcome = await cancelTaskForUser({
      req,
      user: req.user,
      taskId,
      conversationId: req.body?.conversationId || null
    });

    if (!outcome.found) {
      return res.status(404).json({ success: false, message: 'Active task not found or already finished.' });
    }
    res.json({ success: true, data: outcome });
  } catch (err) {
    next(err);
  }
}

export async function retryTask(req, res, next) {
  try {
    const { taskId } = req.params;
    const { conversationId } = req.body;
    const result = await retryAgentTask({
      req,
      user: req.user,
      conversationId,
      taskId
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function approveTask(req, res, next) {
  try {
    const { taskId } = req.params;
    const { conversationId, approved = true } = req.body;
    const result = await approveAgentTask({
      req,
      user: req.user,
      conversationId,
      taskId,
      approved: Boolean(approved)
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function downloadDeliverable(req, res, next) {
  try {
    const userOrgId = req.user.organizationId?._id || req.user.organizationId;
    const { id } = req.params;
    const doc = await getDeliverableForDownload({
      deliverableId: id,
      userId: req.user._id,
      organizationId: userOrgId
    });

    await createAuditLog({
      req,
      action: 'DELIVERABLE_DOWNLOADED',
      resourceType: 'DOCUMENT',
      resourceId: String(doc._id),
      resourceName: doc.fileName,
      result: 'allowed',
      details: `User downloaded generated ${doc.format.toUpperCase()} deliverable.`
    });

    res.setHeader('Content-Type', doc.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${doc.fileName.replace(/"/g, '')}"`);
    if (doc.useGridFs && doc.gridfsFileId) {
      const stream = openGridFSDownloadStream(doc.gridfsFileId, DELIVERABLES_BUCKET);
      stream.on('error', next);
      stream.pipe(res);
    } else {
      res.sendFile(doc.resolvedPath);
    }
  } catch (err) {
    next(err);
  }
}
