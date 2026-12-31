# Initial Application Audit Report — Multi-AI Studio

**Audit Date:** 2026-12-31
**Repository:** `Debu130/multi-ai-studio` (`/home/antigravity/multi-ai-studio`)
**Audited Commit:** Initial `main` clone (`node server.js` on `http://localhost:8080`)
**Auditor Viewports:** Desktop `1366×768`, Mobile `390×844`

---

## Executive Summary

Multi-AI Studio is a clean React 19 + Vite 6 + Tailwind v4 + Capacitor 7 frontend paired with an Express 4 backend (`server.js`) and optional Firebase Auth / Firestore session persistence. Existing parallel Demo chat, theme switching, Markdown export, AI Directory search, and multi-provider API key proxy all work.

However, the application **currently has no email/password user account creation**, **no official OpenAI Sign in with ChatGPT (OAuth 2.0 + PKCE + Responses API) integration**, **no server-side encrypted token vault**, **no streaming chat responses**, and several critical UX, security, and accessibility defects detailed below.

---

## Architecture Snapshot

- **Frontend:** `src/App.tsx` (1,843 lines, monolithic), `src/aiClient.ts`, `src/firebase.ts`, `src/types.ts`, `src/index.css`, `src/main.tsx`
- **Backend:** `server.js` (565 lines, Express 4) — routes: `/api/health`, `/api/providers`, `/api/models`, `/api/chat`, static SPA catch-all
- **Auth & Persistence:** Firebase Auth (Google popup only) + Firestore `sessions` collection (`firestore.rules` enforces `ownerId == request.auth.uid`); Capacitor native falls back to `localStorage`
- **Build & Type Check:** `npx tsc --noEmit` PASS, `npm run build` PASS (single `932.15 kB` JS bundle warning)

---

## Classified Findings

### 1. Working
- **LaunchSplash:** Displays on load and dismisses cleanly; all `/app-logo.png` images load with zero console errors.
- **Top Bar Grid Switcher (`Auto`, `2`, `3`, `4`):** Accurately switches column layout on desktop and hides on mobile.
- **Theme Toggle (Light / Dark):** Toggles `html.dark` cleanly with proper `aria-label` updates.
- **AI Directory Search & Add:** Searching `"DeepSeek"` filters to `DeepSeek` and `OpenRouter`; `+ Add` adds a pane and updates header/composer counts.
- **Demo Mode Parallel Chat:** Broadcasts prompts independently across all enabled panes, renders Markdown replies with latency, and supports per-pane **Copy** (`"Copied"` feedback), **Clear**, **Remove**, **Include checkboxes**, and **System instruction** toggle.
- **Markdown Export:** Exports `multi-ai-comparison-<timestamp>.md` cleanly when messages exist; shows empty-state toast otherwise.
- **Firestore Security Rules (`firestore.rules`):** Enforces owner-only `get`, `list`, `create`, `update`, `delete` with schema validation and immutable `ownerId` / `createdAt`.
- **Server `/api/health` & `/api/providers`:** Returns clean JSON without exposing server-side API keys.
- **Basic SSRF Block:** `https://127.0.0.1:9999` rejected with HTTP `400`.

### 2. Partially Working
- **Demo Mode Status Clarity:** Panes display `"Demo"` and run Demo replies even when the top-bar `Demo` toggle is off (whenever no API key is set). Works functionally, but can confuse users expecting Live vs Demo state parity.
- **Mobile Sidebar (`390×844`):** Opens and closes cleanly, but layout breaks when open (see **Broken** below).
- **Save Session Flow:** Shows empty-prompt toast when empty; when signed out with messages, immediately triggers a Google popup (`agile-forge-t4flp.firebaseapp.com`), emitting a COOP warning (`Cross-Origin-Opener-Policy policy would block the window.closed call.`).

### 3. Broken
- **Mobile Sidebar Layout Squeeze (`390×844`):** When opened on mobile, the `268px` sidebar renders in-flow instead of as an overlay drawer, compressing the main workspace into `122px` width. Header wraps vertically, pane header buttons overlap, `Demo` badges clip, and the prompt `<textarea>` collapses.
- **Unknown `/api/*` Routes Return `200 OK` HTML:** `GET /api/nonexistent` falls through to `app.get('*', ...)` and serves `index.html` instead of HTTP `404` JSON.
- **Clipboard Copy Error Handling:** `handleCopy` calls `navigator.clipboard.writeText(text)` without `try/catch`, which rejects unhandled in restricted/non-HTTPS WebViews.
- **Firestore Session Delete / Save Error Handling:** `handleDeleteSession` and `handleSaveSession` rethrow JSON-stringified errors from `handleFirestoreError`, leaving unhandled promise rejections in the UI.
- **Missing Modal Dialog Semantics & Keyboard Support:** `API Keys` and `AI Directory` modals lack `role="dialog"`, `aria-modal="true"`, Escape-key dismissal, backdrop click dismissal, and accessible `aria-label`s on close buttons.

