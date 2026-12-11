# SecureRAG AI — Phase 11 Implementation Plan

**Principle:** Extend and reuse existing modules (`agent.service.js`, `taskPlanner.js`, `taskExecutor.js`, `toolRegistry.js`, `memoryService.js`, `webSearch.service.js`, `dataAnalysis.service.js`, `Conversation.js`, `UserMemory.js`). Zero unnecessary dependencies (`pdf-lib`, `jszip`, and `xlsx` are already installed in `backend/package.json`).

---

## Stage 1: Phase 11.4 — Advanced Context & Memory Intelligence
- **Objectives**: Add relevance-ranked memory retrieval, project-specific memory scoping (`projectKey`), optional expiration (`expiresAt`), and conflict resolution on create/update while preserving user/org isolation and `containsSensitiveData`.
- **Reuse**: `UserMemory.js`, `memoryService.js`, `agent.controller.js`, `Settings.jsx`.
- **Backend Changes**:
  - `backend/src/models/UserMemory.js`: Add optional `projectKey` (string), `tags` (`[String]`), `expiresAt` (`Date`, nullable), and `lastUsedAt` (`Date`).
  - `backend/src/agent/memoryService.js`:
    - Filter out expired memories (`$or: [{ expiresAt: null }, { expiresAt: { $gt: now } }]`) in `getActiveUserMemories`.
    - Rank memories by query token overlap, `projectKey` match, and recency; update `lastUsedAt` asynchronously.
    - Add conflict detection in `createUserMemory` (if an active memory with the same normalized `title` or `projectKey`+`category` exists, either update/supersede it when `resolveConflict: true` or return conflict metadata cleanly).
  - `backend/src/agent/agent.service.js`: Pass `query` and `projectKey` (derived from active doc titles/context) into `getActiveUserMemories`.
- **Frontend Changes**:
  - `src/pages/Settings.jsx`: Add optional `projectKey` and `expiresAt` (expiry preset: Never / 7 days / 30 days / 90 days) fields in the AI Memory form and display them on memory cards.
- **Security**: Strict `{ userId, organizationId }` query scoping; `containsSensitiveData` applied to `title`, `content`, and `projectKey`.
- **Tests & Acceptance**: Unit & integration tests for expired memory exclusion, relevance ranking, project scoping, conflict resolution, and cross-user/org isolation.

---

## Stage 2: Phase 11.2 — Deep Research Intelligence
- **Objectives**: Multi-query web + document research, cross-source fact verification, contradiction detection, and source reliability scoring.
- **Reuse**: `webSearch.service.js` (`performWebSearch`, `isSafePublicHttpUrl`), `toolRegistry.js` (`search_all_documents`, `search_file`), `agentPrompt.js` (`wrapUntrustedWebContent`, `wrapUntrustedDocumentContent`).
- **Backend Changes**:
  - `backend/src/services/webSearch.service.js`: Upgrade `classifySourceType` + add `assessSourceReliability(url, title)` returning `{ tier: 'high'|'medium'|'low', sourceType, reason }`.
  - Create `backend/src/services/deepResearch.service.js`:
    - `runDeepResearch({ query, docPassages, disableWebSearch, maxSubQueries = 3 })`: generates up to 3 focused sub-queries, runs `performWebSearch` (when enabled), deduplicates `webSources` with reliability tiers, cross-checks claims between document passages and web findings, detects contradictions/discrepancies, and produces a structured research brief + citations.
  - `backend/src/agent/toolRegistry.js`: Register `deep_research` tool (read-only, respects `disableWebSearch` and `webSearchCount` limits).
  - `backend/src/agent/taskPlanner.js`: Route complex research prompts (e.g. `"deep research"`, `"verify claims across"`, `"contradictions"`) to `deep_research`.
- **Frontend Changes**:
  - `src/pages/Chat.jsx`: Display reliability tier badge (`high`/`medium`/`low`) on `webSources` cards when present.
- **Security**: SSRF/URL validation via `isSafePublicHttpUrl`, untrusted content boundary wrappers, honest failure when quota/network unavailable, never fabricating URLs or contradictions.
- **Tests & Acceptance**: Tests for multi-query deduplication, reliability tiering, contradiction detection, `disableWebSearch` enforcement, and SSRF protection.

---

