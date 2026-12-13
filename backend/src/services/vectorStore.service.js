import mongoose from 'mongoose';
import { DocumentChunk } from '../models/DocumentChunk.js';
import { getDatabaseStatus } from '../config/db.js';

const COLLECTION_NAME = process.env.VECTOR_COLLECTION || 'securerag_chunks';
const VECTOR_INDEX_NAME = process.env.VECTOR_INDEX_NAME || 'vector_index';
const VECTOR_DIMENSION = parseInt(process.env.EMBEDDING_DIMENSION || '768', 10);

export const ATLAS_VECTOR_INDEX_DEFINITION = {
  fields: [
    {
      type: 'vector',
      path: 'embedding',
      numDimensions: VECTOR_DIMENSION,
      similarity: 'cosine'
    },
    {
      type: 'filter',
      path: 'organizationId'
    },
    {
      type: 'filter',
      path: 'documentId'
    },
    {
      type: 'filter',
      path: 'userId'
    }
  ]
};

let vectorStoreStatus = {
  status: 'initializing',
  mode: 'mongodb_atlas_vector_search',
  collection: COLLECTION_NAME,
  indexName: VECTOR_INDEX_NAME,
  indexStatus: 'unknown',
  dimension: VECTOR_DIMENSION,
  lastError: null
};

function isAtlasMode() {
  return getDatabaseStatus().mode === 'atlas';
}

function formatChunkPayload(doc) {
  const meta = doc.metadata || {};
  return {
    id: String(doc._id),
    documentId: String(doc.documentId),
    userId: doc.userId ? String(doc.userId) : '',
    docName: doc.docName || 'Document',
    organizationId: String(doc.organizationId),
    chunkIndex: doc.chunkIndex,
    chunkId: doc.chunkId || `chunk_${doc.chunkIndex}`,
    page: meta.page || 1,
    slide: meta.slide ?? null,
    sheet: meta.sheet ?? null,
    section: meta.section ?? null,
    chunkType: meta.chunkType || 'text',
    text: doc.content,
    content: doc.content,
    accessLevel: meta.accessLevel || 'Internal',
    allowedRoles: meta.allowedRoles || ['admin', 'manager', 'employee']
  };
}

function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length !== vecB.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    const a = vecA[i];
    const b = vecB[i];
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export function getVectorStoreStatus() {
  return { ...vectorStoreStatus };
}

/**
 * Ensures the MongoDB collection and Atlas Vector Search index exist when connected to Atlas.
 */
export async function initializeVectorStore() {
  const dbStatus = getDatabaseStatus();
  if (dbStatus.status !== 'connected' || !mongoose.connection?.db) {
    vectorStoreStatus = {
      ...vectorStoreStatus,
      status: 'disconnected',
      indexStatus: 'unknown',
      lastError: 'MongoDB is not connected'
    };
    return false;
  }

  const db = mongoose.connection.db;

  try {
    // Ensure collection exists before checking/creating Atlas search indexes
    const existingCols = await db.listCollections({ name: COLLECTION_NAME }).toArray();
    if (existingCols.length === 0) {
      await db.createCollection(COLLECTION_NAME);
    }
    await DocumentChunk.syncIndexes().catch(() => {});

    if (!isAtlasMode()) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error('FATAL: MongoDB Atlas Vector Search is required in production (current DB mode is not Atlas).');
      }
      vectorStoreStatus = {
        status: 'connected',
        mode: 'mongodb_test_cosine',
        collection: COLLECTION_NAME,
        indexName: VECTOR_INDEX_NAME,
        indexStatus: 'not_applicable_non_atlas',
        dimension: VECTOR_DIMENSION,
        lastError: null
      };
      return true;
    }

    const col = db.collection(COLLECTION_NAME);
    const indexes = await col.listSearchIndexes(VECTOR_INDEX_NAME).toArray();
    let idx = indexes.find(i => i.name === VECTOR_INDEX_NAME);

    if (!idx) {
      console.log(`[VectorStore] Creating Atlas Vector Search index '${VECTOR_INDEX_NAME}' on '${COLLECTION_NAME}'...`);
      await col.createSearchIndex({
        name: VECTOR_INDEX_NAME,
        type: 'vectorSearch',
        definition: ATLAS_VECTOR_INDEX_DEFINITION
      });
      const refreshed = await col.listSearchIndexes(VECTOR_INDEX_NAME).toArray();
      idx = refreshed.find(i => i.name === VECTOR_INDEX_NAME);
    }

    const idxStatus = idx?.status || (idx?.queryable ? 'READY' : 'BUILDING');
    if (process.env.NODE_ENV === 'production' && (!idx || ['FAILED', 'DOES_NOT_EXIST'].includes(idxStatus))) {
      throw new Error(`FATAL: Atlas Vector Search index '${VECTOR_INDEX_NAME}' is unavailable (status: ${idxStatus}).`);
    }
    vectorStoreStatus = {
      status: idx?.queryable || idxStatus === 'READY' ? 'connected' : 'degraded',
      mode: 'atlas_vector_search',
      collection: COLLECTION_NAME,
      indexName: VECTOR_INDEX_NAME,
      indexStatus: idxStatus,
      dimension: VECTOR_DIMENSION,
      lastError: idx?.queryable || idxStatus === 'READY' ? null : `Vector index status is ${idxStatus}`
    };

    console.log(`✅ [VectorStore] MongoDB Atlas Vector Search initialized (collection: ${COLLECTION_NAME}, index: ${VECTOR_INDEX_NAME}, status: ${idxStatus})`);
    return true;
  } catch (err) {
    vectorStoreStatus = {
      ...vectorStoreStatus,
      status: 'error',
      indexStatus: 'error',
      lastError: err.message
    };
    console.error(`❌ [VectorStore] Initialization error: ${err.message}`);
    if (process.env.NODE_ENV === 'production') {
      throw err;
    }
    return false;
  }
}

