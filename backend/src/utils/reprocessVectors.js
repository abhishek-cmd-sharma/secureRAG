import fs from 'fs';
import path from 'path';
import { Document } from '../models/Document.js';
import { DocumentChunk } from '../models/DocumentChunk.js';
import { extractUniversalFile } from '../services/universalExtraction.service.js';
import { chunkDocument } from '../services/chunking.service.js';
import { generateEmbedding } from '../services/embedding.service.js';
import { upsertChunks } from '../services/vectorStore.service.js';
import { UPLOADS_BUCKET, downloadGridFSToTempFile, safeUnlinkTemp } from '../services/gridfs.service.js';

/**
 * Resumable reprocessing utility (Phase 7):
 * Generates 768-dim Gemini embeddings for existing uploaded Documents
 * that do not yet have chunks stored in MongoDB `securerag_chunks`.
 * Never deletes original uploaded files.
 */
export async function reprocessMissingDocumentVectors({ force = false } = {}) {
  const docs = await Document.find({ status: { $in: ['indexed', 'failed'] } }).lean();
  let processed = 0;
  let skipped = 0;
  let failed = 0;

  for (const doc of docs) {
    let tempPath = null;
    try {
      const existingCount = await DocumentChunk.countDocuments({
        organizationId: String(doc.organizationId),
        documentId: String(doc._id)
      });

      if (existingCount > 0 && !force) {
        skipped++;
        continue;
      }

      const hasLocal = doc.storagePath && fs.existsSync(doc.storagePath);
      const targetPath = hasLocal
        ? doc.storagePath
        : doc.gridfsFileId
          ? (tempPath = await downloadGridFSToTempFile(
              doc.gridfsFileId,
              UPLOADS_BUCKET,
              path.extname(doc.originalFileName || doc.title || '')
            ))
          : null;

      if (!targetPath) {
        skipped++;
        continue;
      }

      const extraction = await extractUniversalFile(targetPath, doc.fileType, doc.title);
      if (!extraction?.text?.trim()) {
        skipped++;
        continue;
      }

      const chunks = chunkDocument(extraction);
      const vectorChunks = [];
      for (const chunk of chunks) {
        const emb = await generateEmbedding(chunk.text);
        vectorChunks.push({
          ...chunk,
          vector: emb.embedding,
          documentId: String(doc._id),
          userId: doc.uploadedBy ? String(doc.uploadedBy) : '',
          docName: doc.title,
          organizationId: String(doc.organizationId),
          accessLevel: doc.accessLevel,
          allowedRoles: doc.allowedRoles
        });
      }

      await upsertChunks(vectorChunks);
      processed++;
      console.log(`[Reprocess] Indexed ${vectorChunks.length} chunks for "${doc.title}" (${doc._id})`);
    } catch (err) {
      failed++;
      console.warn(`[Reprocess] Failed for "${doc.title}" (${doc._id}): ${err.message}`);
    } finally {
      await safeUnlinkTemp(tempPath);
    }
  }

  return { total: docs.length, processed, skipped, failed };
}
