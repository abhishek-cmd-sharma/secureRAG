import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyIntent, INTENTS } from '../src/agent/intentClassifier.js';
import { runAgentLoop } from '../src/agent/agentLoop.js';
import { verifyDocumentAccess } from '../src/agent/toolRegistry.js';
import { Document } from '../src/models/Document.js';

test('General QA intents: everyday knowledge, coding, math, writing do NOT route to document search', () => {
  const generalQueries = [
    'What is AI?',
    'Explain machine learning in simple language.',
    'What is cloud computing?',
    'What is DBMS?',
    'Write a Python program to reverse a string.',
    'What is 25 × 16?',
    'Solve 25 x 16.',
    'Explain recursion with an example.',
    'Write an email requesting leave.',
    'What are the advantages of blockchain?',
    'Explain it in simpler language.'
  ];

  for (const q of generalQueries) {
    const res = classifyIntent(q, { selectedDocIds: [], attachedDocIds: [] });
    assert.equal(res.intent, INTENTS.GENERAL_QA, `Expected GENERAL_QA for: "${q}", got ${res.intent}`);
    assert.equal(res.requiresDocs, false, `Expected requiresDocs=false for: "${q}"`);
  }
});

test('Document-specific intents route to document tools', () => {
  const policy = classifyIntent('What is the password rotation policy?');
  assert.equal(policy.intent, INTENTS.SEARCH_ALL_DOCS);
  assert.equal(policy.requiresDocs, true);

  const dr = classifyIntent('Find the disaster recovery procedure in my documents.');
  assert.equal(dr.intent, INTENTS.SEARCH_ALL_DOCS);
  assert.equal(dr.requiresDocs, true);

  const report = classifyIntent('What does my uploaded report say about financial risks?');
  assert.equal(report.intent, INTENTS.SEARCH_ALL_DOCS);
  assert.equal(report.requiresDocs, true);

  const summarize = classifyIntent('Summarize my uploaded PDF.');
  assert.equal(summarize.intent, INTENTS.SUMMARIZE_FILE);
  assert.equal(summarize.requiresDocs, true);

  const compare = classifyIntent('Compare the two uploaded documents.');
  assert.equal(compare.intent, INTENTS.COMPARE_FILES);
  assert.equal(compare.requiresDocs, true);
});

test('Follow-up with attached document routes to document tool', () => {
  const res = classifyIntent('Explain it in simpler language.', {
    attachedDocIds: ['507f1f77bcf86cd799439011']
  });
  assert.equal(res.requiresDocs, true);
  assert.equal(res.intent, INTENTS.SEARCH_FILE);
});

test('General QA when Gemini API is unavailable returns honest AI service notice, never document-only fallback', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'mock_key';

  try {
    const res = await runAgentLoop({
      message: 'What is AI?',
      authorizedDocs: [{ _id: '507f1f77bcf86cd799439011', title: 'Policy.pdf', fileType: 'PDF', accessLevel: 'Internal' }],
      activeDocIds: [],
      toolContext: { organizationId: 'org1', userId: 'u1', userRole: 'employee', activeDocIds: [] }
    });

    assert.equal(res.isServiceError, true);
    assert.equal(res.citations.length, 0);
    assert.ok(!res.answer.includes('could not find the answer in the accessible documents'));
    assert.match(res.answer, /AI service is currently unavailable/i);
  } finally {
    process.env.GEMINI_API_KEY = prevKey;
  }
});

test('Unauthorized document access remains blocked by RBAC in agent tools', async () => {
  const origFindOne = Document.findOne;
  Document.findOne = async () => ({
    _id: '507f1f77bcf86cd799439099',
    title: 'Q3 Executive Financial & Audit Report.pdf',
    accessLevel: 'Restricted',
    organizationId: 'org1'
  });

  try {
    const empCheck = await verifyDocumentAccess('507f1f77bcf86cd799439099', {
      organizationId: 'org1',
      userId: 'u-emp',
      userRole: 'employee'
    });
    assert.equal(empCheck.authorized, false);
    assert.match(empCheck.error, /Access Denied/i);

    const mgrCheck = await verifyDocumentAccess('507f1f77bcf86cd799439099', {
      organizationId: 'org1',
      userId: 'u-mgr',
      userRole: 'manager'
    });
    assert.equal(mgrCheck.authorized, false);
    assert.match(mgrCheck.error, /Restricted/i);

    const adminCheck = await verifyDocumentAccess('507f1f77bcf86cd799439099', {
      organizationId: 'org1',
      userId: 'u-adm',
      userRole: 'admin'
    });
    assert.equal(adminCheck.authorized, true);
  } finally {
    Document.findOne = origFindOne;
  }
});
