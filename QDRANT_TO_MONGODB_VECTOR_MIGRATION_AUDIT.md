# Qdrant to MongoDB Atlas Vector Search — Migration Audit

**Date:** 2026-12-13  
**Project:** ASTRIX AI (`C:\Users\Abhishek Sharma\OneDrive\Desktop\secureRAG`)

---

## 1. Existing Architecture & MongoDB Atlas Verification

- **Current Vector Store:** `backend/src/services/qdrant.service.js` using `@qdrant/js-client-rest` (`QDRANT_URL=http://localhost:6333`, collection `securerag_chunks`, 768 dimensions, Cosine distance) with an `InMemoryVectorStore` fallback.
- **Target Vector Store:** **MongoDB Atlas Vector Search** (`$vectorSearch` aggregation stage) on the connected MongoDB Atlas cluster.
- **Live Atlas Cluster Check (Verified 2026-12-13):**
  - **MongoDB Version:** `8.0.40-patch-1d3ae863dea`
  - **Existing Collections:** `organizations`, `generateddeliverables`, `masterissues`, `departments`, `verifications`, `usermemories`, `documents`, `conversations`, `assignments`, `complaints`, `auditlogs`, `citizens`, `users`.
  - **Conflict Check:** `securerag_chunks` does **not** exist in Atlas — zero naming conflict.
  - **Search Index API Support:** `listSearchIndexes` succeeded on Atlas (`LIST_SEARCH_INDEXES_SUPPORTED: true`), confirming Atlas Vector Search index management is supported on this cluster.

---

## 2. Affected Files

### Backend Source Files
- `backend/src/services/qdrant.service.js` — Current Qdrant + in-memory vector engine (to be replaced by `vectorStore.service.js` + `DocumentChunk` Mongoose model).
- `backend/src/models/` — Add `DocumentChunk.js` mapped to collection `securerag_chunks`.
- `backend/src/server.js` — Calls `initializeQdrant()`.
- `backend/src/app.js` — `/api/health` calls `getQdrantStatus()`.
- `backend/src/controllers/document.controller.js` — Calls `upsertChunks`, `deleteDocumentVectors`.
- `backend/src/controllers/chat.controller.js` — Calls `searchVectorIndex`, `getDocumentChunks`.
- `backend/src/agent/toolRegistry.js` — Calls `searchVectorIndex`, `getDocumentChunks`.
- `backend/src/utils/seed.js` — Calls `upsertChunks`, `searchVectorIndex`.
- `backend/src/evaluation/evalRunner.js` — Calls `initializeQdrant`.
- `backend/package.json` — Remove `@qdrant/js-client-rest` after migration.

### Test Files
- `backend/tests/api.test.js`
- `backend/tests/diagnostics.test.js`
- `backend/tests/intelligence_phase8.test.js`
- `backend/tests/phase10_e2e_integration.test.js`
- `backend/tests/phase6_memory.test.js`
- `backend/tests/tech_stack.test.js`

### Deployment & Env Files
- `render.yaml`, `.env.example`, `backend/.env.example`, `docker-compose.yml`, `docker-compose.prod.yml`.

---

## 3. Existing Vector Schema & Metadata

Each indexed chunk stores:
- **Vector:** `embedding` — `number[768]` from `gemini-embedding-001` (`Cosine` similarity).
- **Ownership & Isolation:** `documentId`, `organizationId`, `userId` (owner/uploader).
- **Chunk & Citation Metadata:** `chunkIndex`, `chunkId`, `docName`, `page`, `slide`, `sheet`, `section`, `chunkType`, `text` (`content`), `accessLevel`, `allowedRoles`.

---

## 4. Required MongoDB Atlas Vector Search Index (`vector_index`)

```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 768,
      "similarity": "cosine"
    },
    {
      "type": "filter",
      "path": "organizationId"
    },
    {
      "type": "filter",
      "path": "documentId"
    },
    {
      "type": "filter",
      "path": "userId"
    }
  ]
}
```

---

## 5. Compatibility Notes & Migration Risks

1. **Atlas `$vectorSearch` vs. Local `mongodb-memory-server` (Tests):**
   - `mongodb-memory-server` used in unit/integration tests does **not** run `mongot` (Atlas Search daemon), so `$vectorSearch` returns `Unrecognized pipeline stage name: '$vectorSearch'` in `memory_dev` test mode.
   - **Mitigation:** In `NODE_ENV === 'test'` or `currentDbMode === 'memory_dev'`, `vectorStore.service.js` uses exact cosine similarity over persisted `DocumentChunk` documents in MongoDB (`DocumentChunk.find(filter).select('+embedding')`) — **never** in `NODE_ENV === 'production'`. In `production` / Atlas mode, `$vectorSearch` is required and fails loudly with clear diagnostics if `vector_index` is missing or not `READY`.
2. **Atlas Index Build Delay:**
   - Creating `vector_index` on Atlas takes ~15–60 seconds to transition from `BUILDING` to `READY`.
3. **Resumable Reprocessing:**
   - Existing uploaded files in `storage/uploads` and `Document` records in MongoDB can be reprocessed without needing an active Qdrant instance.
