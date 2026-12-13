import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { seedInitialData } from '../src/utils/seed.js';
import { initializeVectorStore } from '../src/services/vectorStore.service.js';
import { Document } from '../src/models/Document.js';
import { DocumentChunk } from '../src/models/DocumentChunk.js';
import { Organization } from '../src/models/Organization.js';
import { User } from '../src/models/User.js';
import { GeneratedDeliverable } from '../src/models/GeneratedDeliverable.js';
import { TOOL_DEFINITIONS } from '../src/agent/toolRegistry.js';
import { createDeliverableFile } from '../src/services/deliverable.service.js';
import {
  UPLOADS_BUCKET,
  DELIVERABLES_BUCKET,
  gridFSFileExists
} from '../src/services/gridfs.service.js';

let mongod;
let app;
let adminToken;
let adminUser;
let tenantBToken;
let csvDocId;
let txtDocId;

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'gridfs_zero_cost_render_test_secret_123456!';
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await initializeVectorStore();
  await seedInitialData();
  app = createApp();

  const resAdmin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@novacorp.com', password: 'SecurePass123!' });
  assert.equal(resAdmin.status, 200);
  adminToken = resAdmin.body.token;
  adminUser = resAdmin.body.user;

  const resB = await request(app)
    .post('/api/auth/register')
    .send({
      name: 'Tenant B User',
      email: 'userb@gridfs-b.test',
      password: 'SecurePass123!'
    });
  assert.ok([200, 201].includes(resB.status));
  tenantBToken = resB.body.token;
});

after(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (mongod) {
    await mongod.stop();
  }
});

