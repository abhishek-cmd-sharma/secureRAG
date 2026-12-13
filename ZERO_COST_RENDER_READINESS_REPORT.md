# Zero-Cost Render Readiness Report (ASTRIX AI)

## 1. Executive Summary
ASTRIX AI has been adapted for a zero-cost **Render Free** deployment (`512 MB` RAM, ephemeral container filesystem, no paid persistent disk) by migrating all uploaded document files and generated deliverables from local disk (`/var/data`) to **MongoDB GridFS** in MongoDB Atlas (`astrix_uploads` and `astrix_deliverables` buckets), while keeping MongoDB Atlas Vector Search (`securerag_chunks` / `vector_index`) for RAG embeddings.

---

## 2. File Storage Audit & GridFS Migration
All local disk storage paths were audited and migrated:

| Feature / Module | Previous Storage | New Zero-Cost Storage | Cleanup & Isolation |
| --- | --- | --- | --- |
| Document Uploads (`upload.middleware.js`, `document.controller.js`) | `UPLOAD_DIR` (`/var/data/uploads`) | Ephemeral `os.tmpdir()/astrix_uploads` staging → streamed into GridFS bucket `astrix_uploads` (`gridfsFileId`, `storagePath: ''`, `storageType: 'gridfs'`) | Staging temp file unlinked immediately after upload, duplicate purge, or failure |
| Tabular Data Analysis (`toolRegistry.js` `analyze_data_file`) | Direct read from `doc.storagePath` | Streams from GridFS `astrix_uploads` to a temp file when `storagePath` is absent | Temp file removed in `finally` via `safeUnlinkTemp` |
| Document Re-indexing (`document.controller.js` `reindexDocument`, `reprocessVectors.js`) | Direct read from `doc.storagePath` | Streams from GridFS `astrix_uploads` to a temp file when `storagePath` is absent | Temp file removed in `finally` via `safeUnlinkTemp` |
| Document Deletion (`document.controller.js` `deleteDocument`) | `fs.unlinkSync(doc.storagePath)` | Deletes GridFS file/chunks via `deleteGridFSFile(doc.gridfsFileId, UPLOADS_BUCKET)` + `VectorChunk` / `DocumentChunk` vectors | Tenant/owner RBAC enforced before deletion |
| Generated Deliverables (`deliverable.service.js`, `agent.controller.js`) | Local `DELIVERABLE_DIR` (`/var/data/deliverables`) | Streams generated PDF, DOCX, XLSX, CSV buffers directly into GridFS bucket `astrix_deliverables` and streams downloads via `openGridFSDownloadStream(...).pipe(res)` | Scoped strictly by `userId` and `organizationId` (`404` for unauthorized access) |

### Supported Formats Preserved
- **Document Uploads**: `PDF`, `DOCX`, `TXT`, `MD`, `CSV`, `XLSX`, `PPTX`, `PNG`, `JPG`, `JPEG`
- **Deliverable Exports**: `PDF`, `DOCX`, `XLSX`, `CSV`

---

## 3. Render Free Deployment Configuration (`render.yaml`)
Updated `render.yaml`:
- Removed the paid `disk:` block (`astrix-storage`, `/var/data`, `1 GB`) which is unsupported on Render Free.
- Removed `UPLOAD_DIR=/var/data/uploads` and `DELIVERABLE_DIR=/var/data/deliverables` from `render.yaml` and updated `.env.example` / `backend/.env.example` to document GridFS persistence.
- Retained production settings: `NODE_ENV=production`, `PORT=5000`, `HOST=0.0.0.0`, `ALLOW_MEMORY_DB=false`, `COOKIE_CROSS_SITE=true`.

---

## 4. Verification & Memory Suitability (512 MB Render Free)

### Automated Test & Lint Results
- **Full Backend Test Suite (`npm --prefix backend test`)**: **141 / 141 passed** (30 suites, `0` failed, `0` skipped).
- **Zero-Cost GridFS Integration Suite (`backend/tests/gridfs_zero_cost.test.js`)**: **5 / 5 passed**, verifying:
  1. CSV upload to `astrix_uploads` GridFS bucket (`storageType === 'gridfs'`, `storagePath === ''`) and automatic removal of the Multer staging temp file.
  2. `analyze_data_file` execution from GridFS with `finally` temp-file cleanup.
  3. TXT upload, `POST /api/documents/:id/reindex` from GridFS, cross-tenant delete rejection (`403`/`404`), and owner deletion removing `Document`, `DocumentChunk` vectors, and GridFS files/chunks.
  4. `PDF`, `DOCX`, `XLSX`, and `CSV` deliverable creation in `astrix_deliverables` GridFS, streaming `GET /api/agent/deliverables/:id/download` responses with expected `Content-Type` and `Content-Disposition`, and cross-tenant `404` isolation.
  5. Node `process.memoryUsage().rss` check within the 512 MB Render Free limit.
- **Lint (`npm run lint` via `oxlint`)**: **0 errors**, 94 pre-existing warnings across 132 files.

### Memory Footprint Measurement
- **Initialized Express App (`createApp()` in `backend/src/app.js`)**:
  - `rss`: **187.01 MB** (`36.5%` of Render Free `512 MB` RAM limit)
  - `heapUsed`: **78.59 MB**
  - `heapTotal`: **120.04 MB**
- GridFS uses `255 KiB` (`255 * 1024` bytes) streaming chunks rather than holding large files in memory, leaving substantial headroom below 512 MB.

---

## 5. Modified & Added Files
- `backend/src/services/gridfs.service.js` (new)
- `backend/src/models/Document.js`
- `backend/src/models/GeneratedDeliverable.js`
- `backend/src/middleware/upload.middleware.js`
- `backend/src/controllers/document.controller.js`
- `backend/src/services/deliverable.service.js`
- `backend/src/controllers/agent.controller.js`
- `backend/src/agent/toolRegistry.js`
- `backend/src/utils/reprocessVectors.js`
- `render.yaml`
- `backend/.env.example` & `.env.example`
- `backend/tests/gridfs_zero_cost.test.js` (new)
- `ZERO_COST_RENDER_READINESS_REPORT.md` (new)

---

## 6. Deployment Notes
1. Render Free spins down after 15 minutes of inactivity (cold start on next request); existing startup reconciliation handles interrupted background tasks safely.
2. MongoDB Atlas Free Tier (`M0`, `512 MB` storage) hosts users, conversations, `securerag_chunks` vectors, and GridFS buckets (`astrix_uploads`, `astrix_deliverables`), keeping total infrastructure cost at **\$0/month**.
3. Ensure `MONGODB_URI`, `GEMINI_API_KEY`, `JWT_SECRET`, `VECTOR_COLLECTION=securerag_chunks`, `VECTOR_INDEX_NAME=vector_index`, and `CLIENT_ORIGIN` are configured in the Render dashboard before deploying.
