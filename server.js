import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { isSafeExternalHttpsUrl } from './server/security.js';
import {
  clearSessionCookie,
  deleteUserChatSession,
  getAuthUserFromRequest,
  listUserChatSessions,
  loginLocalUser,
  registerLocalUser,
  revokeAuthSession,
  setSessionCookie,
  upsertUserChatSession,
} from './server/authStore.js';
import {
  disconnectChatGPTAccount,
  fetchChatGPTAccountModels,
  getPublicConnectionStatus,
  handleChatGPTOAuthCallback,
  startChatGPTOAuthFlow,
  streamChatGPTResponse,
} from './server/chatgptOAuth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Security headers (including CSP compatible with Vite app, Google Fonts, and Firebase Auth)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://apis.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://auth.openai.com https://api.openai.com; frame-src 'self' https://*.firebaseapp.com https://accounts.google.com; object-src 'none'; base-uri 'self';"
  );
  next();
});

// Simple sliding-window rate limiter (60 req/min per IP)
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 60;
const rateBuckets = new Map();

function checkRateLimit(req, res, next) {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const timestamps = (rateBuckets.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_MAX_REQUESTS) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ error: 'Rate limit exceeded. Please wait a moment and try again.' });
  }
  timestamps.push(now);
  rateBuckets.set(ip, timestamps);
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets.entries()) {
      if (v.every((t) => now - t >= RATE_WINDOW_MS)) rateBuckets.delete(k);
    }
  }
  next();
}

function requireAuth(req, res, next) {
  const authInfo = getAuthUserFromRequest(req);
  if (!authInfo) {
    return res.status(401).json({ error: 'Please sign in to your Multi-AI account first.' });
  }
  req.authUser = authInfo.user;
  req.authSessionId = authInfo.sessionId;
  next();
}

const ENV_KEY_MAP = {
  openai: 'OPENAI_API_KEY',
  gemini: 'GEMINI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  perplexity: 'PERPLEXITY_API_KEY',
  groq: 'GROQ_API_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  xai: 'XAI_API_KEY',
  mistral: 'MISTRAL_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
};

const OPENAI_COMPAT_BASE_URLS = {
  openai: 'https://api.openai.com/v1',
  groq: 'https://api.groq.com/openai/v1',
  deepseek: 'https://api.deepseek.com',
  xai: 'https://api.x.ai/v1',
  mistral: 'https://api.mistral.ai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
};

function normalizeChatCompletionsUrl(rawBase) {
  const trimmed = rawBase.trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/chat/completions')) return trimmed;
  if (trimmed.endsWith('/v1') || trimmed.includes('api.deepseek.com')) {
    return `${trimmed}/chat/completions`;
  }
  return `${trimmed}/v1/chat/completions`;
}

function normalizeModelsUrl(rawBase) {
  const trimmed = rawBase.trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/chat/completions')) {
    return trimmed.replace(/\/chat\/completions$/, '/models');
  }
  if (trimmed.endsWith('/v1') || trimmed.includes('api.deepseek.com')) {
    return `${trimmed}/models`;
  }
  return `${trimmed}/v1/models`;
}

function sanitizeAndNormalizeMessages(messages) {
  if (!Array.isArray(messages)) return [];
  const filtered = messages
    .slice(-100)
    .filter(
      (m) =>
        m &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0
    )
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, 60_000),
    }));

  // Ensure messages start with 'user' and alternate strictly (required by Anthropic, Gemini, Perplexity)
  const merged = [];
  for (const msg of filtered) {
    if (merged.length === 0 && msg.role === 'assistant') continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.role === msg.role) {
      prev.content = `${prev.content}\n\n${msg.content}`;
    } else {
      merged.push(msg);
    }
  }
  return merged;
}

function isTemperatureError(msg) {
  const lower = String(msg || '').toLowerCase();
  return (
    lower.includes('temperature') ||
    lower.includes('sampling') ||
    lower.includes('unsupported parameter') ||
    lower.includes('unsupported_parameter')
  );
}

