# ASTRIX AI — Production Readiness Audit

**Date:** 2026-12-13  
**Project Root:** `C:\Users\Abhishek Sharma\OneDrive\Desktop\secureRAG`

---

## 1. Executive Summary

ASTRIX AI is architecturally solid across authentication, RBAC, tenant isolation, RAG, agent tools, and async task execution (`131/131` backend tests passing, `0` frontend lint errors). However, the repository is currently configured for **local/LAN development** and requires specific production hardening and cloud hosting configuration before public internet release.

---

## 2. Subsystem-by-Subsystem Audit

| # | Subsystem | Current State | Production Readiness | Required Action |
|---|---|---|---|---|
| 1 | **Frontend API Config** (`src/utils/api.js`) | Uses `VITE_API_BASE_URL` / `VITE_API_URL`, falls back to `/api` in `PROD` web builds, and `http://10.38.53.95:5000/api` in Capacitor native builds. | **PARTIAL** | Set `VITE_API_BASE_URL=https://<backend-domain>/api` for Vercel/Netlify & production Android APK builds so `10.38.53.95` is never used in production. |
| 2 | **Backend Express & Proxy** (`backend/src/app.js`, `backend/src/server.js`) | Binds `0.0.0.0:5000`, uses `helmet`, `express-rate-limit`, request IDs, and centralized error handler. | **GAP FOUND** | `app.set('trust proxy', 1)` is missing. Behind Render/Railway/Nginx, `req.ip` will resolve to the proxy IP, breaking per-IP rate limiting on `/api/auth`. |
| 3 | **Auth, JWT & Cookies** (`backend/src/controllers/auth.controller.js`, `backend/src/config/security.js`) | Bcrypt password hashing, 7-day JWT, fail-closed `JWT_SECRET` (>=32 chars in `production`), HttpOnly cookies + Bearer token, `COOKIE_CROSS_SITE` option. | **READY** | Set `NODE_ENV=production`, strong `JWT_SECRET`, and `COOKIE_CROSS_SITE=true` if frontend (Vercel) and backend (Render) are on separate domains. |
| 4 | **CORS** (`backend/src/app.js`) | Production allows `CLIENT_ORIGIN`/`FRONTEND_URL`/`CORS_ORIGIN` + Capacitor origins (`https://localhost`, `capacitor://localhost`, `http://localhost`) with `credentials: true` (no wildcard `*`). | **READY** | Set `CLIENT_ORIGIN=https://<your-vercel-app>.vercel.app` in production backend env. |
| 5 | **MongoDB Atlas** (`backend/src/config/db.js`) | Connects to `MONGODB_URI` and refuses in-memory fallback in `NODE_ENV=production` unless `ALLOW_MEMORY_DB=true`. | **READY** | Ensure `MONGODB_URI` is set in hosting secrets, `ALLOW_MEMORY_DB=false`, and Atlas Network Access allows the backend host IP / `0.0.0.0/0` (with strong DB user credentials). |
| 6 | **Qdrant Vector DB** (`backend/src/services/qdrant.service.js`) | Connects to `QDRANT_URL` + `QDRANT_API_KEY`; falls back to `InMemoryVectorStore` if unreachable. | **NEEDS CLOUD CONFIG** | Local `localhost:6333` will not exist on Render/Railway. Provision **Qdrant Cloud** (free/paid cluster) and set `QDRANT_URL` + `QDRANT_API_KEY` so vectors survive restarts. |
| 7 | **Google Gemini AI** (`backend/src/services/gemini.service.js`, `embedding.service.js`) | Uses `GEMINI_API_KEY` on backend only (`gemini-2.5-flash` + `gemini-embedding-001`, 768 dims). Never exposed to frontend. | **READY** | Configure `GEMINI_API_KEY` in backend hosting secrets. |
| 8 | **File Uploads & Deliverables** (`upload.middleware.js`, `deliverable.service.js`) | Validates extensions, MIME types, and magic bytes; saves to `UPLOAD_DIR` (`storage/uploads`) and `DELIVERABLE_DIR` (`storage/deliverables`). | **NEEDS PERSISTENT DISK** | PaaS containers wipe ephemeral local disks on redeploy. Mount a persistent disk (e.g., `/var/data` on Render) and set `UPLOAD_DIR=/var/data/uploads` and `DELIVERABLE_DIR=/var/data/deliverables`. |
| 9 | **Async Task Queue** (`backend/src/agent/taskQueue.js`) | In-process bounded queue backed by MongoDB `Conversation` task state + startup reconciliation (`reconcileInterruptedTasks`). | **READY (Single Instance)** | Keep backend scaled to 1 instance (or upgrade to Redis/BullMQ later if horizontally scaling). |
| 10 | **Memory & Conversations** (`Conversation`, `Memory` models) | Persisted in MongoDB Atlas, scoped by `userId` and `organizationId`. | **READY** | Persistent across restarts via MongoDB Atlas. |
| 11 | **Rate Limiting & Security** (`backend/src/app.js`) | Auth limiter (`20/15m`), Agent/Chat limiter (`60/1m` per user/org), General API limiter, Helmet, no stack traces in production JSON errors. | **READY (after `trust proxy`)** | Fixed once `app.set('trust proxy', 1)` is added. |
| 12 | **Android Capacitor** (`capacitor.config.json`, `AndroidManifest.xml`) | `usesCleartextTraffic="true"` is enabled for HTTP LAN dev. `ServerUrlConfig.jsx` had `10.38.53.95` placeholder. | **NEEDS PROD CONFIG** | Build release APK with `VITE_API_BASE_URL=https://<backend-domain>/api` and update placeholder in `ServerUrlConfig.jsx`. |
| 13 | **Hosting & Deployment Tooling** | `Dockerfile`, `docker-compose.yml`, `nginx.conf` exist; no `vercel.json` or `render.yaml`; no cloud CLIs (`vercel`, `render`, `railway`, `netlify`, `gh`) installed/authenticated locally. | **NOT DEPLOYED** | Add `vercel.json` and `render.yaml`; user must authenticate/connect GitHub repo to Vercel + Render + Qdrant Cloud. |

---

## 3. Recommended Production Architecture

- **Frontend:** **Vercel** (Global HTTPS CDN, automatic SPA builds from Vite `dist/`, instant preview/prod URLs).
- **Backend:** **Render** Web Service (Node.js/Docker, HTTPS, native Persistent Disk support for `/var/data/uploads` and `/var/data/deliverables`).
- **Database:** **MongoDB Atlas** (already provisioned).
- **Vector DB:** **Qdrant Cloud** (managed persistent Qdrant over HTTPS + API key).
- **AI Provider:** **Google Gemini API** (`gemini-2.5-flash` + `gemini-embedding-001`).
