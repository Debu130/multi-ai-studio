# First Independent Re-Audit Report — Multi-AI Studio

**Audit Date:** 2026-12-31
**Target:** `http://localhost:8080` (Post-Phase 2/3/4 build)
**Method:** Automated Node test suite + Live `curl` security checks + Independent browser subagent (`1366×768` desktop, `390×844` mobile)

---

## Automated Tests & Live Backend Security Results

- **`npx tsc --noEmit`:** PASS (0 errors)
- **`npm run build`:** PASS (0 warnings — code-split into `react`, `icons`, `markdown`, `index 301.92 kB`, `firebase 463.32 kB`)
- **`node --test tests/security-and-oauth.test.mjs`:** PASS (`5/5` tests passed in `480ms`)
- **Live Security Headers (`curl -sI`):** PASS (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`)
- **Unknown `/api/does-not-exist`:** PASS (returns `HTTP 404` JSON `{"error":"API endpoint not found."}`)
- **Hardened SSRF (`[::ffff:127.0.0.1]`, `2130706433`):** PASS (both rejected with `HTTP 400`)
- **Unauthenticated ChatGPT Routes (`/start`, `/models`, `/chat`):** PASS (all rejected with `HTTP 401`)
- **Public `/api/oauth/chatgpt/status`:** PASS (`status: "not_connected"`, zero tokens exposed)
- **Official OpenAI PKCE Auth Flow:** PASS (real `https://auth.openai.com/api/accounts/authorize` URL with `code_challenge_method=S256`, `state`, `nonce`, `resource=https://api.openai.com/v1`, `chatgpt.tokens.use.direct`, invalid state rejected, disconnect clears state, logout revokes cookie)

---

## Critical Bug Discovered by Browser Re-Audit

### Stale `index.html` Browser Caching (`maxAge: '1d'`)
- **Symptom:** The browser subagent received the **old Phase 1 bundle** from browser cache even after the server rebuilt and restarted with the new code (`index-CmSEtElB.js`), causing every new UI feature (`Connect ChatGPT`, Homepage search bar, Email/Password auth modal, mobile overlay drawer, modal `role="dialog"` / Escape key) to appear missing!
- **Root Cause:** `server.js` served all files inside `dist/` — including `index.html` — with `express.static(distDir, { maxAge: '1d' })`, instructing browsers to cache `index.html` for 24 hours across deployments.
- **Fix Applied:**
  - Serve hashed assets under `/assets` with `maxAge: '365d', immutable: true`.
  - Serve `index.html` and SPA fallback with `Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate` and `Pragma: no-cache`, `Expires: 0`.
  - Serve root static files (icons, manifest) with `maxAge: '1h'` and explicitly override `index.html` to `no-cache`.

---

## Status After Fix

All backend security checks passed. The critical `index.html` cache-control regression is now fixed in `server.js`. Proceeding directly to **Phase 6 — Second Independent Re-Audit** on a fresh server restart and fresh browser context to verify every single UI, auth, OAuth, mobile, and session-isolation requirement end-to-end.
