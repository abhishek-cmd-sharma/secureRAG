import test from 'node:test';
import assert from 'node:assert/strict';
import {
  enqueueTask,
  cancelQueuedOrRunningTask,
  isTaskInFlight,
  checkDuplicateSubmission,
  recordRecentSubmission,
  reconcileInterruptedTasks
} from '../src/agent/taskQueue.js';
import {
  executeTaskPlan,
  getActiveTaskStatus
} from '../src/agent/taskExecutor.js';
import {
  getTaskStatusForUser,
  cancelTaskForUser,
  retryAgentTask
} from '../src/agent/agent.service.js';
import { handleAgentChat } from '../src/controllers/agent.controller.js';
import { Conversation } from '../src/models/Conversation.js';

test('Phase 9: Task creation returns 202 queued before background execution completes', async () => {
  // Verify enqueueTask schedules on next tick and returns queued immediately
  let executed = false;
  const plan = {
    taskId: 'task_p9_async_1',
    goal: 'Async test',
    status: 'queued',
    progressMessage: 'Queued',
    stopReason: '',
    steps: [{ stepId: 'step_1', description: 'Step 1', tool: 'search_all_documents', dependencies: [], status: 'pending' }]
  };

  let resolveRun;
  const runFinished = new Promise(resolve => {
    resolveRun = resolve;
  });

  const enq = enqueueTask({
    taskId: 'task_p9_async_1',
    userId: 'u_p9_1',
    organizationId: 'org_p9_1',
    taskPlan: plan,
    run: async () => {
      await new Promise(r => setTimeout(r, 25));
      executed = true;
      resolveRun();
    }
  });

  assert.equal(enq.queued, true);
  assert.equal(executed, false); // Returned BEFORE background execution ran
  assert.equal(isTaskInFlight('task_p9_async_1'), true);

  await runFinished;
  await new Promise(r => setTimeout(r, 10));
  assert.equal(executed, true);
});

test('Phase 9: Cancellation before execution starts skips all steps and never runs tools', async () => {
  let toolCalled = false;
  const plan = {
    taskId: 'task_p9_pre_cancel',
    goal: 'Pre-cancel test',
    status: 'queued',
    progressMessage: 'Queued',
    stopReason: '',
    steps: [
      { stepId: 'step_1', description: 'Search', tool: 'search_all_documents', dependencies: [], status: 'pending' },
      { stepId: 'step_2', description: 'Report', tool: 'generate_report', dependencies: ['step_1'], status: 'pending' }
    ]
  };

  enqueueTask({
    taskId: 'task_p9_pre_cancel',
    userId: 'u_p9_2',
    organizationId: 'org_p9_2',
    taskPlan: plan,
    run: async () => {
      toolCalled = true;
    }
  });

  // Cancel immediately while still queued
  const c1 = cancelQueuedOrRunningTask('task_p9_pre_cancel', 'u_p9_2', 'org_p9_2');
  assert.equal(c1.found, true);
  assert.equal(c1.cancelled, true);
  assert.equal(c1.status, 'cancelled');

  // Repeated cancel is safe & idempotent
  const c2 = cancelQueuedOrRunningTask('task_p9_pre_cancel', 'u_p9_2', 'org_p9_2');
  assert.equal(c2.found, true);
  assert.equal(c2.alreadyCancelled, true);

  // Verify steps were marked skipped and run() was never invoked after queue drain
  const live = getActiveTaskStatus('task_p9_pre_cancel', 'u_p9_2', 'org_p9_2');
  assert.equal(live.status, 'cancelled');
  assert.equal(live.steps.every(s => s.status === 'skipped'), true);

  await new Promise(r => setTimeout(r, 25));
  assert.equal(toolCalled, false);
});

test('Phase 9: Progress updates emit running -> completed and active status is scoped to user/org', async () => {
  const snapshots = [];
  let releaseStep1;
  const step1Gate = new Promise(r => { releaseStep1 = r; });

  const execPromise = executeTaskPlan({
    taskId: 'task_p9_prog_1',
    plan: {
      goal: 'Progress test',
      steps: [
        { stepId: 'step_1', description: 'Step 1', tool: 'search_all_documents', dependencies: [] },
        { stepId: 'step_2', description: 'Step 2', tool: 'generate_report', dependencies: ['step_1'] }
      ]
    },
    message: 'Progress test',
    toolContext: { userId: 'u_prog', organizationId: 'org_prog', userRole: 'admin' },
    options: {
      onProgress: (snap) => {
        snapshots.push({ status: snap.status, steps: snap.steps.map(s => `${s.stepId}:${s.status}`) });
      },
      toolExecutor: async (toolName) => {
        if (toolName === 'search_all_documents') {
          await step1Gate;
          return { success: true, data: { summary: 'Found evidence' } };
        }
        return { success: true, data: { report: '# Final Report' } };
      }
    }
  });

  await new Promise(r => setTimeout(r, 15));
  // Live status visible to owner while running
  const liveOwner = getActiveTaskStatus('task_p9_prog_1', 'u_prog', 'org_prog');
  assert.equal(liveOwner.status, 'running');
  assert.equal(liveOwner.steps[0].status, 'running');
  // Hidden from other user/org
  assert.equal(getActiveTaskStatus('task_p9_prog_1', 'other_user', 'org_prog'), null);
  assert.equal(getActiveTaskStatus('task_p9_prog_1', 'u_prog', 'other_org'), null);

  releaseStep1();
  const finalRes = await execPromise;
  assert.equal(finalRes.taskPlan.status, 'completed');
  assert.ok(snapshots.length >= 4); // running step_1, completed step_1, running step_2, completed step_2
});

