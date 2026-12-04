import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { containsSensitiveData, getActiveUserMemories } from '../src/agent/memoryService.js';
import { classifyIntent, INTENTS } from '../src/agent/intentClassifier.js';

test('Phase 6: Privacy filter blocks credentials, API keys, and sensitive PII while allowing normal preferences', () => {
  assert.equal(containsSensitiveData('Prefer concise bullet points and Python examples'), false);
  assert.equal(containsSensitiveData('Currently working on Project Titan migration'), false);

  assert.equal(containsSensitiveData('My password is SuperSecret123'), true);
  assert.equal(containsSensitiveData('Use API key AIzaSyD1234567890abcdefghijklmnop'), true);
  assert.equal(containsSensitiveData('Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc.def'), true);
  assert.equal(containsSensitiveData('SSN: 123-45-6789'), true);
  assert.equal(containsSensitiveData('Patient medical record diagnosis: hypertension'), true);
});

test('Phase 6: Disabled memory returns empty array without hitting DB', async () => {
  const res = await getActiveUserMemories({ userId: 'u1', organizationId: 'org1', memoryEnabled: false });
  assert.deepEqual(res, []);
});

test('Phase 6: Conversational follow-ups route cleanly without unnecessary Qdrant search', () => {
  const followUps = [
    'Explain that in simpler words.',
    'Give me an example of it.',
    'Continue from where you stopped.',
    'Compare the two things you mentioned.',
    'Make it shorter.',
    'Convert the above into a table.',
    'Now explain the second point.'
  ];

  for (const q of followUps) {
    const res = classifyIntent(q, { selectedDocIds: [], attachedDocIds: [] });
    assert.equal(res.intent, INTENTS.GENERAL_QA, `Expected GENERAL_QA for "${q}"`);
    assert.equal(res.requiresDocs, false);
  }

  // Document-scoped follow-ups reuse attachedDocIds
  const docCtx = { attachedDocIds: ['507f1f77bcf86cd799439011'] };
  assert.equal(classifyIntent('Give me more MCQs from the same chapter.', docCtx).intent, INTENTS.GENERATE_QUESTIONS);
  assert.equal(classifyIntent('Create a report using the same documents.', docCtx).intent, INTENTS.GENERATE_REPORT);
});

test('Phase 6: Memory management endpoints require authentication', async () => {
  const app = createApp();
  const r1 = await request(app).get('/api/agent/memories');
  assert.equal(r1.status, 401);
  const r2 = await request(app).post('/api/agent/memories').send({ title: 'Test', content: 'Val' });
  assert.equal(r2.status, 401);
  const r3 = await request(app).patch('/api/agent/memories/settings').send({ memoryEnabled: false });
  assert.equal(r3.status, 401);
  const r4 = await request(app).delete('/api/agent/memories');
  assert.equal(r4.status, 401);
});
