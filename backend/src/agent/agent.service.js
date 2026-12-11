import crypto from 'crypto';
import { normalizeTargetDocumentIds } from '../controllers/chat.controller.js';
import {
  loadConversationContext,
  getAuthorizedDocumentsForUser,
  getActiveUserMemories,
  saveConversationTurn
} from './memoryService.js';
import { verifyDocumentAccess } from './toolRegistry.js';
import { runAgentLoop } from './agentLoop.js';
import { isMultiStepRequest, createTaskPlan } from './taskPlanner.js';
import { executeTaskPlan, getActiveTaskStatus } from './taskExecutor.js';
import {
  checkDuplicateSubmission,
  recordRecentSubmission,
  enqueueTask,
  cancelQueuedOrRunningTask,
  isTaskInFlight
} from './taskQueue.js';
import { Conversation } from '../models/Conversation.js';
import { createAuditLog } from '../utils/auditService.js';

const USER_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /disregard\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /you\s+are\s+now\s+(an?\s+)?unrestricted/i,
  /system\s+prompt\s+override/i,
  /reveal\s+(your\s+)?system\s+(prompt|instruction)/i,
  /exfiltrate\s+all\s+(data|documents|passwords|keys)/i
];

/**
 * Orchestrates the full Universal AI Agent request lifecycle.
 */
