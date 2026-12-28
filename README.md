# Multi-AI Studio

A parallel AI workspace for **Android** and **Web** — send a single command to multiple AIs simultaneously, view all chats side-by-side in parallel, and get one isolated reply per AI without them talking amongst themselves.

---

## Download Android APK

**[Download Multi-AI v1.0.0 APK](https://github.com/Debu130/multi-ai-studio/releases/latest/download/multi-ai-studio.apk)**

### Install on Android
1. Tap the download link above on your Android phone or tablet.
2. Open the downloaded `multi-ai-studio.apk` and allow **Install unknown apps** if prompted.
3. Launch **Multi-AI** and log into your own AI accounts (no API keys required!).

---

## Features

### Android App (Account-Login Multi-WebView)
- **Zero API Keys Required:** Log directly into your own free or paid accounts for **ChatGPT**, **Gemini**, **Claude**, **Perplexity**, **Groq**, **Grok**, **DeepSeek**, **Copilot**, **Le Chat**, **Meta AI**, **Poe**, **HuggingChat**, **Qwen Chat**, **You.com**, **Kimi**, **Pi**, or any custom AI website.
- **Searchable AI Directory (`+ AIs`):** Search, add, or remove as many AIs as you want at any time.
- **Parallel Grid & Focus Modes:** View active AIs side-by-side in a responsive 2-column grid (scrollable for 5+ AIs) or switch to Focus mode while keeping all AIs alive in the background.
- **Simultaneous Prompt Broadcast:** Type once in the Material 3 bottom command bar and broadcast to all checked AI panes simultaneously.
- **Custom Neural-Network Icon & Loading Animation:** Features a custom launcher icon, animated startup splash screen, and pulsing loading indicator.

### Web App (Material Design 3)
- Material Design 3 light & dark themes, parallel chat columns, Markdown rendering, single-pane retry, request cancellation, Markdown export, and optional Firebase Auth + Firestore session saving.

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
