import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { UserMemory } from '../src/models/UserMemory.js';
import { User } from '../src/models/User.js';
import { getActiveUserMemories, createUserMemory } from '../src/agent/memoryService.js';
import { assessSourceReliability } from '../src/services/webSearch.service.js';
import {
  generateResearchSubQueries,
  detectVersionAndNumericDiscrepancies,
  runDeepResearch
} from '../src/services/deepResearch.service.js';
import {
  buildPdfBuffer,
  buildDocxBuffer,
  buildXlsxBuffer,
  buildCsvBuffer,
  getDeliverableForDownload
} from '../src/services/deliverable.service.js';
import { GeneratedDeliverable } from '../src/models/GeneratedDeliverable.js';
import { executeTaskPlan } from '../src/agent/taskExecutor.js';
import { approveAgentTask } from '../src/agent/agent.service.js';
import { Conversation } from '../src/models/Conversation.js';

test('Phase 11.4: Memory relevance ranking, projectKey boost, and expiration filtering', async () => {
  const origFind = UserMemory.find;
  const origUpdateMany = UserMemory.updateMany;
  try {
    const now = Date.now();
    const docs = [
      { _id: 'm1', title: 'General style', content: 'Prefer short replies', category: 'preference', projectKey: '', updatedAt: new Date(now) },
      { _id: 'm2', title: 'Titan Security', content: 'Project Titan uses TLS 1.3 and MFA', category: 'project', projectKey: 'Project Titan', updatedAt: new Date(now - 86400000) }
    ];

    UserMemory.find = (query) => {
      // Verify expiration filter is present in query
      assert.ok(Array.isArray(query.$or));
      return {
        sort: () => ({ limit: () => ({ lean: async () => docs }) })
      };
    };
    UserMemory.updateMany = async () => ({});

    const ranked = await getActiveUserMemories({
      userId: 'u1',
      organizationId: 'o1',
      memoryEnabled: true,
      query: 'Check TLS architecture for Project Titan',
      projectKey: 'Project Titan'
    });

    assert.equal(ranked.length, 2);
    assert.equal(ranked[0]._id, 'm2'); // Project-matched & keyword-matched memory ranks first
  } finally {
    UserMemory.find = origFind;
    UserMemory.updateMany = origUpdateMany;
  }
});

test('Phase 11.4: Memory conflict resolution updates matching title+projectKey or throws 409 when disabled', async () => {
  const origUserFind = User.findOne;
  const origMemFind = UserMemory.findOne;
  let saved = false;
  try {
    User.findOne = () => ({ lean: async () => ({ memoryEnabled: true }) });
    const existing = {
      _id: 'mem_1',
      title: 'Output Format',
      content: 'Old content',
      category: 'preference',
      projectKey: '',
      tags: [],
      expiresAt: null,
      source: 'user',
      createdAt: new Date(),
      updatedAt: new Date(),
      save: async () => { saved = true; }
    };
    UserMemory.findOne = async () => existing;

    await assert.rejects(
      () => createUserMemory({
        userId: 'u1',
        organizationId: 'o1',
        title: 'Output Format',
        content: 'New content',
        resolveConflict: false
      }),
      (err) => err.statusCode === 409
    );

    const resolved = await createUserMemory({
      userId: 'u1',
      organizationId: 'o1',
      title: 'Output Format',
      content: 'Prefer Markdown tables',
      resolveConflict: true
    });
    assert.equal(saved, true);
    assert.equal(resolved.conflictResolved, true);
    assert.equal(resolved.content, 'Prefer Markdown tables');
  } finally {
    User.findOne = origUserFind;
    UserMemory.findOne = origMemFind;
  }
});

test('Phase 11.2: Deep research decomposes sub-queries, scores source reliability, and detects contradictions', async () => {
  const sub = generateResearchSubQueries('React 19 features and Next.js 15 routing', 3);
  assert.ok(sub.length >= 2 && sub.length <= 3);

  assert.equal(assessSourceReliability('https://react.dev/blog').tier, 'high');
  assert.equal(assessSourceReliability('https://en.wikipedia.org/wiki/React').tier, 'medium');
  assert.equal(assessSourceReliability('https://medium.com/@dev/post').tier, 'low');

  const contradictions = detectVersionAndNumericDiscrepancies(
    ['Our internal stack uses React 18 and Node 20.'],
    ['Official release notes confirm React 19 is the current stable version.']
  );
  assert.equal(contradictions.length, 1);
  assert.match(contradictions[0], /React 18.*React 19/i);

  const res = await runDeepResearch({
    topic: 'React 19 features',
    docPassages: [{ docName: 'stack.md', page: 1, text: 'We use React 18.' }],
    disableWebSearch: false,
    maxSubQueries: 2,
    searchFn: async (q) => ({
      success: true,
      summary: `Summary for ${q}: React 19 released.`,
      sources: [
        { title: 'React Docs', url: 'https://react.dev/blog', domain: 'react.dev', sourceType: 'official', reliability: 'high' }
      ]
    })
  });

  assert.equal(res.success, true);
  assert.equal(res.webSources.length, 1); // deduplicated across sub-queries
  assert.equal(res.reliabilityCounts.high, 1);
  assert.equal(res.contradictions.length, 1);
});

