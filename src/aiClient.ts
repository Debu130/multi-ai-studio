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

async function sendDirectNative(req: AIChatRequest): Promise<AIChatResponse> {
  const start = Date.now();
  const { provider, model, apiKey, baseUrl, systemPrompt, messages } = req;

  if (!apiKey) {
    throw new Error(`Missing API key for ${provider}. Add your key in API Keys or enable Demo Mode.`);
  }

  if (provider === 'openai' || provider === 'perplexity' || provider === 'custom') {
    let endpoint = 'https://api.openai.com/v1/chat/completions';
    if (provider === 'perplexity') {
      endpoint = 'https://api.perplexity.ai/chat/completions';
    } else if (provider === 'custom') {
      if (!baseUrl || !baseUrl.trim().startsWith('https://')) {
        throw new Error('Custom provider requires a valid HTTPS Base URL.');
      }
      const trimmed = baseUrl.trim().replace(/\/+$/, '');
      endpoint = trimmed.endsWith('/chat/completions') ? trimmed : `${trimmed}/chat/completions`;
    }

    const payloadMessages = systemPrompt
      ? [{ role: 'system', content: systemPrompt }, ...messages]
      : messages;

    const res = await CapacitorHttp.post({
      url: endpoint,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      data: {
        model,
        messages: payloadMessages,
        temperature: 0.7,
      },
      readTimeout: 60000,
      connectTimeout: 15000,
    });

    if (res.status < 200 || res.status >= 300) {
      const msg = res.data?.error?.message || res.data?.detail || `Upstream ${provider} error (${res.status})`;
      throw new Error(msg);
    }

    let reply = res.data?.choices?.[0]?.message?.content ?? '';
    if (provider === 'perplexity' && Array.isArray(res.data?.citations) && res.data.citations.length > 0) {
      const refs = res.data.citations.map((u: string, i: number) => `[${i + 1}] ${u}`).join('\n');
      reply = `${reply}\n\n**Sources:**\n${refs}`;
    }

    return {
      reply: reply || '(Empty response)',
      latencyMs: Date.now() - start,
    };
  }

  if (provider === 'gemini') {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const body: Record<string, unknown> = {
      contents: messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      generationConfig: { temperature: 0.7 },
    };
    if (systemPrompt?.trim()) {
      body.systemInstruction = { parts: [{ text: systemPrompt.trim() }] };
    }

    const res = await CapacitorHttp.post({
      url: endpoint,
      headers: { 'Content-Type': 'application/json' },
      data: body,
      readTimeout: 60000,
      connectTimeout: 15000,
    });

    if (res.status < 200 || res.status >= 300) {
      const msg = res.data?.error?.message || `Upstream Gemini error (${res.status})`;
      throw new Error(msg);
    }

    const parts = res.data?.candidates?.[0]?.content?.parts || [];
    const reply = parts.map((p: { text?: string }) => p.text || '').join('');
    return {
      reply: reply || '(Empty response)',
      latencyMs: Date.now() - start,
    };
  }

  if (provider === 'anthropic') {
    const body: Record<string, unknown> = {
      model,
      max_tokens: 4096,
      temperature: 0.7,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
    };
    if (systemPrompt?.trim()) {
      body.system = systemPrompt.trim();
    }

    const res = await CapacitorHttp.post({
      url: 'https://api.anthropic.com/v1/messages',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      data: body,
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
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return {
    reply: data.reply,
    latencyMs: data.latencyMs,
  };
}
