import {
  ChatGPTConnectionInfo,
  ChatGPTModelOption,
  ChatSession,
  LocalAuthUser,
} from './types';

async function parseJson<T>(res: Response): Promise<T & { error?: string }> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T & { error?: string };
  } catch {
    throw new Error(
      res.ok ? 'Server returned invalid JSON.' : `Request failed (${res.status}).`
    );
  }
}

// ---------------------------------------------------------------------------
// Local Account Auth (Email + Password, HttpOnly session cookie)
// ---------------------------------------------------------------------------

export async function fetchCurrentAccount(): Promise<LocalAuthUser | null> {
  try {
    const res = await fetch('/api/auth/me', { credentials: 'include' });
    if (!res.ok) return null;
    const data = await parseJson<{ user: LocalAuthUser | null }>(res);
    return data.user ?? null;
  } catch {
    return null;
  }
}

export async function registerAccount(payload: {
  name: string;
  email: string;
  password: string;
}): Promise<LocalAuthUser> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{ user?: LocalAuthUser }>(res);
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Could not create account.');
  }
  return data.user;
}

export async function loginAccount(payload: {
  email: string;
  password: string;
}): Promise<LocalAuthUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{ user?: LocalAuthUser }>(res);
  if (!res.ok || !data.user) {
    throw new Error(data.error || 'Sign in failed.');
  }
  return data.user;
}

export async function logoutAccount(): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
  }).catch(() => {});
}

// ---------------------------------------------------------------------------
// Per-User Isolated Server Sessions
// ---------------------------------------------------------------------------

export async function fetchServerSessions(): Promise<ChatSession[]> {
  const res = await fetch('/api/sessions', { credentials: 'include' });
  const data = await parseJson<{ sessions?: ChatSession[] }>(res);
  if (!res.ok) throw new Error(data.error || 'Failed to load saved sessions.');
  return Array.isArray(data.sessions) ? data.sessions : [];
}

export async function saveServerSession(
  payload: Omit<ChatSession, 'ownerId' | 'createdAt' | 'updatedAt' | 'id'> & {
    id?: string | null;
  }
): Promise<ChatSession> {
  const res = await fetch('/api/sessions', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJson<{ session?: ChatSession }>(res);
  if (!res.ok || !data.session) {
    throw new Error(data.error || 'Failed to save session.');
  }
  return data.session;
}

export async function deleteServerSession(sessionId: string): Promise<void> {
  const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  const data = await parseJson<{ deleted?: boolean }>(res);
  if (!res.ok) throw new Error(data.error || 'Failed to delete session.');
}

// ---------------------------------------------------------------------------
// Official OpenAI "Sign in with ChatGPT" (OAuth 2.0 + PKCE + Responses API)
// ---------------------------------------------------------------------------

export async function fetchChatGPTStatus(): Promise<ChatGPTConnectionInfo> {
  const res = await fetch('/api/oauth/chatgpt/status', { credentials: 'include' });
  if (!res.ok) {
    return {
      status: 'not_connected',
      hasPlanUsage: false,
      mode: 'oss_dynamic',
      canStartOfficialOAuth: false,
      configurationIssue: 'Backend OAuth service is unavailable in this environment.',
      redirectUri: '',
      approvalRequired: false,
      email: null,
      name: null,
      expiresAt: null,
      scopes: [],
      lastError: null,
    };
  }
  return parseJson<ChatGPTConnectionInfo>(res);
}

export async function beginChatGPTOAuth(): Promise<{
  authorizationUrl: string;
  mode: string;
  redirectUri: string;
}> {
  const res = await fetch('/api/oauth/chatgpt/start', {
    method: 'POST',
    credentials: 'include',
  });
  const data = await parseJson<{
    authorizationUrl?: string;
    mode?: string;
    redirectUri?: string;
  }>(res);
  if (!res.ok || !data.authorizationUrl) {
    throw new Error(data.error || 'Could not start Sign in with ChatGPT.');
  }
  return {
    authorizationUrl: data.authorizationUrl,
    mode: data.mode || 'oss_dynamic',
    redirectUri: data.redirectUri || '',
  };
}

export async function disconnectChatGPT(): Promise<void> {
  const res = await fetch('/api/oauth/chatgpt/disconnect', {
    method: 'POST',
    credentials: 'include',
  });
  if (!res.ok) {
    const data = await parseJson<Record<string, unknown>>(res);
    throw new Error(data.error || 'Failed to disconnect ChatGPT.');
  }
}

export async function fetchChatGPTModels(): Promise<ChatGPTModelOption[]> {
  const res = await fetch('/api/chatgpt/models', { credentials: 'include' });
  const data = await parseJson<{ models?: ChatGPTModelOption[] }>(res);
  if (!res.ok) {
    throw new Error(data.error || 'Failed to fetch ChatGPT account models.');
  }
  return Array.isArray(data.models) ? data.models : [];
}

/**
 * Streams real ChatGPT Responses API output via SSE from our backend proxy.
 * Never exposes OAuth tokens to frontend code.
 */
export async function streamChatGPTChat(params: {
  model: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  systemPrompt?: string;
  signal?: AbortSignal;
  onDelta: (accumulatedText: string) => void;
}): Promise<{ reply: string; latencyMs: number }> {
  const start = Date.now();
  const res = await fetch('/api/chatgpt/chat', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    signal: params.signal,
    body: JSON.stringify({
      model: params.model,
      messages: params.messages,
      systemPrompt: params.systemPrompt?.trim() || undefined,
    }),
  });

  if (!res.ok) {
    const errData = await parseJson<{ error?: string }>(res).catch(() => ({
      error: `ChatGPT request failed (${res.status}).`,
    }));
    throw new Error(errData.error || `ChatGPT request failed (${res.status}).`);
  }

  if (!res.body) {
    throw new Error('Streaming response body unavailable.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let accumulated = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split(/\r?\n\r?\n/);
    buffer = chunks.pop() || '';

    for (const chunk of chunks) {
      for (const line of chunk.split(/\r?\n/)) {
        if (!line.startsWith('data:')) continue;
        const raw = line.slice(5).trim();
        if (!raw) continue;
        try {
          const evt = JSON.parse(raw) as {
            type: 'delta' | 'done' | 'error';
            text?: string;
            error?: string;
          };
          if (evt.type === 'delta' && typeof evt.text === 'string') {
            accumulated += evt.text;
            params.onDelta(accumulated);
          } else if (evt.type === 'error') {
            throw new Error(evt.error || 'ChatGPT stream error.');
          }
        } catch (err) {
          if (err instanceof Error && err.message !== 'Unexpected end of JSON input') {
            if (!(err instanceof SyntaxError)) throw err;
          }
        }
      }
    }
  }

  return {
    reply: accumulated || '(Empty response)',
    latencyMs: Date.now() - start,
  };
}
