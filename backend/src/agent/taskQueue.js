import { Conversation } from '../models/Conversation.js';
import { cancelActiveTask, registerQueuedTask } from './taskExecutor.js';

const DEFAULT_MAX_CONCURRENT = parseInt(process.env.AGENT_MAX_CONCURRENT_TASKS || '3', 10);
const DEFAULT_MAX_ACTIVE_PER_USER = parseInt(process.env.AGENT_MAX_TASKS_PER_USER || '3', 10);
const DEFAULT_MAX_QUEUE_SIZE = parseInt(process.env.AGENT_MAX_TASK_QUEUE || '25', 10);

const pendingQueue = [];
const activeTaskIds = new Set();
const userActiveCounts = new Map();
const recentSubmissions = new Map(); // key -> { taskId, conversationId, messageId, taskPlan, createdAt }
let runningCount = 0;
let isShuttingDown = false;

function getUserKey(userId, organizationId) {
  return `${String(organizationId)}:${String(userId)}`;
}

function getSubmissionKey({ userId, organizationId, conversationId, message }) {
  return `${String(organizationId)}:${String(userId)}:${String(conversationId || 'new')}:${String(message || '').trim()}`;
}

export function getQueueStats() {
  return {
    runningCount,
    queuedCount: pendingQueue.length,
    activeCount: activeTaskIds.size
  };
}

export function isTaskInFlight(taskId) {
  return activeTaskIds.has(String(taskId));
}

export function checkDuplicateSubmission({ userId, organizationId, conversationId, message, dedupWindowMs = 2000 }) {
  const key = getSubmissionKey({ userId, organizationId, conversationId, message });
  const existing = recentSubmissions.get(key);
  const existingTaskId = existing?.taskId || existing?.taskPlan?.taskId;
  if (existing && Date.now() - existing.createdAt < dedupWindowMs && existingTaskId && activeTaskIds.has(existingTaskId)) {
    return existing;
  }
  return null;
}

export function recordRecentSubmission({ userId, organizationId, conversationId, message, payload }) {
  const key = getSubmissionKey({ userId, organizationId, conversationId, message });
  recentSubmissions.set(key, {
    ...payload,
    createdAt: Date.now()
  });
  // Prune stale entries
  if (recentSubmissions.size > 100) {
    const cutoff = Date.now() - 10000;
    for (const [k, v] of recentSubmissions.entries()) {
      if (v.createdAt < cutoff) recentSubmissions.delete(k);
    }
  }
}

function drainQueue() {
  if (isShuttingDown) return;
  while (runningCount < DEFAULT_MAX_CONCURRENT && pendingQueue.length > 0) {
    const item = pendingQueue.shift();
    if (!item || item.cancelled) {
      if (item) {
        cleanupTaskTracking(item.taskId, item.userKey);
      }
      continue;
    }

    runningCount++;
    Promise.resolve()
      .then(() => item.run())
      .catch((err) => {
        console.error(`[TaskQueue] Unhandled background task error (${item.taskId}):`, err.message);
      })
      .finally(() => {
        runningCount = Math.max(0, runningCount - 1);
        cleanupTaskTracking(item.taskId, item.userKey);
        drainQueue();
      });
  }
}

function cleanupTaskTracking(taskId, userKey) {
  activeTaskIds.delete(String(taskId));
  const current = userActiveCounts.get(userKey) || 0;
  if (current <= 1) {
    userActiveCounts.delete(userKey);
  } else {
    userActiveCounts.set(userKey, current - 1);
  }
}

/**
 * Enqueues a task for bounded in-process background execution.
 */
export function enqueueTask({ taskId, userId, organizationId, taskPlan, run }) {
  if (isShuttingDown) {
    throw Object.assign(new Error('Server is shutting down; cannot accept new background tasks.'), { statusCode: 503 });
  }

  const id = String(taskId);
  if (activeTaskIds.has(id)) {
    throw Object.assign(new Error('Task is already queued or running.'), { statusCode: 409 });
  }

  const userKey = getUserKey(userId, organizationId);
  const userCount = userActiveCounts.get(userKey) || 0;
  if (userCount >= DEFAULT_MAX_ACTIVE_PER_USER) {
    throw Object.assign(
      new Error(`Maximum active background tasks (${DEFAULT_MAX_ACTIVE_PER_USER}) reached for your account. Please wait for a task to finish or cancel one.`),
      { statusCode: 429 }
    );
  }

  if (pendingQueue.length >= DEFAULT_MAX_QUEUE_SIZE) {
    throw Object.assign(new Error('Task queue is currently full. Please try again shortly.'), { statusCode: 503 });
  }

  registerQueuedTask({ taskId: id, userId, organizationId, taskPlan });
  activeTaskIds.add(id);
  userActiveCounts.set(userKey, userCount + 1);

  pendingQueue.push({
    taskId: id,
    userId,
    organizationId,
    userKey,
    cancelled: false,
    run
  });

  // Schedule drain on next tick so caller returns HTTP 202 before execution begins
  setImmediate(drainQueue);
  return { queued: true, taskId: id };
}

/**
 * Cancels a queued or running task safely.
 */
export function cancelQueuedOrRunningTask(taskId, userId, organizationId) {
  const id = String(taskId);
  const queuedIdx = pendingQueue.findIndex(item => item.taskId === id);
  const res = cancelActiveTask(id, userId, organizationId);
  if (res.found && queuedIdx !== -1 && String(pendingQueue[queuedIdx].userId) === String(userId)) {
    pendingQueue[queuedIdx].cancelled = true;
  }
  return res;
}

/**
 * Reconciles any tasks left in 'queued' or 'running' state in MongoDB after an unexpected restart.
 * Never marks interrupted tasks as completed; preserves completed steps for safe user retry.
 */
export async function reconcileInterruptedTasks() {
  try {
    const staleConvs = await Conversation.find({
      'messages.taskPlan.status': { $in: ['queued', 'running'] }
    });

    let reconciledCount = 0;
    for (const conv of staleConvs) {
      let modified = false;
      for (const msg of conv.messages || []) {
        if (msg.taskPlan && ['queued', 'running'].includes(msg.taskPlan.status)) {
          msg.taskPlan.status = 'failed';
          msg.taskPlan.stopReason = 'Interrupted by server restart before completion.';
          msg.taskPlan.progressMessage = 'Task was interrupted by a server restart. Completed steps are preserved; click Retry Incomplete Steps to resume.';
          for (const step of msg.taskPlan.steps || []) {
            if (step.status === 'running' || step.status === 'pending') {
              step.status = 'failed';
              step.error = 'Interrupted by server restart.';
            }
          }
          if (!msg.text || msg.text.startsWith('Task queued:')) {
            msg.text = 'Task execution was interrupted by a server restart before completion. Completed steps have been preserved; you can retry incomplete steps.';
          }
          modified = true;
          reconciledCount++;
        }
      }
      if (modified) {
        await conv.save();
      }
    }

    if (reconciledCount > 0) {
      console.log(`[TaskQueue] Reconciled ${reconciledCount} interrupted background task(s) from previous process.`);
    }
    return reconciledCount;
  } catch (err) {
    console.warn(`[TaskQueue] Startup reconciliation warning: ${err.message}`);
    return 0;
  }
}

export function shutdownTaskQueue() {
  isShuttingDown = true;
  while (pendingQueue.length > 0) {
    const item = pendingQueue.shift();
    if (item) {
      item.cancelled = true;
      cancelActiveTask(item.taskId, item.userId, item.organizationId);
      cleanupTaskTracking(item.taskId, item.userKey);
    }
  }
}
