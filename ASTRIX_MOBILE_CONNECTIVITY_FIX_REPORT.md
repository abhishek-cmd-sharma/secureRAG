# ASTRIX AI — Mobile Connectivity & "Failed to Fetch" Fix Report

## 1. Root Cause Analysis

When opening ASTRIX AI from a second mobile phone (either via mobile browser on the LAN or via an installed Capacitor APK not tethered by `adb reverse`), signup/login failed with `"Failed to fetch"` due to four compounding issues:

1. **Frontend API URL Defaulting to `localhost` (`src/utils/api.js`)**:
   - `DEFAULT_API_URL` fell back to `http://localhost:5000/api` whenever `VITE_API_BASE_URL` / `VITE_API_URL` were unset. On a second mobile phone's browser, `localhost` resolves to the phone itself instead of the backend server.
   - Stale `astrix_api_url` values in `localStorage` pointing to `localhost` were not ignored when accessed from a remote LAN hostname.
   - Production web builds without `VITE_API_BASE_URL` also fell back to `http://localhost:5000/api` instead of same-origin `/api`.
2. **CORS Blocking Private LAN Browser Origins (`backend/src/app.js`)**:
   - Non-production CORS allowed only `localhost` and `127.0.0.1` ports. Requests from a second phone's browser (e.g. `Origin: http://10.38.53.95:5173`) were rejected by CORS, causing the browser `fetch` API to throw `TypeError: Failed to fetch`.
3. **Express Host Binding & Vite LAN Binding (`backend/src/server.js`, `vite.config.js`)**:
   - `backend/src/server.js` did not explicitly specify `HOST` (`0.0.0.0`) on `app.listen`, and `vite.config.js` did not enable `server.host = true` for LAN device testing.
4. **Generic Error Handling & Cookie Cross-Site Support (`src/utils/api.js`, `backend/src/controllers/auth.controller.js`)**:
   - Network, timeout, and CORS failures surfaced raw `"Failed to fetch"` instead of clear user-facing diagnostics.
   - `setTokenCookie` / `clearCookie` hardcoded `sameSite: 'strict'` in production, which blocks cross-origin HTTPS cookie flows; added `COOKIE_CROSS_SITE=true` support (`sameSite: 'none', secure: true`) and `'lax'` default.

---

## 2. Files Inspected & Modified

### Files Inspected
- `src/utils/api.js`, `src/pages/Signup.jsx`, `src/pages/Login.jsx`, `vite.config.js`, `capacitor.config.json`, `nginx.conf`
- `backend/src/server.js`, `backend/src/app.js`, `backend/src/controllers/auth.controller.js`
- `android/app/src/main/AndroidManifest.xml`

### Files Modified
- **`src/utils/api.js`** — Added `resolveDefaultApiUrl()`:
  - Uses `VITE_API_BASE_URL` / `VITE_API_URL` when configured.
  - Defaults to `/api` in production web builds behind a reverse proxy (`nginx.conf`).
  - Automatically resolves `http(s)://<window.location.hostname>:5000/api` in development when accessed from another device over LAN.
  - Preserves Capacitor native `localhost:5000/api` with automatic fallback to `NATIVE_LAN_FALLBACK_URL` (`VITE_NATIVE_FALLBACK_URL` or `http://10.38.53.95:5000/api`).
  - Ignores stale `localhost` `localStorage` overrides when accessed from a remote LAN host.
  - Added `AbortController` timeout (`60s` default) and clean error classification (`REQUEST_TIMEOUT`, `NETWORK_ERROR`, `5xx` server fallback, and `import.meta.env.DEV`-only diagnostic warnings).
- **`vite.config.js`** — Added `server: { host: true, port: 5173 }` for LAN mobile browser testing.
- **`backend/src/server.js`** — Bound Express explicitly to `HOST = process.env.HOST || '0.0.0.0'` on `PORT` (`5000`).
- **`backend/src/app.js`** — Added `isPrivateLanOrigin()` in non-production mode (`10.x.x.x`, `192.168.x.x`, `172.16-31.x.x`) while keeping production strictly restricted to `CLIENT_ORIGIN` / `FRONTEND_URL` / `CORS_ORIGIN` and Capacitor origins (`https://localhost`, `capacitor://localhost`, `http://localhost`) with `credentials: true` and no wildcard-with-credentials combination.
- **`backend/src/controllers/auth.controller.js`** — Added `getCookieOptions()` supporting `COOKIE_CROSS_SITE=true` (`sameSite: 'none', secure: true`) and `'lax'` default for both `setTokenCookie` and `clearCookie`.

---

## 3. Verification & Test Results

| Check | Result | Details |
| :--- | :--- | :--- |
| **Frontend Lint (`npm run lint`)** | **PASS** | `0` errors, `92` warnings across `126` files (`216ms`) |
| **Frontend Build (`npm run build`)** | **PASS** | `2427` modules transformed, built in `3.56s` |
| **Capacitor Sync (`npx cap sync`)** | **PASS** | Synced `android` and `ios` in `1.731s` |
| **Backend Test Suite (`npm --prefix backend test`)** | **PASS** | `131/131` tests passed across `28` suites (`0` failed, `0` skipped, `11.15s`) |
| **LAN IP Health + CORS (`http://10.38.53.95:5000/api/health`)** | **PASS** | `HTTP 200`, `Access-Control-Allow-Origin: http://10.38.53.95:5173`, `Access-Control-Allow-Credentials: true` |
| **Second Physical Phone Manual Signup** | **MANUAL CHECK** | Requires opening `http://10.38.53.95:5173` (or installing the rebuilt APK) on the second phone on the same Wi-Fi/hotspot |

---

## 4. Production Deployment Notes

- Set `VITE_API_BASE_URL=https://<your-backend-domain>/api` before building the production frontend or Capacitor APK (or serve frontend and `/api` behind the same HTTPS reverse proxy so `/api` works same-origin).
- Set `CLIENT_ORIGIN=https://<your-frontend-domain>` in `backend/.env` when `NODE_ENV=production`.
- If frontend and backend are on different HTTPS domains, set `COOKIE_CROSS_SITE=true`.
- Disable `usesCleartextTraffic` in `android/app/src/main/AndroidManifest.xml` when shipping a production HTTPS Capacitor release.