/**
 * Bulk upserts document chunks with 768-dim embeddings into MongoDB `securerag_chunks`.
 */
export async function upsertChunks(chunks) {
  if (!Array.isArray(chunks) || chunks.length === 0) return 0;

  const ops = chunks.map((c) => {
    if (!Array.isArray(c.vector) || c.vector.length !== VECTOR_DIMENSION) {
      throw new Error(`Invalid embedding dimension: expected ${VECTOR_DIMENSION}, received ${c.vector?.length || 0}`);
    }

    const organizationId = String(c.organizationId);
    const documentId = String(c.documentId);
    const chunkIndex = Number(c.chunkIndex);

    return {
      updateOne: {
        filter: { organizationId, documentId, chunkIndex },
        update: {
          $set: {
            documentId,
            userId: c.userId ? String(c.userId) : '',
            organizationId,
            chunkIndex,
            chunkId: c.chunkId || `chunk_${chunkIndex}`,
            docName: c.docName || c.documentTitle || 'Document',
            content: c.text ?? c.content ?? '',
            embedding: c.vector,
            metadata: {
              page: c.page || 1,
              slide: c.slide ?? null,
              sheet: c.sheet ?? null,
              section: c.section ?? null,
              chunkType: c.chunkType || 'text',
              accessLevel: c.accessLevel || 'Internal',
              allowedRoles: c.allowedRoles || ['admin', 'manager', 'employee']
            }
          }
        },
        upsert: true
      }
    };
  });

  await DocumentChunk.bulkWrite(ops, { ordered: false });
  return ops.length;
}

/**
 * Searches MongoDB Atlas Vector Search ($vectorSearch) with strict tenant and document filters.
 */
export async function searchVectorIndex(queryVector, filter = {}, limit = 5, scoreThreshold = 0.25) {
  if (!filter.organizationId) {
    throw new Error('Security Violation: organizationId filter is required for vector retrieval.');
  }

  if (!Array.isArray(queryVector) || queryVector.length !== VECTOR_DIMENSION) {
    throw new Error(`Invalid query embedding dimension: expected ${VECTOR_DIMENSION}, received ${queryVector?.length || 0}`);
  }

  // Build strict metadata filter
  const mongoFilter = {
    organizationId: String(filter.organizationId)
  };

  if (filter.userId) {
    mongoFilter.userId = String(filter.userId);
  }

  if (filter.documentId) {
    mongoFilter.documentId = String(filter.documentId);
  } else if (filter.documentIds && Array.isArray(filter.documentIds)) {
    if (filter.documentIds.length === 0) return [];
    mongoFilter.documentId = { $in: filter.documentIds.map(String) };
  }

  // Use native Atlas $vectorSearch when connected to MongoDB Atlas
  if (isAtlasMode()) {
    const pipeline = [
      {
        $vectorSearch: {
          index: VECTOR_INDEX_NAME,
          path: 'embedding',
          queryVector,
          numCandidates: Math.max(limit * 15, 100),
          limit,
          filter: mongoFilter
        }
      },
      {
        $project: {
          embedding: 0,
          score: { $meta: 'vectorSearchScore' }
        }
      }
    ];

    const docs = await DocumentChunk.aggregate(pipeline);
    const filtered = (typeof scoreThreshold === 'number' && scoreThreshold > 0)
      ? docs.filter(d => (d.score || 0) >= scoreThreshold)
      : docs;

    return filtered.map(d => ({
      id: String(d._id),
      score: d.score || 0,
      payload: formatChunkPayload(d)
    }));
  }

  // Non-Atlas test/memory_dev fallback ONLY (never allowed in production)
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Atlas Vector Search is required in production. Current database mode is not Atlas.');
  }

  const candidates = await DocumentChunk.find(mongoFilter).select('+embedding').lean();
  const scored = candidates
    .map(doc => ({
      doc,
      score: cosineSimilarity(queryVector, doc.embedding)
    }))
    .filter(item => !(typeof scoreThreshold === 'number' && scoreThreshold > 0) || item.score >= scoreThreshold)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored.map(item => ({
    id: String(item.doc._id),
    score: item.score,
    payload: formatChunkPayload(item.doc)
  }));
}

/**
 * Retrieves all indexed chunks belonging to a document in page/chunk order without loading embeddings.
 */
export async function getDocumentChunks(documentId, organizationId) {
  if (!organizationId) {
    throw new Error('Security Violation: organizationId is required to fetch document chunks.');
  }

  const docs = await DocumentChunk.find({
    organizationId: String(organizationId),
    documentId: String(documentId)
  })
    .sort({ 'metadata.page': 1, chunkIndex: 1 })
    .lean();

  return docs.map(formatChunkPayload);
}

/**
 * Deletes all vector chunks belonging to a document.
 */
export async function deleteDocumentVectors(documentId) {
  const res = await DocumentChunk.deleteMany({ documentId: String(documentId) });
  return res.deletedCount || 0;
}

/**
 * Deletes all vector chunks belonging to a specific user (optionally scoped by organization).
 */
export async function deleteUserVectors(userId, organizationId = null) {
  const query = { userId: String(userId) };
  if (organizationId) {
    query.organizationId = String(organizationId);
  }
  const res = await DocumentChunk.deleteMany(query);
  return res.deletedCount || 0;
}

export const VECTOR_STORE_CONFIG = {
  collection: COLLECTION_NAME,
  indexName: VECTOR_INDEX_NAME,
  dimension: VECTOR_DIMENSION,
  isAtlas: isAtlasMode
};