### 4. Missing (Required by Master Prompt)
- **Local Email/Password Account Creation & Login:** Only Firebase Google popup auth exists; no server-backed account registration/login/logout with hashed passwords and signed `HttpOnly` session cookies.
- **Official ChatGPT OAuth Integration (`Sign in with ChatGPT`):**
  - No `Connect ChatGPT` / `Continue with ChatGPT` flow.
  - No PKCE (`S256`), `state`, `nonce`, redirect URI validation, or OIDC JWKS ID token verification.
  - No encrypted backend token vault with automatic refresh & disconnect.
  - No 7-state connection status machine (`Not connected`, `Connecting`, `Authorization required`, `Connected`, `Expired`, `Connection failed`, `Disconnected`).
  - No `POST /api/chatgpt/chat` (Responses API with `store: false`, `stream: true`) or `GET /api/chatgpt/models` (`visibility === 'list'`).
- **Homepage AI Provider Search & Active Brain Selector:** Users must open the `Add AI` modal to search providers; no prominent homepage provider search or explicit "Connect ChatGPT" CTA.
- **True Streaming Responses:** `POST /api/chat` buffers the entire completion before returning JSON.
- **Server-Side Isolated User Sessions:** No `/api/sessions` CRUD for users signed in with local accounts.

### 5. Security Concerns
- **Weak SSRF Validation in `server.js`:** `isSafeExternalHttpsUrl` does not block IPv6-mapped IPv4 (`::ffff:127.0.0.1`), bracketed IPv6 literals, decimal/hex/octal IPs, or `.localdomain` hosts.
- **Missing `Content-Security-Policy` Header:** `server.js` sets `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy`, but no CSP header.
- **Missing Explicit `aria-label` on `Stop` Button & Icon Controls:** Makes automated and assistive-tech interaction unreliable.
- **API Keys Stored in Plaintext `localStorage` (existing BYO-key feature):** Preserved for backward compatibility with existing BYO API-key providers, while ensuring **new ChatGPT OAuth tokens are NEVER sent to or stored in the frontend or `localStorage`**.

### 6. Performance Issues
- **Single `932.15 kB` JS Bundle:** Vite emits a chunk-size warning because Firebase, React Markdown, Lucide, and `App.tsx` are bundled into one file.
- **CSS `mask` / `WebkitMask` on `LaunchSplash`:** Uses radial-gradient masking on an animated spinning ring, which can degrade frame rates on lower-end Android WebViews.
- **Always-Visible Empty Pane Scrollbar Track:** Unnecessary visual clutter on empty panes.

---

## Plan Before Proceeding

1. Fix all critical baseline defects (`/api/*` 404 JSON, strengthened SSRF, CSP header, mobile overlay sidebar, modal a11y, clipboard/error handling, `LaunchSplash` mask removal, bundle splitting).
2. Implement Phase 2 official **Sign in with ChatGPT** (`server/security.js`, `server/authStore.js`, `server/chatgptOAuth.js`) strictly following `developers.openai.com/siwc` (PKCE, `state`, `nonce`, JWKS ID-token verification, `chatgpt.tokens.use.direct` scope check, AES-256-GCM encrypted backend storage, automatic token refresh, disconnect, and 7 connection states).
3. Implement Phase 3 **Connected ChatGPT Brain** using `GET https://api.openai.com/v1/models` and streaming `POST https://api.openai.com/v1/responses` (`store: false`, `stream: true`, omitting unsupported parameters, `instructions` instead of `system`).
4. Implement Phase 4 **UI/UX Polish** (Auth modal, ChatGPT Connect panel, homepage AI provider search bar, clear status badges, responsive mobile drawer, smooth feedback).
5. Run **two independent re-audits** (`FIRST_REAUDIT_REPORT.md`, `SECOND_REAUDIT_REPORT.md`) + automated tests + final report (`FINAL_IMPLEMENTATION_REPORT.md`).
