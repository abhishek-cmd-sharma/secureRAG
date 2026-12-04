import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';

test('Rate limiter: /api/chat/conversations does NOT consume /api/agent/chat rate limit', async () => {
  const prevMax = process.env.AGENT_RATE_LIMIT_MAX;
  process.env.AGENT_RATE_LIMIT_MAX = '2';

  try {
    const app = createApp();
    for (let i = 0; i < 5; i++) {
      const res = await request(app).get('/api/chat/conversations');
      assert.equal(res.status, 401);
    }

    const r1 = await request(app).post('/api/agent/chat').send({ message: 'Hi' });
    assert.equal(r1.status, 401);
    const r2 = await request(app).post('/api/agent/chat').send({ message: 'Hi 2' });
    assert.equal(r2.status, 401);

    const r3 = await request(app).post('/api/agent/chat').send({ message: 'Hi 3' });
    assert.equal(r3.status, 429);
    assert.equal(r3.body.code, 'RATE_LIMIT_EXCEEDED');
    assert.ok(r3.headers['retry-after'], 'Expected Retry-After header');
    assert.ok(r3.body.retryAfterSeconds >= 1, 'Expected retryAfterSeconds >= 1');
    assert.match(r3.body.message, /Please wait \d+ second/);
  } finally {
    if (prevMax === undefined) delete process.env.AGENT_RATE_LIMIT_MAX;
    else process.env.AGENT_RATE_LIMIT_MAX = prevMax;
  }
});

test('Rate limiter: authenticated users have isolated per-user/org buckets and separate agent/legacy limits', async () => {
  const prevMax = process.env.AGENT_RATE_LIMIT_MAX;
  const prevSecret = process.env.JWT_SECRET;
  process.env.AGENT_RATE_LIMIT_MAX = '1';
  process.env.JWT_SECRET = 'test_rate_limit_secret_32_characters_long';

  try {
    const app = createApp();
    const tokenUserA = jwt.sign({ id: 'userA', organizationId: 'org1', role: 'employee' }, process.env.JWT_SECRET);
    const tokenUserB = jwt.sign({ id: 'userB', organizationId: 'org1', role: 'employee' }, process.env.JWT_SECRET);

    // User A consumes their 1 agent request (validation 400 since DB not connected, still counted by rate limiter)
    const a1 = await request(app).post('/api/agent/chat').set('Authorization', `Bearer ${tokenUserA}`).send({});
    assert.notEqual(a1.status, 429);

    // User A's 2nd agent request is 429
    const a2 = await request(app).post('/api/agent/chat').set('Authorization', `Bearer ${tokenUserA}`).send({});
    assert.equal(a2.status, 429);

    // User B on the SAME IP is NOT blocked by User A's bucket
    const b1 = await request(app).post('/api/agent/chat').set('Authorization', `Bearer ${tokenUserB}`).send({});
    assert.notEqual(b1.status, 429);

    // User A's legacy /api/chat/ask uses legacyChatLimiter (separate from agentChatLimiter)
    const aLeg = await request(app).post('/api/chat/ask').set('Authorization', `Bearer ${tokenUserA}`).send({});
    assert.notEqual(aLeg.status, 429);
  } finally {
    if (prevMax === undefined) delete process.env.AGENT_RATE_LIMIT_MAX;
    else process.env.AGENT_RATE_LIMIT_MAX = prevMax;
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});
