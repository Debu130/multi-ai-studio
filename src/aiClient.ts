import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { ProviderType } from './types';

export interface AIChatRequest {
  provider: ProviderType;
  model: string;
  apiKey: string;
  baseUrl?: string;
  systemPrompt?: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  signal?: AbortSignal;
}

export interface AIChatResponse {
  reply: string;
  latencyMs: number;
}

export const isNativePlatform = (): boolean => Capacitor.isNativePlatform();

const OPENAI_COMPAT_BASE_URLS: Partial<Record<ProviderType, string>> = {
  openai: 'https://api.openai.com/v1',
  groq: 'https://api.groq.com/openai/v1',
  deepseek: 'https://api.deepseek.com',
  xai: 'https://api.x.ai/v1',
  mistral: 'https://api.mistral.ai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
};

function normalizeChatCompletionsUrl(rawBase: string): string {
  const trimmed = rawBase.trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/chat/completions')) return trimmed;
  if (trimmed.endsWith('/v1') || trimmed.includes('api.deepseek.com')) {
    return `${trimmed}/chat/completions`;
  }
  return `${trimmed}/v1/chat/completions`;
}

function normalizeAlternatingMessages(
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
): Array<{ role: 'user' | 'assistant'; content: string }> {
  const cleaned = messages.filter((m) => m.content.trim().length > 0);
  const merged: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const msg of cleaned) {
    if (merged.length === 0 && msg.role === 'assistant') continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.role === msg.role) {
      prev.content = `${prev.content}\n\n${msg.content}`;
    } else {
      merged.push({ role: msg.role, content: msg.content });
    }
  }
  return merged;
}

function isTemperatureError(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes('temperature') ||
    lower.includes('sampling') ||
    lower.includes('unsupported parameter') ||
    lower.includes('unsupported_parameter')
  );
}

function extractPerplexityText(data: Record<string, unknown>): string {
  const choices = data?.choices as Array<{ message?: { content?: string } }> | undefined;
  let text = choices?.[0]?.message?.content || '';
  if (!text && typeof data?.output_text === 'string') {
    text = data.output_text;
  }
  if (!text && Array.isArray(data?.output)) {
    const parts: string[] = [];
    for (const item of data.output as Array<{ content?: Array<{ type?: string; text?: string }> }>) {
      if (Array.isArray(item?.content)) {
        for (const c of item.content) {
          if (typeof c?.text === 'string') parts.push(c.text);
        }
      }
    }
    text = parts.join('\n');
  }
  if (Array.isArray(data?.citations) && data.citations.length > 0) {
    const refs = (data.citations as string[]).map((u, i) => `[${i + 1}] ${u}`).join('\n');
    text = `${text}\n\n**Sources:**\n${refs}`;
  }
  return text;
}

