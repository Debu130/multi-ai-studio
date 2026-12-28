import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Simple sliding-window rate limiter for /api/chat (60 req/min per IP)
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

const ENV_KEY_MAP = {
  openai: 'OPENAI_API_KEY',
  gemini: 'GEMINI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
  perplexity: 'PERPLEXITY_API_KEY',
};

function isSafeExternalHttpsUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function sanitizeMessages(messages) {
  if (!Array.isArray(messages)) return [];
  return messages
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

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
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

    const messages = sanitizeMessages(rawMessages);
    if (messages.length === 0) {
      return res.status(400).json({ error: 'At least one message is required.' });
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

    let reply = '';
    let usage = undefined;

    if (provider === 'openai' || provider === 'perplexity' || provider === 'custom') {
      let endpoint = 'https://api.openai.com/v1/chat/completions';
      if (provider === 'perplexity') {
        endpoint = 'https://api.perplexity.ai/chat/completions';
      } else if (provider === 'custom') {
        if (!baseUrl || typeof baseUrl !== 'string' || !isSafeExternalHttpsUrl(baseUrl.trim())) {
          return res.status(400).json({
            error: 'Custom provider requires a valid public HTTPS Base URL.',
          });
        }
        const trimmed = baseUrl.trim().replace(/\/+$/, '');
        endpoint = trimmed.endsWith('/chat/completions') ? trimmed : `${trimmed}/chat/completions`;
      }

      const payloadMessages = systemPrompt
        ? [{ role: 'system', content: String(systemPrompt).slice(0, 8000) }, ...messages]
        : messages;

      const upstream = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: model.trim(),
          messages: payloadMessages,
          temperature,
        }),
      });

      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        const msg =
          data?.error?.message || data?.detail || `Upstream ${provider} error (${upstream.status})`;
        return res.status(upstream.status).json({ error: msg });
      }

      reply = data?.choices?.[0]?.message?.content ?? '';
      if (provider === 'perplexity' && Array.isArray(data?.citations) && data.citations.length > 0) {
        const refs = data.citations.map((url, idx) => `[${idx + 1}] ${url}`).join('\n');
        reply = `${reply}\n\n**Sources:**\n${refs}`;
      }
      usage = data?.usage;
    } else if (provider === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model.trim()
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const contents = messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

      const body = {
        contents,
        generationConfig: { temperature },
      };
      if (systemPrompt && String(systemPrompt).trim()) {
        body.systemInstruction = {
          parts: [{ text: String(systemPrompt).trim().slice(0, 8000) }],
        };
      }

      const upstream = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        const msg = data?.error?.message || `Upstream Gemini error (${upstream.status})`;
        return res.status(upstream.status).json({ error: msg });
      }

      const parts = data?.candidates?.[0]?.content?.parts || [];
      reply = parts.map((p) => p.text || '').join('');
      usage = data?.usageMetadata;
    } else if (provider === 'anthropic') {
      const endpoint = 'https://api.anthropic.com/v1/messages';
      const body = {
        model: model.trim(),
        max_tokens: 4096,
        temperature,
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
      };
      if (systemPrompt && String(systemPrompt).trim()) {
        body.system = String(systemPrompt).trim().slice(0, 8000);
      }

      const upstream = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(body),
      });

      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        const msg = data?.error?.message || `Upstream Anthropic error (${upstream.status})`;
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

const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir, { maxAge: '1d' }));

app.get('*', (_req, res) => {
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
