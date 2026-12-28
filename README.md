# Multi-AI Studio

A parallel AI workspace for **Android** and **Web** — send a single command to multiple AIs simultaneously, view all chats side-by-side in parallel, and get one isolated reply per AI without them talking amongst themselves.

---

## Download Android APK

**[Download Multi-AI APK](https://github.com/Debu130/multi-ai-studio/raw/main/releases/multi-ai-studio.apk)**

### Install on Android
1. Tap the download link above on your Android phone or tablet.
2. Open the downloaded `multi-ai-studio.apk` and allow **Install unknown apps** if prompted.
3. Launch **Multi-AI** and log into your own AI accounts (no API keys required!).

---

## Features

### Android App (Account-Login Multi-WebView)
- **Zero API Keys Required:** Log directly into your own free or paid accounts for **ChatGPT**, **Gemini**, **Claude**, **Perplexity**, **Groq** (`console.groq.com/playground`), **Grok**, **DeepSeek**, **Copilot**, **Le Chat**, **Meta AI**, **OpenRouter**, **Poe**, **HuggingChat**, **Qwen Chat**, **You.com**, **Kimi**, **Pi**, or any custom AI website.
- **In-App OAuth Popup Support:** Handles `window.open` / Google Sign-In login popups smoothly while sharing session cookies across each AI pane.
- **Searchable AI Directory (`+ AIs`):** Search, add, or remove as many AIs as you want at any time.
- **Host-Aware Prompt Broadcast:** Supports ProseMirror, Lexical, Quill, TipTap, React textareas, and custom send buttons (`div[role="button"]`) with per-AI delivery feedback.
- **Per-Pane Controls:** Check/uncheck participation, Back (`‹`), Mobile/Desktop toggle (`M`/`D`), Reload (`↻`), Remove (`✕`), and automatic crash recovery for low-memory devices.
- **Custom Neural-Network App Icon & Loading Animation:** Clean adaptive launcher icon (no white borders), animated Canvas orbital launch screen with shimmer progress bar, and rotating header loader.

### Web App (Material Design 3)
- **10 First-Class Providers:** OpenAI, Gemini, Anthropic, Perplexity (Agent API & Sonar fallback), Groq, DeepSeek, xAI Grok, Mistral, OpenRouter, and Custom OpenAI-compatible endpoints.
- **Smart API Compatibility:** Strict message-role alternation merging, automatic retry when models reject `temperature`, live model discovery (`POST /api/models`), per-pane custom API keys, and server-side env-var status detection (`GET /api/providers`).
- **Neural Logo, Favicons & Animations:** Matching neural-network logo, multi-size favicons, PWA manifest, launch splash overlay, and per-card shimmer loading states.
- **Resilient UX:** Light & Dark modes, Demo mode, Stop/Cancel, single-pane Retry, Markdown export, and optional Firebase Auth + Firestore session saving.

---

## Build from Source

### Prerequisites
- Node.js 22+ / Bun
- Java 21 & Android SDK (for building the APK)

### Web App
```bash
bun install
bun run build
npm start
```

### Android APK
```bash
bun install
bun run build
cd android
./gradlew assembleDebug
# Output: android/app/build/outputs/apk/debug/app-debug.apk
```