async function sendDirectNative(req: AIChatRequest): Promise<AIChatResponse> {
  const start = Date.now();
  const { provider, model, apiKey, baseUrl, systemPrompt } = req;
  const messages = normalizeAlternatingMessages(req.messages);

  if (!apiKey) {
    throw new Error(`Missing API key for ${provider}. Add your key in API Keys or enable Demo Mode.`);
  }
  if (messages.length === 0) {
    throw new Error('At least one user message is required.');
  }

  if (provider === 'perplexity') {
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    };
    const isLegacySonar = /^sonar/i.test(model.trim());
    const primaryUrl = isLegacySonar
      ? 'https://api.perplexity.ai/chat/completions'
      : 'https://api.perplexity.ai/v1/agent';
    const primaryData = isLegacySonar
      ? {
          model: model.trim(),
          messages: systemPrompt?.trim()
            ? [{ role: 'system', content: systemPrompt.trim() }, ...messages]
            : messages,
        }
      : {
          model: model.trim(),
          input: messages.map((m) => ({ role: m.role, content: m.content })),
          ...(systemPrompt?.trim() ? { instructions: systemPrompt.trim() } : {}),
        };

    const res = await CapacitorHttp.post({
      url: primaryUrl,
      headers,
      data: primaryData,
      readTimeout: 60000,
      connectTimeout: 15000,
    });
    if (res.status < 200 || res.status >= 300) {
      const msg = res.data?.error?.message || res.data?.detail || `Perplexity error (${res.status})`;
      throw new Error(msg);
    }
    return {
      reply: extractPerplexityText(res.data || {}) || '(Empty response)',
      latencyMs: Date.now() - start,
    };
  }

  if (provider in OPENAI_COMPAT_BASE_URLS || provider === 'custom') {
    let endpoint = '';
    if (provider === 'custom') {
      if (!baseUrl || !baseUrl.trim().startsWith('https://')) {
        throw new Error('Custom provider requires a valid HTTPS Base URL.');
      }
      endpoint = normalizeChatCompletionsUrl(baseUrl);
    } else {
      endpoint = normalizeChatCompletionsUrl(OPENAI_COMPAT_BASE_URLS[provider]!);
    }

    const payloadMessages = systemPrompt?.trim()
      ? [{ role: 'system', content: systemPrompt.trim() }, ...messages]
      : messages;

    const doPost = (includeTemp: boolean) =>
      CapacitorHttp.post({
        url: endpoint,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        data: {
          model: model.trim(),
          messages: payloadMessages,
          ...(includeTemp ? { temperature: 0.7 } : {}),
        },
        readTimeout: 60000,
        connectTimeout: 15000,
      });

    let res = await doPost(true);
    if (res.status === 400 && isTemperatureError(JSON.stringify(res.data || ''))) {
      res = await doPost(false);
    }
    if (res.status < 200 || res.status >= 300) {
      const msg =
        res.data?.error?.message || res.data?.detail || `Upstream ${provider} error (${res.status})`;
      throw new Error(msg);
    }

    const reply = res.data?.choices?.[0]?.message?.content ?? '';
    return {
      reply: reply || '(Empty response)',
      latencyMs: Date.now() - start,
    };
  }

  if (provider === 'gemini') {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model.trim()
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const makeBody = (includeTemp: boolean) => {
      const body: Record<string, unknown> = {
        contents: messages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
      };
      if (includeTemp) body.generationConfig = { temperature: 0.7 };
      if (systemPrompt?.trim()) {
        body.systemInstruction = { parts: [{ text: systemPrompt.trim() }] };
      }
      return body;
    };

    let res = await CapacitorHttp.post({
      url: endpoint,
      headers: { 'Content-Type': 'application/json' },
      data: makeBody(true),
      readTimeout: 60000,
      connectTimeout: 15000,
    });
    if (res.status === 400 && isTemperatureError(JSON.stringify(res.data || ''))) {
      res = await CapacitorHttp.post({
        url: endpoint,
        headers: { 'Content-Type': 'application/json' },
        data: makeBody(false),
        readTimeout: 60000,
        connectTimeout: 15000,
      });
    }
    if (res.status < 200 || res.status >= 300) {
      const msg = res.data?.error?.message || `Upstream Gemini error (${res.status})`;
      throw new Error(msg);
    }

    const parts = (res.data?.candidates?.[0]?.content?.parts || []) as Array<{
      text?: string;
      thought?: boolean;
    }>;
    const reply = parts
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join('');
    return {
      reply: reply || '(Empty response)',
      latencyMs: Date.now() - start,
    };
  }

  if (provider === 'anthropic') {
    const makeBody = (includeTemp: boolean) => {
      const body: Record<string, unknown> = {
        model: model.trim(),
        max_tokens: 4096,
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
      };
      if (includeTemp) body.temperature = 0.7;
      if (systemPrompt?.trim()) body.system = systemPrompt.trim();
      return body;
    };

    let res = await CapacitorHttp.post({
      url: 'https://api.anthropic.com/v1/messages',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      data: makeBody(false),
      readTimeout: 60000,
      connectTimeout: 15000,
    });
    if (res.status < 200 || res.status >= 300) {
      const msg = res.data?.error?.message || `Upstream Anthropic error (${res.status})`;
      throw new Error(msg);
    }

    const blocks = Array.isArray(res.data?.content) ? res.data.content : [];
    const reply = blocks
      .filter((b: { type?: string }) => b.type === 'text')
      .map((b: { text?: string }) => b.text || '')
      .join('\n');
    return {
      reply: reply || '(Empty response)',
      latencyMs: Date.now() - start,
    };
  }

  throw new Error(`Unsupported provider: ${provider}`);
}

export async function sendAICommand(req: AIChatRequest): Promise<AIChatResponse> {
  if (isNativePlatform()) {
    return sendDirectNative(req);
  }

  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: req.signal,
    body: JSON.stringify({
      provider: req.provider,
      model: req.model,
      apiKey: req.apiKey,
      baseUrl: req.baseUrl,
      systemPrompt: req.systemPrompt?.trim() || undefined,
      messages: req.messages,
    }),
  });

  const text = await res.text();
  let data: { reply?: string; latencyMs?: number; error?: string } = {};
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(
      res.ok ? 'Received non-JSON response from server.' : `Request failed (${res.status}): ${text.slice(0, 140)}`
    );
  }

  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return {
    reply: data.reply || '(Empty response)',
    latencyMs: data.latencyMs || 0,
  };
}

export async function fetchServerProviders(): Promise<Record<string, boolean>> {
  if (isNativePlatform()) return {};
  try {
    const res = await fetch('/api/providers');
    if (!res.ok) return {};
    const data = await res.json();
    return data?.providers || {};
  } catch {
    return {};
  }
}

export async function fetchProviderModels(
  provider: ProviderType,
  apiKey: string,
  baseUrl?: string
): Promise<string[]> {
  if (!apiKey.trim() || isNativePlatform()) return [];
  try {
    const res = await fetch('/api/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, apiKey: apiKey.trim(), baseUrl }),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.models) ? data.models : [];
  } catch {
    return [];
  }
}