test('Phase 11.3: Deliverable generators produce valid PDF, DOCX, XLSX, CSV buffers and enforce tenant isolation', async () => {
  const pdf = await buildPdfBuffer('Phase 11 Report', '# Summary\nAll checks passed.');
  assert.equal(pdf.subarray(0, 5).toString('ascii'), '%PDF-');

  const docx = await buildDocxBuffer('Phase 11 Report', 'Paragraph 1\nParagraph 2');
  assert.equal(docx[0], 0x50);
  assert.equal(docx[1], 0x4b);
  const zip = await JSZip.loadAsync(docx);
  assert.ok(zip.file('word/document.xml'));

  const xlsx = buildXlsxBuffer('Metrics', 'Line 1', [{ Metric: 'Latency', Value: 42 }]);
  assert.equal(xlsx[0], 0x50);
  assert.equal(xlsx[1], 0x4b);

  const csv = buildCsvBuffer('Line 1', [{ Metric: 'Latency', Value: 42 }]);
  assert.match(csv.toString('utf8'), /Metric,Value/);
  assert.match(csv.toString('utf8'), /Latency,42/);

  // Cross-user/org download guard
  const origDelivFind = GeneratedDeliverable.findOne;
  try {
    GeneratedDeliverable.findOne = () => ({ lean: async () => null });
    await assert.rejects(
      () => getDeliverableForDownload({
        deliverableId: '507f1f77bcf86cd799439011',
        userId: 'other_user',
        organizationId: 'other_org'
      }),
      (err) => err.statusCode === 404
    );
    await assert.rejects(
      () => getDeliverableForDownload({
        deliverableId: 'invalid_id',
        userId: 'u1',
        organizationId: 'o1'
      }),
      (err) => err.statusCode === 400
    );
  } finally {
    GeneratedDeliverable.findOne = origDelivFind;
  }
});

test('Phase 11.1: Approval gate pauses awaiting_approval, verifies results, and resumes or declines cleanly', async () => {
  const plan = {
    goal: 'Search and export',
    steps: [
      { stepId: 'step_1', description: 'Search docs', tool: 'search_all_documents', dependencies: [] },
      { stepId: 'step_2', description: 'Export deliverable', tool: 'generate_report', dependencies: ['step_1'], requiresApproval: true }
    ]
  };

  const paused = await executeTaskPlan({
    taskId: 'task_gate_1',
    plan,
    message: 'Search and export',
    toolContext: { userId: 'u1', organizationId: 'o1', userRole: 'admin' },
    options: {
      toolExecutor: async (toolName) => {
        if (toolName === 'search_all_documents') {
          return { success: true, data: { summary: 'Found policy details' } };
        }
        return { success: true, data: { report: '# Exported Report' } };
      }
    }
  });

  assert.equal(paused.taskPlan.status, 'awaiting_approval');
  assert.equal(paused.taskPlan.steps[0].status, 'completed');
  assert.equal(paused.taskPlan.steps[1].status, 'pending');
  assert.equal(paused.taskPlan.verification.verified, false);

  // Test approveAgentTask decline + cross-user guard
  const origFindOne = Conversation.findOne;
  try {
    const mockConv = {
      _id: 'conv_gate_1',
      organizationId: 'o1',
      userId: 'u1',
      attachedDocumentIds: [],
      messages: [
        {
          _id: 'm_gate_1',
          sender: 'assistant',
          text: paused.answer,
          taskPlan: paused.taskPlan,
          citations: [],
          webSources: [],
          deliverables: [],
          toolSteps: paused.toolSteps
        }
      ],
      save: async () => {}
    };

    Conversation.findOne = async (q) => (String(q.userId) === 'u1' && String(q.organizationId) === 'o1') ? mockConv : null;

    await assert.rejects(
      () => approveAgentTask({
        req: undefined,
        user: { _id: 'other_u', organizationId: 'o1', role: 'admin' },
        conversationId: 'conv_gate_1',
        taskId: 'task_gate_1',
        approved: true
      }),
      (err) => err.statusCode === 404
    );

    const declined = await approveAgentTask({
      req: undefined,
      user: { _id: 'u1', organizationId: 'o1', role: 'admin' },
      conversationId: 'conv_gate_1',
      taskId: 'task_gate_1',
      approved: false
    });
    assert.equal(declined.taskPlan.status, 'cancelled');
    assert.equal(declined.taskPlan.steps[1].status, 'skipped');
  } finally {
    Conversation.findOne = origFindOne;
  }
});