function extractPerplexityText(data) {
  let text = data?.choices?.[0]?.message?.content || '';
  if (!text && typeof data?.output_text === 'string') {
    text = data.output_text;
  }
  if (!text && Array.isArray(data?.output)) {
    const parts = [];
    for (const item of data.output) {
      if (Array.isArray(item?.content)) {
        for (const c of item.content) {
          if (typeof c?.text === 'string') parts.push(c.text);
        }
      }
    }
    text = parts.join('\n');
  }
  if (Array.isArray(data?.citations) && data.citations.length > 0) {
    const refs = data.citations.map((url, idx) => `[${idx + 1}] ${url}`).join('\n');
    text = `${text}\n\n**Sources:**\n${refs}`;
  }
  return text;
}

async function fetchWithTimeout(url, options, timeoutMs = 60_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function parseJsonSafe(res) {
  const text = await res.text().catch(() => '');
  try {
    return { data: JSON.parse(text), raw: text };
  } catch {
    return { data: null, raw: text };
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
});

// Safe boolean indicator of server-side configured providers (never exposes keys)
app.get('/api/providers', (_req, res) => {
  const providers = {};
  for (const [provider, envVar] of Object.entries(ENV_KEY_MAP)) {
    providers[provider] = Boolean(process.env[envVar]);
  }
  res.json({ providers });
});

// Dynamic live model listing for any user-supplied API key
app.post('/api/models', checkRateLimit, async (req, res) => {
  try {
    const { provider, apiKey: bodyKey, baseUrl } = req.body || {};
    if (!provider || typeof provider !== 'string') {
      return res.status(400).json({ error: 'Provider is required.' });
    }
    const envKeyName = ENV_KEY_MAP[provider];
    const apiKey =
      (typeof bodyKey === 'string' && bodyKey.trim()) ||
      (envKeyName ? process.env[envKeyName] : '');
    if (!apiKey) {
      return res.status(400).json({ error: `Missing API key for ${provider}.` });
    }

    let models = [];
    if (provider === 'gemini') {
      const upstream = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${encodeURIComponent(apiKey)}`,
        { method: 'GET' },
        15_000
      );
      const { data } = await parseJsonSafe(upstream);
      if (!upstream.ok) {
        return res.status(upstream.status).json({ error: data?.error?.message || `Gemini error (${upstream.status})` });
      }
      models = (data?.models || [])
        .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter(Boolean);
    } else if (provider === 'anthropic') {
      const upstream = await fetchWithTimeout(
        'https://api.anthropic.com/v1/models?limit=50',
        {
          method: 'GET',
          headers: {
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
        },
        15_000
      );
      const { data } = await parseJsonSafe(upstream);
      if (!upstream.ok) {
        return res.status(upstream.status).json({ error: data?.error?.message || `Anthropic error (${upstream.status})` });
      }
      models = (data?.data || []).map((m) => m.id).filter(Boolean);
    } else if (provider === 'perplexity') {
      const upstream = await fetchWithTimeout(
        'https://api.perplexity.ai/v1/models',
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${apiKey}` },
        },
        15_000
      );
      const { data } = await parseJsonSafe(upstream);
      if (upstream.ok && Array.isArray(data?.data)) {
        models = data.data.map((m) => m.id).filter(Boolean);
      }
    } else if (OPENAI_COMPAT_BASE_URLS[provider] || provider === 'custom') {
      let base = OPENAI_COMPAT_BASE_URLS[provider];
      if (provider === 'custom') {
        if (!baseUrl || typeof baseUrl !== 'string' || !isSafeExternalHttpsUrl(baseUrl.trim())) {
          return res.status(400).json({ error: 'Custom provider requires a valid public HTTPS Base URL.' });
        }
        base = baseUrl.trim();
      }
      const upstream = await fetchWithTimeout(
        normalizeModelsUrl(base),
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${apiKey}` },
        },
        15_000
      );
      const { data } = await parseJsonSafe(upstream);
      if (!upstream.ok) {
        return res.status(upstream.status).json({ error: data?.error?.message || `Models fetch failed (${upstream.status})` });
      }
      models = (data?.data || []).map((m) => m.id).filter(Boolean).sort();
    }

    return res.json({ models });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list models' });
  }
});

app.post('/api/chat', checkRateLimit, async (req, res) => {
  const start = Date.now();
  try {
    const {
      provider,
      model,
      apiKey: bodyKey,
      baseUrl,
      messages: rawMessages,
      systemPrompt,
      temperature: rawTemp = 0.7,
    } = req.body || {};

    if (!provider || typeof provider !== 'string' || !model || typeof model !== 'string') {
      return res.status(400).json({ error: 'Both provider and model are required.' });
    }

    const messages = sanitizeAndNormalizeMessages(rawMessages);
    if (messages.length === 0) {
      return res.status(400).json({ error: 'At least one user message is required.' });
    }

    const temperature =
      typeof rawTemp === 'number' && Number.isFinite(rawTemp)
        ? Math.min(2, Math.max(0, rawTemp))
        : 0.7;

    const envKeyName = ENV_KEY_MAP[provider];
    const apiKey =
      (typeof bodyKey === 'string' && bodyKey.trim()) ||
      (envKeyName ? process.env[envKeyName] : '');

    if (!apiKey) {
      return res.status(400).json({
        error: `Missing API key for ${provider}. Add your key in API Keys or enable Demo Mode.`,
      });
    }

    const cleanModel = model.trim();
    const cleanSystem = systemPrompt && String(systemPrompt).trim() ? String(systemPrompt).trim().slice(0, 8000) : '';
    let reply = '';
    let usage = undefined;

    if (provider === 'perplexity') {
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      };
      const isLegacySonar = /^sonar/i.test(cleanModel);
      const tryAgentApi = async () =>
        fetchWithTimeout('https://api.perplexity.ai/v1/agent', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: cleanModel,
            input: messages.map((m) => ({ role: m.role, content: m.content })),
            ...(cleanSystem ? { instructions: cleanSystem } : {}),
          }),
        });
      const trySonarApi = async () =>
        fetchWithTimeout('https://api.perplexity.ai/chat/completions', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: cleanModel,
            messages: cleanSystem ? [{ role: 'system', content: cleanSystem }, ...messages] : messages,
          }),
        });

      let upstream = isLegacySonar ? await trySonarApi() : await tryAgentApi();
      let { data, raw } = await parseJsonSafe(upstream);

      // Graceful fallback between legacy Sonar and Agent API if endpoint/model mismatch
      if (!upstream.ok && (upstream.status === 400 || upstream.status === 404)) {
        const fallback = isLegacySonar ? await tryAgentApi() : await trySonarApi();
        const fbParsed = await parseJsonSafe(fallback);
        if (fallback.ok) {
          upstream = fallback;
          data = fbParsed.data;
          raw = fbParsed.raw;
        }
      }

      if (!upstream.ok) {
        const msg =
          data?.error?.message ||
          data?.detail ||
          `Upstream Perplexity error (${upstream.status}): ${raw.slice(0, 160)}`;
        return res.status(upstream.status).json({ error: msg });
      }

      reply = extractPerplexityText(data || {});
      usage = data?.usage;
    } else if (OPENAI_COMPAT_BASE_URLS[provider] || provider === 'custom') {
      let endpoint = '';
      if (provider === 'custom') {
        if (!baseUrl || typeof baseUrl !== 'string' || !isSafeExternalHttpsUrl(baseUrl.trim())) {
          return res.status(400).json({
            error: 'Custom provider requires a valid public HTTPS Base URL.',
          });
        }
        endpoint = normalizeChatCompletionsUrl(baseUrl.trim());
      } else {
        endpoint = normalizeChatCompletionsUrl(OPENAI_COMPAT_BASE_URLS[provider]);
      }

      const payloadMessages = cleanSystem
        ? [{ role: 'system', content: cleanSystem }, ...messages]
        : messages;

      const isReasoning = /^(o1|o3|o4|gpt-5|gpt-6)/i.test(cleanModel);
      const sendReq = async (includeTemp) =>
        fetchWithTimeout(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
            ...(provider === 'openrouter' ? { 'X-Title': 'Multi-AI Studio' } : {}),
          },
          body: JSON.stringify({
            model: cleanModel,
            messages: payloadMessages,
            ...(includeTemp ? { temperature } : {}),
          }),
        });

      let upstream = await sendReq(!isReasoning);
      let { data, raw } = await parseJsonSafe(upstream);
      if (upstream.status === 400 && isTemperatureError(data?.error?.message || raw)) {
        upstream = await sendReq(false);
        ({ data, raw } = await parseJsonSafe(upstream));
      }

      if (!upstream.ok) {
        const msg =
          data?.error?.message ||
          data?.detail ||
          `Upstream ${provider} error (${upstream.status}): ${raw.slice(0, 160)}`;
        return res.status(upstream.status).json({ error: msg });
      }

      reply = data?.choices?.[0]?.message?.content ?? '';
      usage = data?.usage;
    } else if (provider === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        cleanModel
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const buildBody = (includeTemp) => {
        const body = {
          contents: messages.map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          })),
        };
        if (includeTemp) body.generationConfig = { temperature };
        if (cleanSystem) {
          body.systemInstruction = { parts: [{ text: cleanSystem }] };
        }
        return body;
      };

      const isNewGemini = /^gemini-(3|4|helium|carbon|neon)/i.test(cleanModel);
      let upstream = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildBody(!isNewGemini)),
      });
      let { data, raw } = await parseJsonSafe(upstream);
      if (upstream.status === 400 && isTemperatureError(data?.error?.message || raw)) {
        upstream = await fetchWithTimeout(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(buildBody(false)),
        });
        ({ data, raw } = await parseJsonSafe(upstream));
      }

      if (!upstream.ok) {
        const msg = data?.error?.message || `Upstream Gemini error (${upstream.status}): ${raw.slice(0, 160)}`;
        return res.status(upstream.status).json({ error: msg });
      }

      const candidate = data?.candidates?.[0];
      const parts = candidate?.content?.parts || [];
      reply = parts
        .filter((p) => !p.thought && typeof p.text === 'string')
        .map((p) => p.text)
        .join('');
      if (!reply && data?.promptFeedback?.blockReason) {
        reply = `*(Blocked by safety filter: ${data.promptFeedback.blockReason})*`;
      } else if (!reply && candidate?.finishReason && candidate.finishReason !== 'STOP') {
        reply = `*(Generation stopped: ${candidate.finishReason})*`;
      }
      usage = data?.usageMetadata;
    } else if (provider === 'anthropic') {
      const endpoint = 'https://api.anthropic.com/v1/messages';
      const buildBody = (includeTemp) => {
        const body = {
          model: cleanModel,
          max_tokens: 4096,
          messages: messages.map((m) => ({ role: m.role, content: m.content })),
        };
        if (includeTemp) body.temperature = temperature;
        if (cleanSystem) body.system = cleanSystem;
        return body;
      };

      const upstream = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(buildBody(false)),
      });

      const { data, raw } = await parseJsonSafe(upstream);
      if (!upstream.ok) {
        const msg =
          data?.error?.message || `Upstream Anthropic error (${upstream.status}): ${raw.slice(0, 160)}`;
        return res.status(upstream.status).json({ error: msg });
      }

      const blocks = Array.isArray(data?.content) ? data.content : [];
      reply = blocks
        .filter((b) => b.type === 'text')
        .map((b) => b.text)
        .join('\n');
      usage = data?.usage;
    } else {
      return res.status(400).json({ error: `Unsupported provider: ${provider}` });
    }

    return res.json({
      reply: reply || '(Empty response)',
      latencyMs: Date.now() - start,
      usage,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return res.status(504).json({ error: 'Upstream AI request timed out after 60 seconds.' });
    }
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  }
});

// ---------------------------------------------------------------------------
// Local Account Auth (Email + Password, scrypt + HttpOnly signed sessions)
// ---------------------------------------------------------------------------
app.get('/api/auth/me', (req, res) => {
  const authInfo = getAuthUserFromRequest(req);
  if (!authInfo) return res.json({ user: null });
  return res.json({ user: authInfo.user });
});

app.post('/api/auth/register', checkRateLimit, (req, res) => {
  const result = registerLocalUser(req.body || {});
  if (result.error) return res.status(result.status || 400).json({ error: result.error });
  setSessionCookie(req, res, result.sessionId);
  return res.status(201).json({ user: result.user });
});

app.post('/api/auth/login', checkRateLimit, (req, res) => {
  const result = loginLocalUser(req.body || {});
  if (result.error) return res.status(result.status || 401).json({ error: result.error });
  setSessionCookie(req, res, result.sessionId);
  return res.json({ user: result.user });
});

app.post('/api/auth/logout', (req, res) => {
  const authInfo = getAuthUserFromRequest(req);
  if (authInfo?.sessionId) {
    revokeAuthSession(authInfo.sessionId);
  }
  clearSessionCookie(req, res);
  return res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Per-User Isolated Chat Sessions (encrypted at rest)
// ---------------------------------------------------------------------------
app.get('/api/sessions', requireAuth, (req, res) => {
  const sessions = listUserChatSessions(req.authUser.id);
  return res.json({ sessions });
});

app.post('/api/sessions', requireAuth, checkRateLimit, (req, res) => {
  const result = upsertUserChatSession(req.authUser.id, req.body || {});
  if (result.error) return res.status(result.status || 400).json({ error: result.error });
  return res.json({ session: result.session });
});

app.delete('/api/sessions/:id', requireAuth, (req, res) => {
  const result = deleteUserChatSession(req.authUser.id, req.params.id);
  if (result.error) return res.status(result.status || 400).json({ error: result.error });
  return res.json({ deleted: true });
});

// ---------------------------------------------------------------------------
// Official OpenAI "Sign in with ChatGPT" (OAuth 2.0 + PKCE + JWKS + Responses API)
// ---------------------------------------------------------------------------
app.get('/api/oauth/chatgpt/status', (req, res) => {
  const authInfo = getAuthUserFromRequest(req);
  if (!authInfo) {
    const publicInfo = getPublicConnectionStatus('__anonymous__', req);
    return res.json({
      ...publicInfo,
      status: 'not_connected',
      hasPlanUsage: false,
      email: null,
      name: null,
      requiresAppAccount: true,
    });
  }
  return res.json({
    ...getPublicConnectionStatus(authInfo.user.id, req),
    requiresAppAccount: false,
  });
});

app.post('/api/oauth/chatgpt/start', requireAuth, checkRateLimit, async (req, res) => {
  try {
    const result = await startChatGPTOAuthFlow(req.authUser.id, req);
    if (result.error) return res.status(result.status || 400).json({ error: result.error });
    return res.json(result);
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to start ChatGPT authorization.',
    });
  }
});

app.get('/api/oauth/chatgpt/callback', async (req, res) => {
  const authInfo = getAuthUserFromRequest(req);
  const result = await handleChatGPTOAuthCallback({
    query: req.query,
    currentUserId: authInfo?.user?.id || null,
    req,
  });
  const redirect = new URL('/', `${req.protocol}://${req.get('host')}`);
  redirect.searchParams.set('chatgpt_oauth', result.status);
  if (result.message) {
    redirect.searchParams.set('chatgpt_msg', String(result.message).slice(0, 180));
  }
  return res.redirect(302, `${redirect.pathname}${redirect.search}`);
});

app.post('/api/oauth/chatgpt/disconnect', requireAuth, (req, res) => {
  const result = disconnectChatGPTAccount(req.authUser.id);
  return res.json(result);
});

app.get('/api/chatgpt/models', requireAuth, checkRateLimit, async (req, res) => {
  const result = await fetchChatGPTAccountModels(req.authUser.id, req);
  if (result.error) {
    return res.status(result.status || 401).json({
      error: result.error,
      connectionStatus: result.connectionStatus,
    });
  }
  return res.json({ models: result.models });
});

app.post('/api/chatgpt/chat', requireAuth, checkRateLimit, async (req, res) => {
  const { model, messages: rawMessages, systemPrompt } = req.body || {};
  const messages = sanitizeAndNormalizeMessages(rawMessages);
  if (messages.length === 0) {
    return res.status(400).json({ error: 'At least one user message is required.' });
  }
  return streamChatGPTResponse({
    userId: req.authUser.id,
    model: typeof model === 'string' && model.trim() ? model.trim() : 'gpt-6.2-sol',
    messages,
    systemPrompt: typeof systemPrompt === 'string' ? systemPrompt : '',
    req,
    res,
  });
});

// Proper JSON 404 for unknown API endpoints (prevents HTML SPA fallback)
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

const distDir = path.join(__dirname, 'dist');

// Long-term immutable cache ONLY for Vite content-hashed assets
app.use(
  '/assets',
  express.static(path.join(distDir, 'assets'), {
    maxAge: '365d',
    immutable: true,
  })
);

// Short cache for other public static files, never cache index.html
app.use(
  express.static(distDir, {
    index: false,
    maxAge: '1h',
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      }
    },
  })
);

app.get('*', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

const server = app.listen(port, host, () => {
  console.log(`Multi-AI listening on http://localhost:${port}`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