## Stage 3: Phase 11.3 — Advanced Deliverable Generation & Charts
- **Objectives**: Generate real downloadable **PDF**, **DOCX**, **XLSX**, and **CSV** files from AI research/notes/questions/data, store them securely per user/org, expose authenticated download endpoints, and render Recharts visualizations for data analysis in Chat.
- **Reuse**: `pdf-lib`, `jszip`, `xlsx` (already installed), `agentTools.service.js`, `dataAnalysis.service.js`, `upload.middleware.js` security conventions, `auditService.js`.
- **Backend Changes**:
  - Create `backend/src/models/GeneratedDeliverable.js`: Stores `organizationId`, `userId`, `conversationId`, `title`, `format` (`pdf|docx|xlsx|csv`), `storagePath`, `fileName`, `mimeType`, `sizeBytes`, `createdAt` (with TTL/cleanup support).
  - Create `backend/src/services/deliverable.service.js`:
    - Generates real `.pdf` (`pdf-lib`), `.docx` (valid OOXML zip via `jszip`), `.xlsx` (`xlsx`), and `.csv` buffers into `storage/deliverables/` using randomized server-side filenames and path-traversal guards.
  - `backend/src/services/dataAnalysis.service.js`: Include structured `chartData` (top categories / time series) in `analyzeTabularFile` output.
  - `backend/src/agent/toolRegistry.js`: Register `generate_deliverable` tool returning `{ deliverableId, title, format, downloadUrl, sizeBytes }`.
  - `backend/src/controllers/agent.controller.js` & `agent.routes.js`: Add `GET /api/agent/deliverables/:id/download` (enforces `authenticate`, `{ _id, userId, organizationId }` ownership check, `Content-Disposition: attachment`, and `createAuditLog`).
  - `backend/src/models/Conversation.js` & `agent.service.js`: Persist `deliverables` array on assistant messages.
- **Frontend Changes**:
  - `src/utils/api.js`: Add `downloadDeliverable(deliverableId, fileName)` using authenticated `fetch` + Blob download.
  - `src/context/AppContext.jsx` & `src/pages/Chat.jsx`: Render downloadable deliverable chips/cards (PDF, DOCX, XLSX, CSV) and compact Recharts bar/line chart when `chartData` is present.
- **Security**: Strict `userId` + `organizationId` ownership on download, randomized file paths inside `storage/deliverables/`, no user-controlled paths, audit logging.
- **Tests & Acceptance**: Automated tests generating real PDF (`%PDF-`), DOCX (valid ZIP), XLSX, and CSV files, verifying download authorization + cross-tenant `404` rejection, and `chartData` generation.

---

## Stage 4: Phase 11.1 — Advanced Autonomous AI Agent (Approval Gate, Dynamic Fallback & Result Verification)
- **Objectives**: Add user approval gates for sensitive/export actions, bounded dynamic step fallback when a step fails, and post-execution result verification (`verifyTaskResult`).
- **Reuse**: `taskPlanner.js`, `taskExecutor.js`, `taskQueue.js`, `Conversation.js`, `Chat.jsx`.
- **Backend Changes**:
  - `backend/src/models/Conversation.js`: Add `'awaiting_approval'` to `taskPlanSchema.status` enum, `requiresApproval` boolean on `taskStepSchema`, and `verification` object on `taskPlanSchema`.
  - `backend/src/agent/taskExecutor.js`:
    - Pause and return `status: 'awaiting_approval'` before executing any step marked `requiresApproval: true` (e.g. when user requests sensitive/confirmed deliverable export or `requireApproval` is set), preserving completed prior steps.
    - Add `verifyTaskResult({ message, plan, answer, citations, webSources })` checking step coverage, citation grounding, and error honesty.
    - Add bounded dynamic fallback: if a `search_file` step returns 0 passages, optionally insert a single fallback `search_all_documents` step (within `maxSteps`).
  - `backend/src/agent/agent.service.js`, `agent.controller.js`, `agent.routes.js`: Add `POST /api/agent/tasks/:taskId/approve` (`{ conversationId, approved: boolean }`) — if approved, resumes execution from the gated step; if rejected, marks the gated step `skipped` and task `cancelled`.
- **Frontend Changes**:
  - `src/utils/api.js`, `src/context/AppContext.jsx`, `src/pages/Chat.jsx`: Render **Approve & Continue** / **Decline** buttons on `awaiting_approval` Task Plan cards and display concise verification badge (`Verified` / `Partial`).
- **Security**: Approval endpoint strictly scoped to `userId` + `organizationId` and audit-logged (`AGENT_TASK_APPROVAL`).
- **Tests & Acceptance**: Tests for approval pause/resume/decline, cross-user approval rejection (`404`), dynamic fallback step bounded by `maxSteps`, and `verifyTaskResult`.
