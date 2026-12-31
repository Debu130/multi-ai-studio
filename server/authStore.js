import crypto from 'crypto';
import path from 'path';
import {
  DATA_DIR,
  randomUrlToken,
  readEncryptedStore,
  timingSafeEqualStr,
  writeEncryptedStore,
} from './security.js';

const USERS_FILE = path.join(DATA_DIR, 'users.enc');
const SESSIONS_FILE = path.join(DATA_DIR, 'auth-sessions.enc');
const CHAT_SESSIONS_FILE = path.join(DATA_DIR, 'chat-sessions.enc');

export const SESSION_COOKIE_NAME = 'mai_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function loadUsers() {
  return readEncryptedStore(USERS_FILE, { users: {} });
}

function saveUsers(store) {
  writeEncryptedStore(USERS_FILE, store);
}

function loadAuthSessions() {
  const store = readEncryptedStore(SESSIONS_FILE, { sessions: {} });
  const now = Date.now();
  let pruned = false;
  for (const [id, sess] of Object.entries(store.sessions)) {
    if (!sess || sess.expiresAt <= now) {
      delete store.sessions[id];
      pruned = true;
    }
  }
  if (pruned) writeEncryptedStore(SESSIONS_FILE, store);
  return store;
}

function saveAuthSessions(store) {
  writeEncryptedStore(SESSIONS_FILE, store);
}

function loadChatSessions() {
  return readEncryptedStore(CHAT_SESSIONS_FILE, { sessions: {} });
}

function saveChatSessions(store) {
  writeEncryptedStore(CHAT_SESSIONS_FILE, store);
}

function hashPassword(password, saltHex) {
  return crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64).toString('hex');
}

export function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    provider: user.provider || 'local',
    createdAt: user.createdAt,
  };
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function isSecureRequest(req) {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '');
  return proto.split(',')[0].trim().toLowerCase() === 'https';
}

