import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import JSZip from 'jszip';

import { createApp } from '../src/app.js';
import { seedInitialData } from '../src/utils/seed.js';
import { DocumentChunk } from '../src/models/DocumentChunk.js';
import { generateEmbedding } from '../src/services/embedding.service.js';
import {
  initializeVectorStore,
  getVectorStoreStatus,
  upsertChunks,
  searchVectorIndex,
  getDocumentChunks,
  deleteDocumentVectors,
  deleteUserVectors,
  ATLAS_VECTOR_INDEX_DEFINITION
} from '../src/services/vectorStore.service.js';

let mongod;
let app;
let adminToken;
let employeeToken;

async function buildPdfBuffer(text) {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595, 842]);
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  page.drawText(text, { x: 50, y: 780, size: 12, font });
  return Buffer.from(await pdfDoc.save());
}

async function buildDocxBuffer(text) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body>
</w:document>`);
  return zip.generateAsync({ type: 'nodebuffer' });
}

before(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'mongodb_vector_test_secret_32_characters_long!';
  mongod = await MongoMemoryServer.create({ instance: { launchTimeout: 30000 } });
  await mongoose.connect(mongod.getUri());
  await initializeVectorStore();
  await seedInitialData();
  app = createApp();

  const [resAdmin, resEmp] = await Promise.all([
    request(app).post('/api/auth/login').send({ email: 'admin@novacorp.com', password: 'SecurePass123!' }),
    request(app).post('/api/auth/login').send({ email: 'elena@novacorp.com', password: 'SecurePass123!' })
  ]);
  adminToken = resAdmin.body.token;
  employeeToken = resEmp.body.token;
});

after(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

describe('MongoDB Vector Storage & Search Migration Suite', () => {
  it('defines 768-dim cosine Atlas Vector Search index with tenant/user/doc filters', () => {
    const vecField = ATLAS_VECTOR_INDEX_DEFINITION.fields.find(f => f.type === 'vector');
    assert.equal(vecField.path, 'embedding');
    assert.equal(vecField.numDimensions, 768);
    assert.equal(vecField.similarity, 'cosine');
    const filterPaths = ATLAS_VECTOR_INDEX_DEFINITION.fields.filter(f => f.type === 'filter').map(f => f.path);
    assert.ok(filterPaths.includes('organizationId'));
    assert.ok(filterPaths.includes('documentId'));
    assert.ok(filterPaths.includes('userId'));
  });

  it('initializes vector store and reports non-secret status', () => {
    const status = getVectorStoreStatus();
    assert.equal(status.collection, 'securerag_chunks');
    assert.equal(status.indexName, 'vector_index');
    assert.equal(status.dimension, 768);
    assert.equal(status.status, 'connected');
  });

  it('upserts, replaces, isolates by org/user, and deletes vectors without loading embeddings', async () => {
    const orgA = '65f0000000000000000000a1';
    const orgB = '65f0000000000000000000b2';
    const docA = '65f000000000000000000d01';
    const docB = '65f000000000000000000d02';
    const userA1 = '65f000000000000000000u01';
    const userA2 = '65f000000000000000000u02';

    const emb1 = await generateEmbedding('Atlas Vector Search stores 768 dimensional embeddings in MongoDB.');
    const emb2 = await generateEmbedding('Quarterly financial ledger and tax audit report.');
    assert.equal(emb1.embedding.length, 768);

    // Bulk insert + duplicate upsert idempotency
    await upsertChunks([
      { documentId: docA, userId: userA1, organizationId: orgA, chunkIndex: 0, text: 'Atlas Vector Search chunk v1', vector: emb1.embedding, page: 1, docName: 'AtlasSpec.pdf' },
      { documentId: docB, userId: userA2, organizationId: orgB, chunkIndex: 0, text: 'Org B secret chunk', vector: emb1.embedding, page: 1, docName: 'SecretB.pdf' }
    ]);
    await upsertChunks([
      { documentId: docA, userId: userA1, organizationId: orgA, chunkIndex: 0, text: 'Atlas Vector Search chunk v2 replaced', vector: emb1.embedding, page: 1, docName: 'AtlasSpec.pdf' },
      { documentId: docA, userId: userA2, organizationId: orgA, chunkIndex: 1, text: 'Finance ledger chunk', vector: emb2.embedding, page: 2, docName: 'AtlasSpec.pdf' }
    ]);

    const chunks = await getDocumentChunks(docA, orgA);
    assert.equal(chunks.length, 2);
    assert.equal(chunks[0].text, 'Atlas Vector Search chunk v2 replaced');
    assert.equal(chunks[0].embedding, undefined, 'embedding must be excluded by default');

    // Missing organizationId must fail closed
    await assert.rejects(() => searchVectorIndex(emb1.embedding, {}, 5), /organizationId filter is required/);

    // Org & user isolation
    const orgAResults = await searchVectorIndex(emb1.embedding, { organizationId: orgA, userId: userA1 }, 5, 0.1);
    assert.equal(orgAResults.length, 1);
    assert.equal(orgAResults[0].payload.documentId, docA);
    assert.equal(orgAResults[0].payload.userId, userA1);

    const orgBResults = await searchVectorIndex(emb1.embedding, { organizationId: orgB }, 5, 0.1);
    assert.equal(orgBResults.length, 1);
    assert.equal(orgBResults[0].payload.documentId, docB);

    // Delete user-specific chunks
    const deletedUser = await deleteUserVectors(userA2, orgA);
    assert.equal(deletedUser, 1);

    // Delete document chunks
    const deletedDoc = await deleteDocumentVectors(docA);
    assert.equal(deletedDoc, 1);
    await deleteDocumentVectors(docB);
  });

  it('refuses non-Atlas fallback when NODE_ENV=production', async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const dummyVec = new Array(768).fill(0.01);
      await assert.rejects(
        () => searchVectorIndex(dummyVec, { organizationId: '65f0000000000000000000a1' }, 5),
        /Atlas Vector Search is required in production/
      );
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('supports concurrent PDF, DOCX, and TXT uploads, RAG retrieval with citations, and unauthorized rejection', async () => {
    const pdfBuf = await buildPdfBuffer('Astrix Nebula Protocol uses quantum-safe lattice signatures for mobile sync.');
    const docxBuf = await buildDocxBuffer('Docx Meridian Pipeline processes enterprise spreadsheets securely.');
    const txtBuf = Buffer.from('Plaintext Aurora Vector Guide explains cosine similarity in MongoDB.');

    const [upPdf, upDocx, upTxt] = await Promise.all([
      request(app).post('/api/documents/upload').set('Authorization', `Bearer ${adminToken}`).attach('file', pdfBuf, 'nebula.pdf').field('accessLevel', 'Internal'),
      request(app).post('/api/documents/upload').set('Authorization', `Bearer ${adminToken}`).attach('file', docxBuf, 'meridian.docx').field('accessLevel', 'Internal'),
      request(app).post('/api/documents/upload').set('Authorization', `Bearer ${employeeToken}`).attach('file', txtBuf, 'aurora.txt').field('accessLevel', 'Internal')
    ]);

    assert.equal(upPdf.status, 201);
    assert.equal(upDocx.status, 201);
    assert.equal(upTxt.status, 201);

    const pdfId = upPdf.body.document?.id || upPdf.body.data?.id || upPdf.body.data?._id || upPdf.body.id;
    assert.ok(pdfId, 'Uploaded PDF response should include document id');
    const countInMongo = await DocumentChunk.countDocuments({ documentId: String(pdfId) });
    assert.ok(countInMongo >= 1, 'Uploaded PDF chunks must persist in securerag_chunks');

    const chatRes = await request(app)
      .post('/api/chat/ask')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ question: 'What does Astrix Nebula Protocol use for mobile sync?', documentId: pdfId });

    assert.equal(chatRes.status, 200);
    const citations = chatRes.body.citations || chatRes.body.data?.citations || [];
    assert.ok(citations.length >= 1, 'RAG answer should include grounded citations');

    // Unauthorized access check
    const unauth = await request(app).post('/api/chat/ask').send({ query: 'Hello' });
    assert.equal(unauth.status, 401);
  });
});