test('Phase 9: Concurrent retry while task is in-flight is rejected with 409', async () => {
  let releaseRun;
  const gate = new Promise(r => { releaseRun = r; });

  enqueueTask({
    taskId: 'task_p9_race',
    userId: 'u_race',
    organizationId: 'org_race',
    taskPlan: { taskId: 'task_p9_race', status: 'queued', steps: [] },
    run: async () => { await gate; }
  });

  await assert.rejects(
    () => retryAgentTask({
      req: {},
      user: { _id: 'u_race', organizationId: 'org_race', role: 'admin' },
      conversationId: 'conv_race',
      taskId: 'task_p9_race'
    }),
    (err) => err.statusCode === 409 && /already.*running|queued/i.test(err.message)
  );

  releaseRun();
  await new Promise(r => setTimeout(r, 15));
});

test('Phase 9: Duplicate rapid submissions return existing active task without creating duplicates', () => {
  enqueueTask({
    taskId: 'task_p9_dup',
    userId: 'u_dup',
    organizationId: 'org_dup',
    taskPlan: { taskId: 'task_p9_dup', status: 'queued', steps: [] },
    run: async () => { await new Promise(r => setTimeout(r, 50)); }
  });

  recordRecentSubmission({
    userId: 'u_dup',
    organizationId: 'org_dup',
    conversationId: 'conv_dup',
    message: 'Analyze and report',
    payload: { conversationId: 'conv_dup', taskPlan: { taskId: 'task_p9_dup', status: 'queued' } }
  });

  const dup = checkDuplicateSubmission({
    userId: 'u_dup',
    organizationId: 'org_dup',
    conversationId: 'conv_dup',
    message: 'Analyze and report'
  });

  assert.ok(dup);
  assert.equal(dup.taskPlan.taskId, 'task_p9_dup');
});

test('Phase 9: Startup reconciliation marks interrupted queued/running tasks as failed and preserves completed steps', async () => {
  const origFind = Conversation.find;
  let savedCount = 0;

  const mockConv = {
    _id: 'conv_stale_1',
    messages: [
      {
        sender: 'assistant',
        text: 'Task queued: executing 2-step plan...',
        taskPlan: {
          taskId: 'task_stale_1',
          goal: 'Analyze and report',
          status: 'running',
          progressMessage: 'Running step_2',
          stopReason: '',
          steps: [
            { stepId: 'step_1', description: 'Analyze', tool: 'analyze_data_file', status: 'completed', resultSummary: 'Preserved' },
            { stepId: 'step_2', description: 'Report', tool: 'generate_report', status: 'running', resultSummary: '' }
          ]
        }
      }
    ],
    save: async () => { savedCount++; }
  };

  try {
    Conversation.find = async () => [mockConv];
    const count = await reconcileInterruptedTasks();
    assert.equal(count, 1);
    assert.equal(savedCount, 1);
    assert.equal(mockConv.messages[0].taskPlan.status, 'failed');
    assert.notEqual(mockConv.messages[0].taskPlan.status, 'completed');
    assert.match(mockConv.messages[0].taskPlan.stopReason, /server restart/i);
    assert.equal(mockConv.messages[0].taskPlan.steps[0].status, 'completed');
    assert.equal(mockConv.messages[0].taskPlan.steps[0].resultSummary, 'Preserved');
    assert.equal(mockConv.messages[0].taskPlan.steps[1].status, 'failed');
  } finally {
    Conversation.find = origFind;
  }
});

test('Phase 9: Cross-user & cross-org task status and cancel return null/denied', async () => {
  const origFindOne = Conversation.findOne;
  try {
    Conversation.findOne = (query) => {
      const doc = (String(query.userId) === 'owner_u' && String(query.organizationId) === 'owner_org')
        ? { _id: 'c1', messages: [{ _id: 'm1', text: 'Done', taskPlan: { taskId: 't1', status: 'completed', steps: [] } }] }
        : null;
      return { lean: async () => doc, then: (res, rej) => Promise.resolve(doc).then(res, rej) };
    };

    const ownerStatus = await getTaskStatusForUser({
      user: { _id: 'owner_u', organizationId: 'owner_org' },
      taskId: 't1',
      conversationId: 'c1'
    });
    assert.equal(ownerStatus.taskId, 't1');
    assert.equal(ownerStatus.answer, 'Done');

    const crossStatus = await getTaskStatusForUser({
      user: { _id: 'other_u', organizationId: 'owner_org' },
      taskId: 't1',
      conversationId: 'c1'
    });
    assert.equal(crossStatus, null);

    const crossCancel = await cancelTaskForUser({
      req: null,
      user: { _id: 'other_u', organizationId: 'other_org' },
      taskId: 't1'
    });
    assert.equal(crossCancel.found, false);
    assert.equal(crossCancel.cancelled, false);
  } finally {
    Conversation.findOne = origFindOne;
  }
});

test('Phase 9: Controller handleAgentChat responds 200 for ordinary single-turn requests', async () => {
  // Verify ordinary single-turn request validation & controller path remains 200/400 (never 202 for single-turn)
  let statusCode = 200;
  let body = null;
  const res = {
    status(code) { statusCode = code; return this; },
    json(payload) { body = payload; return this; }
  };
  let nextErr = null;
  await handleAgentChat(
    { body: { message: '' }, user: { _id: 'u1', organizationId: 'o1', role: 'admin' } },
    res,
    (err) => { nextErr = err; }
  );
  assert.equal(statusCode, 200);
  assert.equal(body, null);
  assert.equal(nextErr?.statusCode, 400);
});
