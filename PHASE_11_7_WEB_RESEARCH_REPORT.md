# SecureRAG Phase 11.7 — Web Research Provider Recovery Report

**Date:** 2026-12-10  
**Scope:** Diagnose Google Search Grounding behavior, verify error propagation, preserve document-based research when web grounding is unavailable, and verify regression suites. No credentials exposed.

---

## 1. Root Cause Diagnosis

- **Exact Provider Error**: Calling `@google/genai` `ai.models.generateContent` on `gemini-2.5-flash` with `tools: [{ googleSearch: {} }]` returned:
  - **HTTP `429` / `RESOURCE_EXHAUSTED`**: `"You exceeded your current quota, please check your plan and billing details."` (`https://aistudio.google.com/docs/rate-limits`).
- **Why Chat & Embeddings Worked While Search Grounding Failed**: On Google AI Studio Free Tier, `googleSearch` grounding has its own separate quota/billing requirement (exhausted or zero-quota on the configured project), whereas standard `gemini-2.5-flash` text generation and `gemini-embedding-001` (768-dim) are active.
- **Required External Action**: Live Google Search Grounding cannot be restored via code changes; enabling Google AI Studio / Google Cloud billing or Search Grounding quota on the API project is required.

---

## 2. Targeted Fixes Made

- **`backend/src/services/webSearch.service.js`**:
  - Added clean `429` / `RESOURCE_EXHAUSTED` detection returning `errorCode: 'QUOTA_EXCEEDED'` and a concise, readable error message (`"Live web search quota/billing exhausted (429 RESOURCE_EXHAUSTED). Google Search Grounding requires active Gemini API quota/billing."`) instead of exposing raw SDK JSON.
- **`backend/src/agent/taskPlanner.js`**:
  - Added `wantsDeepResearch` routing in `buildDeterministicPlan` so explicit `"deep research"` / `"contradictions"` / `"cross-source"` requests plan the `deep_research` tool directly (respecting `disableWebSearch`).

---

## 3. Test Results

| Test | Status | Observed Evidence |
|---|---|---|
| Direct live `performWebSearch` | **BLOCKED (Quota) / PASS (Error Handling)** | `success: false`, `errorCode: "QUOTA_EXCEEDED"`, `sources: 0`, clean quota message, zero fabricated URLs. |
| Deep research with document + web unavailable | **PASS** | `runDeepResearch` returned `success: true`, `webSources: 0`, `hasDocText: true` (document evidence preserved), `mentionsUnavail: true` (honestly reported unavailability). |
| Explicit web-search opt-out (`disableWebSearch: true`) | **PASS** | `subQueries: 0`, `webSources: 0`; no external search attempted. |
| Core Backend Suites (10 files) | **PASS** | `54/54` passed (`0` failed, `0` skipped, `10057.16 ms`). |
| DB-Backed & E2E Suites (5 files) | **PASS** | `77/77` passed (`0` failed, `0` skipped, `9917.52 ms`). |
| **Combined Backend Total (15 suites)** | **PASS** | **131/131 passed** (`0` failed, `0` skipped). |
| Frontend Production Build (`npm run build`) | **PASS** | `2989` modules transformed, built in `2.77s` (exit `0`). |

---

## 4. Remaining Limitations & Next Step

- **Live Google Search Grounding (`BLOCKED`)**: Remains blocked until billing / Search Grounding quota is enabled on the Gemini API project in Google AI Studio (`https://aistudio.google.com/docs/rate-limits`). Once enabled, `performWebSearch` and `deep_research` will automatically return live grounded `webSources` without further code changes.