export function setSessionCookie(req, res, sessionId) {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionId)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isSecureRequest(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req, res) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isSecureRequest(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function createAuthSession(userId) {
  const store = loadAuthSessions();
  const sessionId = randomUrlToken(32);
  const now = Date.now();
  store.sessions[sessionId] = {
    userId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  saveAuthSessions(store);
  return sessionId;
}

export function revokeAuthSession(sessionId) {
  if (!sessionId) return;
  const store = loadAuthSessions();
  if (store.sessions[sessionId]) {
    delete store.sessions[sessionId];
    saveAuthSessions(store);
  }
}

export function getAuthUserFromRequest(req) {
  const cookies = parseCookies(req.headers.cookie);
  const sessionId = cookies[SESSION_COOKIE_NAME];
  if (!sessionId) return null;

  const sessionStore = loadAuthSessions();
  const sess = sessionStore.sessions[sessionId];
  if (!sess || sess.expiresAt <= Date.now()) {
    return null;
  }

  const userStore = loadUsers();
  const user = userStore.users[sess.userId];
  if (!user) return null;
  return { user: sanitizeUser(user), sessionId };
}

export function registerLocalUser({ name, email, password }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(name || '').trim().slice(0, 80);
  const rawPassword = String(password || '');

  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { error: 'Please enter a valid email address.', status: 400 };
  }
  if (rawPassword.length < 8) {
    return { error: 'Password must be at least 8 characters.', status: 400 };
  }

  const store = loadUsers();
  const existing = Object.values(store.users).find((u) => u.email === cleanEmail);
  if (existing) {
    return { error: 'An account with this email already exists. Please sign in.', status: 409 };
  }

  const id = `usr_${crypto.randomBytes(12).toString('hex')}`;
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(rawPassword, salt);
  const now = Date.now();
  const user = {
    id,
    email: cleanEmail,
    name: cleanName || cleanEmail.split('@')[0],
    provider: 'local',
    salt,
    passwordHash,
    createdAt: now,
  };
  store.users[id] = user;
  saveUsers(store);

  const sessionId = createAuthSession(id);
  return { user: sanitizeUser(user), sessionId };
}

export function loginLocalUser({ email, password }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const rawPassword = String(password || '');
  if (!cleanEmail || !rawPassword) {
    return { error: 'Email and password are required.', status: 400 };
  }

  const store = loadUsers();
  const user = Object.values(store.users).find((u) => u.email === cleanEmail);
  if (!user || !user.salt || !user.passwordHash) {
    return { error: 'Invalid email or password.', status: 401 };
  }

  const candidateHash = hashPassword(rawPassword, user.salt);
  if (!timingSafeEqualStr(candidateHash, user.passwordHash)) {
    return { error: 'Invalid email or password.', status: 401 };
  }

  const sessionId = createAuthSession(user.id);
  return { user: sanitizeUser(user), sessionId };
}

// ---------------------------------------------------------------------------
// Per-user isolated chat sessions (encrypted at rest on backend)
// ---------------------------------------------------------------------------

export function listUserChatSessions(userId) {
  const store = loadChatSessions();
  return Object.values(store.sessions)
    .filter((s) => s.ownerId === userId)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function upsertUserChatSession(userId, payload) {
  const store = loadChatSessions();
  const now = Date.now();
  const title = String(payload?.title || 'Parallel AI Session').trim().slice(0, 140) || 'Parallel AI Session';
  const rawPanes = Array.isArray(payload?.panes) ? payload.panes.slice(0, 20) : [];
  if (rawPanes.length === 0) {
    return { error: 'At least one pane is required.', status: 400 };
  }

  const panes = rawPanes.map((p) => ({
    id: String(p?.id || 'pane').slice(0, 64),
    name: String(p?.name || 'AI').slice(0, 64),
    provider: String(p?.provider || 'openai').slice(0, 32),
    model: String(p?.model || '').slice(0, 120),
    ...(p?.baseUrl ? { baseUrl: String(p.baseUrl).slice(0, 300) } : {}),
    messages: Array.isArray(p?.messages)
      ? p.messages.slice(-200).map((m) => ({
          id: String(m?.id || `msg-${now}`).slice(0, 64),
          role: m?.role === 'assistant' ? 'assistant' : 'user',
          content: String(m?.content || '').slice(0, 49000),
          timestamp: Number(m?.timestamp) || now,
          ...(typeof m?.latencyMs === 'number' ? { latencyMs: m.latencyMs } : {}),
          ...(typeof m?.isDemo === 'boolean' ? { isDemo: m.isDemo } : {}),
        }))
      : [],
  }));

  const existingId = typeof payload?.id === 'string' && payload.id.trim() ? payload.id.trim() : null;
  if (existingId && store.sessions[existingId]) {
    if (store.sessions[existingId].ownerId !== userId) {
      return { error: 'Forbidden', status: 403 };
    }
    const updated = {
      ...store.sessions[existingId],
      title,
      updatedAt: now,
      panes,
    };
    store.sessions[existingId] = updated;
    saveChatSessions(store);
    return { session: updated };
  }

  const id = existingId && /^[a-zA-Z0-9_-]{4,64}$/.test(existingId)
    ? existingId
    : `sess_${crypto.randomBytes(10).toString('hex')}`;
  const created = {
    id,
    ownerId: userId,
    title,
    createdAt: now,
    updatedAt: now,
    panes,
  };
  store.sessions[id] = created;
  saveChatSessions(store);
  return { session: created };
}

export function deleteUserChatSession(userId, sessionId) {
  const store = loadChatSessions();
  const existing = store.sessions[sessionId];
  if (!existing) return { error: 'Session not found.', status: 404 };
  if (existing.ownerId !== userId) return { error: 'Forbidden', status: 403 };
  delete store.sessions[sessionId];
  saveChatSessions(store);
  return { deleted: true };
}