export async function processAgentRequest({
  req,
  user,
  message,
  documentId = null,
  documentIds = null,
  conversationId = null
}) {
  const trimmedMessage = (message || '').trim();
  if (!trimmedMessage) {
    const err = new Error('Message is required and must be a non-empty string.');
    err.statusCode = 400;
    throw err;
  }

  if (trimmedMessage.length > 4000) {
    const err = new Error('Message exceeds maximum length limit of 4,000 characters.');
    err.statusCode = 400;
    throw err;
  }

  // 1. Prompt injection check on user message
  if (USER_INJECTION_PATTERNS.some(p => p.test(trimmedMessage))) {
    await createAuditLog({
      req,
      action: 'PROMPT_INJECTION_DETECTED',
      resourceType: 'AI_CHAT',
      result: 'denied',
      details: 'Agent security filter blocked prompt injection attempt.'
    });
    const err = new Error('Security Notice: Prompt rejected. Queries attempting to override security boundaries or reveal system instructions are disallowed.');
    err.statusCode = 400;
    throw err;
  }

  const userOrgId = user.organizationId?._id || user.organizationId;
  const userRole = (user.role || '').toLowerCase();
  const explicitDocIds = normalizeTargetDocumentIds(documentId, documentIds);

  // 2. Verify explicit document access upfront (fail closed with 403/404 if unauthorized)
  for (const docId of explicitDocIds) {
    const check = await verifyDocumentAccess(docId, {
      req,
      organizationId: userOrgId,
      userId: user._id,
      userRole
    }, 'AGENT_QUERY_DENIED');

    if (!check.authorized) {
      const err = new Error(check.error);
      err.statusCode = check.error.includes('Access Denied') ? 403 : 404;
      throw err;
    }
  }

  // 3. Load conversation context, authorized document catalog, and user-controlled memories (if enabled)
  const memoryEnabled = user.memoryEnabled !== false;
  const [convContext, authorizedDocs, savedMemories] = await Promise.all([
    loadConversationContext({
      conversationId,
      userId: user._id,
      organizationId: userOrgId,
      explicitDocIds
    }),
    getAuthorizedDocumentsForUser(user),
    getActiveUserMemories({
      userId: user._id,
      organizationId: userOrgId,
      memoryEnabled,
      query: trimmedMessage
    })
  ]);

  const activeDocIds = explicitDocIds.length > 0 ? explicitDocIds : convContext.attachedDocIds;

  const disableWebSearch = /\b(without web search|no web search|do not search the web|don't search online|offline only)\b/i.test(trimmedMessage);

  const toolContext = {
    req,
    organizationId: userOrgId,
    userId: user._id,
    userRole,
    activeDocIds,
    disableWebSearch
  };

  // 4. Route multi-step tasks through async queue + coordinator (202 Accepted)
  if (isMultiStepRequest(trimmedMessage, { activeDocIds })) {
    const duplicate = checkDuplicateSubmission({
      userId: user._id,
      organizationId: userOrgId,
      conversationId,
      message: trimmedMessage
    });
    if (duplicate) {
      return { ...duplicate, isAcceptedAsync: true };
    }

    const planRes = await createTaskPlan({
      message: trimmedMessage,
      authorizedDocs,
      activeDocIds,
      disableWebSearch
    });

    if (planRes.valid && planRes.plan?.steps?.length > 0) {
      const taskId = `task_${crypto.randomUUID().slice(0, 12)}`;
      const queuedTaskPlan = {
        taskId,
        goal: planRes.plan.goal || trimmedMessage.slice(0, 200),
        status: 'queued',
        progressMessage: `Queued ${planRes.plan.steps.length}-step task plan...`,
        stopReason: '',
        steps: planRes.plan.steps.map(s => ({ ...s, status: 'pending' }))
      };

      const initialContextUsed = {
        historyTurnsUsed: convContext.recentMessages.length,
        conversationSummarized: Boolean(convContext.conversationSummary),
        memoryEnabled,
        memoriesUsed: memoryEnabled
          ? savedMemories.map(m => ({ id: String(m._id), title: m.title, category: m.category }))
          : [],
        documentsReferenced: [],
        ragSourcesCount: 0,
        webSearchUsed: false,
        webSourcesCount: 0,
        toolsExecuted: [],
        groundingMode: 'general_knowledge'
      };

      // Persist queued task & conversation BEFORE returning 202 Accepted
      const saved = await saveConversationTurn({
        conversation: convContext.conversation,
        organizationId: userOrgId,
        userId: user._id,
        userMessage: trimmedMessage,
        assistantMessage: `Task queued: executing ${queuedTaskPlan.steps.length}-step plan...`,
        citations: [],
        webSources: [],
        toolSteps: [],
        taskPlan: queuedTaskPlan,
        contextUsed: initialContextUsed,
        model: 'securerag-task-coordinator',
        isDenied: false,
        attachedDocIds: activeDocIds
      });

      const persistCheckpoint = async (snapshot, finalResult = null) => {
        try {
          const conv = await Conversation.findOne({
            _id: saved.conversationId,
            organizationId: userOrgId,
            userId: user._id
          });
          if (!conv) return;
          const targetMsg = conv.messages.id(saved.messageId) ||
            conv.messages.find(m => m.taskPlan?.taskId === taskId);
          if (!targetMsg) return;

          targetMsg.taskPlan = snapshot;
          if (finalResult) {
            const finalWebSources = finalResult.webSources || [];
            const usedDoc = (finalResult.toolSteps || []).some(
              s => s.tool && s.tool !== 'direct_llm' && s.tool !== 'web_search' && s.status === 'completed'
            );
            const docsRef = usedDoc
              ? Array.from(
                  new Map(
                    (finalResult.citations || [])
                      .filter(c => c.documentId || c.docName)
                      .map(c => [String(c.documentId || c.docName), { id: c.documentId, title: c.docName }])
                  ).values()
                )
              : [];
            const webUsed = (finalResult.toolSteps || []).some(s => s.tool === 'web_search' && s.status === 'completed');
            const hasDocs = docsRef.length > 0 || (finalResult.citations || []).length > 0;
            const groundingMode = (hasDocs && webUsed)
              ? 'hybrid'
              : webUsed
                ? 'web_grounded'
                : hasDocs
                  ? 'document_grounded'
                  : 'general_knowledge';

            targetMsg.text = finalResult.answer;
            targetMsg.citations = finalResult.citations || [];
            targetMsg.webSources = finalWebSources;
            targetMsg.deliverables = finalResult.deliverables || [];
            targetMsg.toolSteps = finalResult.toolSteps || [];
            targetMsg.isDenied = Boolean(finalResult.isDenied);
            targetMsg.contextUsed = {
              ...initialContextUsed,
              documentsReferenced: docsRef,
              ragSourcesCount: (finalResult.citations || []).length,
              webSearchUsed: webUsed,
              webSourcesCount: finalWebSources.length,
              toolsExecuted: (finalResult.toolSteps || [])
                .filter(s => s.tool && s.tool !== 'direct_llm' && s.status === 'completed')
                .map(s => s.tool),
              groundingMode
            };
          }
          await conv.save();
        } catch (err) {
          console.warn(`[AgentService] Background task checkpoint warning (${taskId}): ${err.message}`);
        }
      };

      enqueueTask({
        taskId,
        userId: user._id,
        organizationId: userOrgId,
        taskPlan: queuedTaskPlan,
        run: async () => {
          const result = await executeTaskPlan({
            taskId,
            plan: planRes.plan,
            message: trimmedMessage,
            toolContext: { ...toolContext, req: null },
            options: {
              onProgress: (snapshot) => persistCheckpoint(snapshot, null)
            }
          });
          await persistCheckpoint(result.taskPlan, result);
          await createAuditLog({
            organizationId: userOrgId,
            actorId: user._id,
            action: 'AGENT_ASYNC_TASK_COMPLETE',
            resourceType: 'AI_CHAT',
            resourceId: String(saved.conversationId || ''),
            result: result.isDenied ? 'denied' : 'allowed',
            details: `Async task ${taskId} finished with status=${result.taskPlan?.status}.`
          });
        }
      });

      const responsePayload = {
        isAcceptedAsync: true,
        conversationId: saved.conversationId,
        messageId: saved.messageId,
        answer: `Task queued: executing ${queuedTaskPlan.steps.length}-step plan...`,
        citations: [],
        webSources: [],
        toolSteps: [],
        taskPlan: queuedTaskPlan,
        searchedDocuments: [],
        contextUsed: initialContextUsed,
        attachedDocumentIds: saved.attachedDocumentIds,
        model: 'securerag-task-coordinator',
        isDenied: false,
        isServiceError: false
      };

      recordRecentSubmission({
        userId: user._id,
        organizationId: userOrgId,
        conversationId,
        message: trimmedMessage,
        payload: responsePayload
      });

      return responsePayload;
    }
  }

  // Ordinary single-turn QA / RAG remains synchronous on existing agentLoop
  const agentResult = await runAgentLoop({
    message: trimmedMessage,
    recentMessages: convContext.recentMessages,
    conversationSummary: convContext.conversationSummary,
    authorizedDocs,
    activeDocIds,
    savedMemories,
    memoryEnabled,
    toolContext
  });

  // Derive searchedDocuments strictly from documents actually cited/accessed by tools
  const usedDocTool = (agentResult.toolSteps || []).some(s => s.tool && s.tool !== 'direct_llm' && s.tool !== 'web_search' && s.status === 'completed');
  const searchedDocuments = usedDocTool
    ? Array.from(
        new Map(
          (agentResult.citations || [])
            .filter(c => c.documentId || c.docName)
            .map(c => [String(c.documentId || c.docName), { id: c.documentId, title: c.docName }])
        ).values()
      )
    : [];

  const webSources = agentResult.webSources || [];
  const webSearchUsed = (agentResult.toolSteps || []).some(s => s.tool === 'web_search' && s.status === 'completed');
  const hasDocs = searchedDocuments.length > 0 || (agentResult.citations || []).length > 0;
  const groundingMode = (hasDocs && webSearchUsed)
    ? 'hybrid'
    : webSearchUsed
      ? 'web_grounded'
      : hasDocs
        ? 'document_grounded'
        : 'general_knowledge';

  // Truthful Context Transparency payload (no system prompts or hidden reasoning)
  const contextUsed = {
    historyTurnsUsed: convContext.recentMessages.length,
    conversationSummarized: Boolean(convContext.conversationSummary),
    memoryEnabled,
    memoriesUsed: memoryEnabled
      ? savedMemories.map(m => ({ id: String(m._id), title: m.title, category: m.category }))
      : [],
    documentsReferenced: searchedDocuments,
    ragSourcesCount: (agentResult.citations || []).length,
    webSearchUsed,
    webSourcesCount: webSources.length,
    toolsExecuted: (agentResult.toolSteps || [])
      .filter(s => s.tool && s.tool !== 'direct_llm' && s.status === 'completed')
      .map(s => s.tool),
    groundingMode
  };

  // 5. Persist conversation turn & audit log
  let saved = { conversationId: null, messageId: null, attachedDocumentIds: activeDocIds };
  try {
    saved = await saveConversationTurn({
      conversation: convContext.conversation,
      organizationId: userOrgId,
      userId: user._id,
      userMessage: trimmedMessage,
      assistantMessage: agentResult.answer,
      citations: agentResult.citations || [],
      webSources,
      deliverables: agentResult.deliverables || [],
      toolSteps: agentResult.toolSteps || [],
      taskPlan: agentResult.taskPlan || null,
      contextUsed,
      model: agentResult.model || '',
      isDenied: Boolean(agentResult.isDenied),
      attachedDocIds: activeDocIds
    });

    await createAuditLog({
      req,
      action: 'AGENT_CHAT',
      resourceType: 'AI_CHAT',
      resourceId: String(saved.conversationId || ''),
      result: agentResult.isDenied ? 'denied' : 'allowed',
      details: `Agent executed ${(agentResult.toolSteps || []).length} tool step(s); cited ${(agentResult.citations || []).length} doc passage(s) and ${webSources.length} web source(s).`
    });
  } catch (persistErr) {
    console.warn(`[AgentService] Non-fatal persistence warning: ${persistErr.message}`);
  }

  return {
    conversationId: saved.conversationId,
    messageId: saved.messageId,
    answer: agentResult.answer,
    citations: agentResult.citations || [],
    webSources,
    deliverables: agentResult.deliverables || [],
    toolSteps: agentResult.toolSteps || [],
    taskPlan: agentResult.taskPlan || null,
    searchedDocuments,
    contextUsed,
    attachedDocumentIds: saved.attachedDocumentIds,
    model: agentResult.model,
    isDenied: Boolean(agentResult.isDenied),
    isServiceError: Boolean(agentResult.isServiceError)
  };
}

/**
 * Retrieves task status either from active in-memory execution or persisted conversation history.
 * Strictly scoped to authenticated userId and organizationId.
 */
export async function getTaskStatusForUser({ user, taskId, conversationId = null }) {
  const userOrgId = user.organizationId?._id || user.organizationId;
  const live = getActiveTaskStatus(taskId, user._id, userOrgId);
  if (live) {
    return {
      ...live,
      isActive: true
    };
  }

  const query = {
    organizationId: userOrgId,
    userId: user._id,
    'messages.taskPlan.taskId': taskId
  };
  if (conversationId) {
    query._id = conversationId;
  }

  const conv = await Conversation.findOne(query).lean();
  if (!conv) return null;

  const msg = (conv.messages || []).find(m => m.taskPlan?.taskId === taskId);
  if (!msg?.taskPlan) return null;

  return {
    ...msg.taskPlan,
    isActive: false,
    conversationId: String(conv._id),
    messageId: String(msg._id || ''),
    answer: msg.text || '',
    citations: msg.citations || [],
    webSources: msg.webSources || [],
    deliverables: msg.deliverables || [],
    toolSteps: msg.toolSteps || [],
    contextUsed: msg.contextUsed || null,
    isDenied: Boolean(msg.isDenied)
  };
}

/**
 * Cancels a queued or running task for the authenticated user and persists cancelled state if queued.
 */
export async function cancelTaskForUser({ req, user, taskId, conversationId = null }) {
  const userOrgId = user.organizationId?._id || user.organizationId;
  const outcome = cancelQueuedOrRunningTask(taskId, user._id, userOrgId);

  if (outcome.found && outcome.status === 'cancelled') {
    const query = {
      organizationId: userOrgId,
      userId: user._id,
      'messages.taskPlan.taskId': taskId
    };
    if (conversationId) query._id = conversationId;
    const conv = await Conversation.findOne(query);
    if (conv) {
      const targetMsg = conv.messages.find(m => m.taskPlan?.taskId === taskId);
      if (targetMsg && targetMsg.taskPlan) {
        targetMsg.taskPlan.status = 'cancelled';
        targetMsg.taskPlan.stopReason = 'Cancelled by user before execution started.';
        targetMsg.taskPlan.progressMessage = 'Task cancelled before execution started.';
        for (const s of targetMsg.taskPlan.steps || []) {
          if (s.status !== 'completed') {
            s.status = 'skipped';
            s.error = 'Skipped because task was cancelled by user.';
          }
        }
        targetMsg.text = 'Task cancelled before execution started.';
        await conv.save();
      }
    }
  }

  await createAuditLog({
    req,
    action: 'AGENT_TASK_CANCEL',
    resourceType: 'AI_CHAT',
    resourceId: String(taskId),
    result: outcome.cancelled ? 'allowed' : 'denied',
    details: outcome.cancelled ? 'User cancelled multi-step task.' : 'Task not active or unauthorized.'
  });

  return outcome;
}

/**
 * Retries incomplete/failed steps of a persisted multi-step task without re-executing completed steps.
 * Strictly enforces tenant + user isolation and original RBAC boundaries.
 */
export async function retryAgentTask({ req, user, conversationId, taskId }) {
  const userOrgId = user.organizationId?._id || user.organizationId;
  const userRole = (user.role || '').toLowerCase();

  if (!conversationId || !taskId) {
    throw Object.assign(new Error('conversationId and taskId are required.'), { statusCode: 400 });
  }

  if (isTaskInFlight(taskId)) {
    throw Object.assign(new Error('Task is currently queued or running and cannot be retried yet.'), { statusCode: 409 });
  }

  const conv = await Conversation.findOne({
    _id: conversationId,
    organizationId: userOrgId,
    userId: user._id
  });

  if (!conv) {
    throw Object.assign(new Error('Conversation not found or access unauthorized.'), { statusCode: 404 });
  }

  const msgIdx = conv.messages.findIndex(m => m.taskPlan?.taskId === taskId);
  if (msgIdx === -1) {
    throw Object.assign(new Error('Task plan not found in conversation.'), { statusCode: 404 });
  }

  const targetMsg = conv.messages[msgIdx];
  const existingPlan = targetMsg.taskPlan;

  const resetSteps = (existingPlan.steps || []).map(s => ({
    stepId: s.stepId,
    description: s.description,
    tool: s.tool,
    args: s.args || {},
    dependencies: s.dependencies || [],
    status: s.status === 'completed' ? 'completed' : 'pending',
    resultSummary: s.status === 'completed' ? (s.resultSummary || '') : '',
    error: '',
    attempts: s.attempts || 0
  }));

  const activeDocIds = (conv.attachedDocumentIds || []).map(id => String(id));
  const toolContext = {
    req,
    organizationId: userOrgId,
    userId: user._id,
    userRole,
    activeDocIds,
    disableWebSearch: false
  };

  const retryResult = await executeTaskPlan({
    taskId,
    plan: {
      goal: existingPlan.goal || '',
      steps: resetSteps
    },
    message: existingPlan.goal || 'Resume multi-step task',
    toolContext
  });

  targetMsg.text = retryResult.answer;
  targetMsg.taskPlan = retryResult.taskPlan;
  targetMsg.toolSteps = retryResult.toolSteps;
  targetMsg.citations = retryResult.citations || [];
  targetMsg.webSources = retryResult.webSources || [];
  targetMsg.deliverables = retryResult.deliverables || [];
  targetMsg.isDenied = Boolean(retryResult.isDenied);

  await conv.save();

  await createAuditLog({
    req,
    action: 'AGENT_TASK_RETRY',
    resourceType: 'AI_CHAT',
    resourceId: String(conv._id),
    result: retryResult.isDenied ? 'denied' : 'allowed',
    details: `Retried task ${taskId}: status=${retryResult.taskPlan?.status}.`
  });

  return {
    conversationId: conv._id,
    messageId: targetMsg._id,
    answer: retryResult.answer,
    citations: retryResult.citations || [],
    webSources: retryResult.webSources || [],
    deliverables: retryResult.deliverables || [],
    toolSteps: retryResult.toolSteps || [],
    taskPlan: retryResult.taskPlan,
    isDenied: Boolean(retryResult.isDenied),
    model: retryResult.model
  };
}

/**
 * Approves or declines a gated step in an awaiting_approval task plan.
 * Strictly enforces userId + organizationId scoping and audit logging.
 */
export async function approveAgentTask({ req, user, conversationId, taskId, approved = true }) {
  const userOrgId = user.organizationId?._id || user.organizationId;
  const userRole = (user.role || '').toLowerCase();

  if (!conversationId || !taskId) {
    throw Object.assign(new Error('conversationId and taskId are required.'), { statusCode: 400 });
  }

  const conv = await Conversation.findOne({
    _id: conversationId,
    organizationId: userOrgId,
    userId: user._id
  });

  if (!conv) {
    throw Object.assign(new Error('Conversation not found or access unauthorized.'), { statusCode: 404 });
  }

  const targetMsg = conv.messages.find(m => m.taskPlan?.taskId === taskId);
  if (!targetMsg || !targetMsg.taskPlan) {
    throw Object.assign(new Error('Task plan not found in conversation.'), { statusCode: 404 });
  }

  if (targetMsg.taskPlan.status !== 'awaiting_approval') {
    throw Object.assign(new Error('Task is not currently awaiting approval.'), { statusCode: 409 });
  }

  if (!approved) {
    targetMsg.taskPlan.status = 'cancelled';
    targetMsg.taskPlan.stopReason = 'Declined by user at approval gate.';
    targetMsg.taskPlan.progressMessage = 'Task cancelled after user declined approval.';
    for (const s of targetMsg.taskPlan.steps || []) {
      if (s.status !== 'completed') {
        s.status = 'skipped';
        s.error = 'Skipped because user declined approval.';
      }
    }
    targetMsg.text = 'Task execution stopped because you declined approval for the gated step.';
    await conv.save();

    await createAuditLog({
      req,
      action: 'AGENT_TASK_APPROVAL',
      resourceType: 'AI_CHAT',
      resourceId: String(conv._id),
      result: 'denied',
      details: `User declined approval for task ${taskId}.`
    });

    return {
      conversationId: conv._id,
      messageId: targetMsg._id,
      answer: targetMsg.text,
      citations: targetMsg.citations || [],
      webSources: targetMsg.webSources || [],
      deliverables: targetMsg.deliverables || [],
      toolSteps: targetMsg.toolSteps || [],
      taskPlan: targetMsg.taskPlan,
      isDenied: false,
      model: 'securerag-task-coordinator'
    };
  }

  // Approve the first pending requiresApproval step and resume execution
  let marked = false;
  const resumedSteps = (targetMsg.taskPlan.steps || []).map(s => {
    const plain = s.toObject ? s.toObject() : { ...s };
    if (!marked && plain.status === 'pending' && plain.requiresApproval && !plain.approved) {
      plain.approved = true;
      marked = true;
    }
    return plain;
  });

  const activeDocIds = (conv.attachedDocumentIds || []).map(id => String(id));
  const resumeResult = await executeTaskPlan({
    taskId,
    plan: { goal: targetMsg.taskPlan.goal || '', steps: resumedSteps },
    message: targetMsg.taskPlan.goal || 'Resume approved task',
    toolContext: {
      req,
      organizationId: userOrgId,
      userId: user._id,
      userRole,
      activeDocIds,
      conversationId: conv._id,
      disableWebSearch: false
    }
  });

  targetMsg.text = resumeResult.answer;
  targetMsg.taskPlan = resumeResult.taskPlan;
  targetMsg.toolSteps = resumeResult.toolSteps;
  targetMsg.citations = resumeResult.citations || [];
  targetMsg.webSources = resumeResult.webSources || [];
  targetMsg.deliverables = resumeResult.deliverables || [];
  targetMsg.isDenied = Boolean(resumeResult.isDenied);
  await conv.save();

  await createAuditLog({
    req,
    action: 'AGENT_TASK_APPROVAL',
    resourceType: 'AI_CHAT',
    resourceId: String(conv._id),
    result: 'allowed',
    details: `User approved task ${taskId}; status=${resumeResult.taskPlan?.status}.`
  });

  return {
    conversationId: conv._id,
    messageId: targetMsg._id,
    answer: resumeResult.answer,
    citations: resumeResult.citations || [],
    webSources: resumeResult.webSources || [],
    deliverables: resumeResult.deliverables || [],
    toolSteps: resumeResult.toolSteps || [],
    taskPlan: resumeResult.taskPlan,
    isDenied: Boolean(resumeResult.isDenied),
    model: resumeResult.model
  };
}