describe('Zero-Cost Render GridFS Storage & Security Integration', () => {
  it('uploads CSV to MongoDB GridFS, sets storageType=gridfs, and cleans up temp staging file', async () => {
    const csvContent = 'category,revenue,units\nCloud,1200,10\nAI,2400,20\nSecurity,1800,15\n';
    const stageDir = process.env.UPLOAD_DIR || path.join(os.tmpdir(), 'astrix_uploads');

    const res = await request(app)
      .post('/api/documents/upload')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('title', 'Quarterly GridFS Metrics')
      .field('accessLevel', 'Internal')
      .attach('file', Buffer.from(csvContent, 'utf8'), {
        filename: 'metrics.csv',
        contentType: 'text/csv'
      });

    assert.equal(res.status, 201, JSON.stringify(res.body));
    csvDocId = String(res.body.data.id || res.body.data._id);
    const doc = await Document.findById(csvDocId).lean();
    assert.equal(doc.storageType, 'gridfs');
    assert.equal(doc.storagePath, '');
    assert.ok(doc.gridfsFileId);

    const existsInGridFS = await gridFSFileExists(doc.gridfsFileId, UPLOADS_BUCKET);
    assert.equal(existsInGridFS, true);

    if (doc.internalStorageKey) {
      assert.equal(
        fs.existsSync(path.join(stageDir, doc.internalStorageKey)),
        false,
        'Multer staging temp file must be removed after GridFS upload'
      );
    }
  });

  it('analyzes CSV from GridFS via analyze_data_file and cleans up downloaded temp file', async () => {
    const tmpBefore = fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('astrix-gridfs-'));

    const orgId = String(adminUser.organizationId?._id || adminUser.organizationId);
    const result = await TOOL_DEFINITIONS.analyze_data_file.execute(
      { documentId: csvDocId },
      {
        userId: String(adminUser.id || adminUser._id),
        organizationId: orgId,
        userRole: adminUser.role || 'admin'
      }
    );

    assert.equal(result.success, true);
    assert.ok(result.data.markdown.includes('revenue'));
    assert.equal(result.data.sheetCount, 1);

    const tmpAfter = fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('astrix-gridfs-'));
    assert.equal(tmpAfter.length, tmpBefore.length, 'GridFS temp analysis file must be unlinked in finally');
  });

  it('uploads TXT to GridFS, supports reindex from GridFS, and deletes both vectors and GridFS chunks', async () => {
    const txtContent = 'Astrix AI zero-cost architecture stores files in MongoDB GridFS and vectors in Atlas.';
    const uploadRes = await request(app)
      .post('/api/documents/upload')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('title', 'Architecture Notes')
      .field('accessLevel', 'Internal')
      .attach('file', Buffer.from(txtContent, 'utf8'), {
        filename: 'arch.txt',
        contentType: 'text/plain'
      });

    assert.equal(uploadRes.status, 201, JSON.stringify(uploadRes.body));
    txtDocId = String(uploadRes.body.data.id || uploadRes.body.data._id);
    const doc = await Document.findById(txtDocId).lean();
    const gridfsId = doc.gridfsFileId;
    assert.ok(gridfsId);

    const reindexRes = await request(app)
      .post(`/api/documents/${txtDocId}/reindex`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(reindexRes.status, 200);
    assert.equal(reindexRes.body.success, true);

    const chunkCountBefore = await DocumentChunk.countDocuments({ documentId: txtDocId });
    assert.ok(chunkCountBefore >= 1);

    // Cross-tenant delete must be rejected
    const crossTenantDel = await request(app)
      .delete(`/api/documents/${txtDocId}`)
      .set('Authorization', `Bearer ${tenantBToken}`);
    assert.ok([403, 404].includes(crossTenantDel.status));

    // Owner delete removes Document, VectorChunks, and GridFS file
    const delRes = await request(app)
      .delete(`/api/documents/${txtDocId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(delRes.status, 200);

    const docAfter = await Document.findById(txtDocId);
    assert.equal(docAfter, null);
    const chunkCountAfter = await DocumentChunk.countDocuments({ documentId: txtDocId });
    assert.equal(chunkCountAfter, 0);
    const existsAfter = await gridFSFileExists(gridfsId, UPLOADS_BUCKET);
    assert.equal(existsAfter, false);
  });

  it('generates PDF, DOCX, XLSX, and CSV deliverables in GridFS, streams downloads, and enforces tenant isolation', async () => {
    const formats = [
      { format: 'pdf', expectedMime: 'application/pdf' },
      { format: 'docx', expectedMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
      { format: 'xlsx', expectedMime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      { format: 'csv', expectedMime: 'text/csv' }
    ];

    const userId = String(adminUser.id || adminUser._id);
    const orgId = String(adminUser.organizationId?._id || adminUser.organizationId);

    for (const item of formats) {
      const created = await createDeliverableFile({
        userId,
        organizationId: orgId,
        title: `Zero Cost Report (${item.format.toUpperCase()})`,
        format: item.format,
        content: '# Summary\n\n| Metric | Value |\n| --- | --- |\n| RAM | 512MB |\n'
      });

      assert.ok(created.id);
      const record = await GeneratedDeliverable.findById(created.id).lean();
      assert.equal(record.storageType, 'gridfs');
      assert.equal(record.storagePath, '');
      assert.ok(record.gridfsFileId);
      assert.equal(await gridFSFileExists(record.gridfsFileId, DELIVERABLES_BUCKET), true);

      const dlRes = await request(app)
        .get(`/api/agent/deliverables/${created.id}/download`)
        .set('Authorization', `Bearer ${adminToken}`);

      assert.equal(dlRes.status, 200);
      assert.ok(dlRes.headers['content-type'].includes(item.expectedMime));
      assert.ok(dlRes.headers['content-disposition'].includes('attachment'));
      const bodyLen = Buffer.isBuffer(dlRes.body) ? dlRes.body.length : (dlRes.text || '').length;
      assert.ok(bodyLen > 0, `${item.format} download body should be non-empty`);

      // Cross-tenant download must return 404
      const unauthRes = await request(app)
        .get(`/api/agent/deliverables/${created.id}/download`)
        .set('Authorization', `Bearer ${tenantBToken}`);
      assert.equal(unauthRes.status, 404);
    }
  });

  it('keeps Node process RSS comfortably within Render Free 512 MB RAM budget', () => {
    const mem = process.memoryUsage();
    const rssMb = mem.rss / (1024 * 1024);
    const heapMb = mem.heapUsed / (1024 * 1024);
    assert.ok(rssMb < 450, `Expected RSS < 450 MB for 512 MB Render Free, got ${rssMb.toFixed(1)} MB (heap ${heapMb.toFixed(1)} MB)`);
  });
});
