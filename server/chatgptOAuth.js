import crypto from 'crypto';
import path from 'path';
import {
  DATA_DIR,
  isValidHttpsRedirectUri,
  isValidLoopbackRedirectUri,
  randomUrlToken,
  readEncryptedStore,
  sha256Base64Url,
  timingSafeEqualStr,
  writeEncryptedStore,
} from './security.js';

const CONNECTIONS_FILE = path.join(DATA_DIR, 'chatgpt-connections.enc');
const PENDING_TX_FILE = path.join(DATA_DIR, 'chatgpt-pending-oauth.enc');
const META_FILE = path.join(DATA_DIR, 'chatgpt-host-meta.enc');

// Official OpenAI Sign in with ChatGPT defaults (refreshed dynamically from OIDC discovery)
const DEFAULT_ISSUER = 'https://auth.openai.com';
const DEFAULT_DISCOVERY_URL = `${DEFAULT_ISSUER}/.well-known/openid-configuration`;
const DEFAULT_AUTH_ENDPOINT = 'https://auth.openai.com/api/accounts/authorize';
const DEFAULT_TOKEN_ENDPOINT = 'https://auth.openai.com/api/accounts/oauth/token';
const DEFAULT_JWKS_URI = 'https://auth.openai.com/.well-known/jwks.json';
const OPENAI_API_RESOURCE = 'https://api.openai.com/v1';

// Official scopes per https://developers.openai.com/siwc/token-sharing-open-source/sign-in
const IDENTITY_SCOPES = ['openid', 'profile', 'email'];
const PLAN_USAGE_SCOPES = ['offline_access', 'resource.invoke', 'chatgpt.tokens.use.direct'];
const ALL_SCOPES = [...IDENTITY_SCOPES, ...PLAN_USAGE_SCOPES].join(' ');
const REQUIRED_PLAN_SCOPE = 'chatgpt.tokens.use.direct';

const PENDING_TX_TTL_MS = 10 * 60 * 1000; // 10 min per official OpenAI recommendation

// In-memory caches
let discoveryCache = { value: null, fetchedAt: 0 };
let jwksCache = { keys: [], fetchedAt: 0 };

function loadConnections() {
  return readEncryptedStore(CONNECTIONS_FILE, { connections: {} });
}

function saveConnections(store) {
  writeEncryptedStore(CONNECTIONS_FILE, store);
}

function loadPendingTransactions() {
  const store = readEncryptedStore(PENDING_TX_FILE, { tx: {} });
  const now = Date.now();
  let pruned = false;
  for (const [k, tx] of Object.entries(store.tx)) {
    if (!tx || tx.expiresAt <= now) {
      delete store.tx[k];
      pruned = true;
    }
  }
  if (pruned) writeEncryptedStore(PENDING_TX_FILE, store);
  return store;
}

function savePendingTransactions(store) {
  writeEncryptedStore(PENDING_TX_FILE, store);
}

function getOrCreateHostId() {
  const meta = readEncryptedStore(META_FILE, {});
  if (meta.extAgentHostId && /^urn:uuid:/i.test(meta.extAgentHostId)) {
    return meta.extAgentHostId;
  }
  const id = `urn:uuid:${crypto.randomUUID()}`;
  writeEncryptedStore(META_FILE, { ...meta, extAgentHostId: id });
  return id;
}

export function getOAuthConfiguration(req) {
  const envClientId = (process.env.OPENAI_CLIENT_ID || '').trim();
  const envClientSecret = (process.env.OPENAI_CLIENT_SECRET || '').trim();
  const envRedirectUri = (process.env.OPENAI_REDIRECT_URI || '').trim();
  const mode = envClientId ? 'commercial_oauth' : 'oss_dynamic';

  // Determine callback URI safely
  const host = String(req?.headers?.host || `127.0.0.1:${process.env.PORT || 8080}`).trim();
  const protoHeader = String(req?.headers?.['x-forwarded-proto'] || req?.protocol || 'http');
  const proto = protoHeader.split(',')[0].trim().toLowerCase() === 'https' ? 'https' : 'http';
  const defaultRedirect = `${proto}://${host}/api/oauth/chatgpt/callback`;
  const redirectUri = envRedirectUri || defaultRedirect;

  const isLoopback = isValidLoopbackRedirectUri(redirectUri);
  const isHttps = isValidHttpsRedirectUri(redirectUri);

  // Per OpenAI docs:
  // - OSS dynamic registration requires loopback redirect URI (http://127.0.0.1 or http://localhost).
  // - Commercial web deployments require an approved oaiapp_ client ID + exact registered HTTPS callback URI.
  const canStartOfficialOAuth =
    mode === 'commercial_oauth'
      ? Boolean(envClientId && (isHttps || isLoopback))
      : isLoopback;

  const configurationIssue = canStartOfficialOAuth
    ? null
    : mode === 'oss_dynamic'
    ? 'OpenAI open-source Sign in with ChatGPT dynamic registration requires a loopback redirect URI (http://127.0.0.1:<port> or http://localhost:<port>). For public/hosted HTTPS deployments, configure an OpenAI-approved OPENAI_CLIENT_ID, OPENAI_CLIENT_SECRET, and OPENAI_REDIRECT_URI.'
    : 'Invalid OPENAI_REDIRECT_URI. Must be a valid HTTPS URL (or loopback for local dev).';

  return {
    mode,
    clientId: envClientId || 'dynamic_agent_client',
    hasClientSecret: Boolean(envClientSecret),
    clientSecret: envClientSecret,
    redirectUri,
    canStartOfficialOAuth,
    configurationIssue,
    requestedScopes: ALL_SCOPES,
    resource: OPENAI_API_RESOURCE,
  };
}

export async function getOidcDiscovery() {
  const now = Date.now();
  if (discoveryCache.value && now - discoveryCache.fetchedAt < 60 * 60 * 1000) {
    return discoveryCache.value;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(DEFAULT_DISCOVERY_URL, { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const json = await res.json();
      if (json.issuer && json.authorization_endpoint && json.token_endpoint && json.jwks_uri) {
        discoveryCache = {
          value: {
            issuer: json.issuer,
            authorization_endpoint: json.authorization_endpoint,
            token_endpoint: json.token_endpoint,
            jwks_uri: json.jwks_uri,
          },
          fetchedAt: now,
        };
        return discoveryCache.value;
      }
    }
  } catch {
    // Fallback to official documented production endpoints
  }
  return {
    issuer: DEFAULT_ISSUER,
    authorization_endpoint: DEFAULT_AUTH_ENDPOINT,
    token_endpoint: DEFAULT_TOKEN_ENDPOINT,
    jwks_uri: DEFAULT_JWKS_URI,
  };
}

async function fetchJwksKeys(jwksUri, forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && jwksCache.keys.length > 0 && now - jwksCache.fetchedAt < 60 * 60 * 1000) {
    return jwksCache.keys;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(jwksUri, { signal: controller.signal });
    if (!res.ok) throw new Error(`Failed to fetch OpenAI JWKS (${res.status})`);
    const data = await res.json();
    const keys = Array.isArray(data?.keys) ? data.keys : [];
    jwksCache = { keys, fetchedAt: now };
    return keys;
  } finally {
    clearTimeout(timer);
  }
}

function decodeJwtPart(b64url) {
  return JSON.parse(Buffer.from(b64url, 'base64url').toString('utf8'));
}

/**
 * Cryptographically verifies OpenAI ID token using JWKS RS256/ES256 signature,
 * issuer, audience (must equal issued client_id), exp, and nonce.
 */
export async function verifyOpenAiIdToken(idToken, { expectedIssuer, expectedClientId, expectedNonce, jwksUri }) {
  if (!idToken || typeof idToken !== 'string') {
    throw new Error('Missing ID token in token response.');
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed ID token.');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeJwtPart(headerB64);
  const payload = decodeJwtPart(payloadB64);

  if (header.alg !== 'RS256' && header.alg !== 'ES256') {
    throw new Error(`Unsupported ID token signing algorithm: ${header.alg}`);
  }

  let keys = await fetchJwksKeys(jwksUri, false);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await fetchJwksKeys(jwksUri, true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) {
    throw new Error('Unable to match OpenAI signing key (kid) in JWKS.');
  }

  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'ascii');
  const signature = Buffer.from(signatureB64, 'base64url');
  const verified =
    header.alg === 'RS256'
      ? crypto.verify('RSA-SHA256', signingInput, publicKey, signature)
      : crypto.verify('sha256', signingInput, { key: publicKey, dsaEncoding: 'ieee-p1363' }, signature);

  if (!verified) {
    throw new Error('ID token signature verification failed.');
  }

  if (payload.iss !== expectedIssuer) {
    throw new Error(`Invalid ID token issuer: ${payload.iss}`);
  }

  const aud = payload.aud;
  const audMatches = Array.isArray(aud) ? aud.includes(expectedClientId) : aud === expectedClientId;
  if (!audMatches) {
    throw new Error('ID token audience does not match issued client_id.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - 30) {
    throw new Error('ID token has expired.');
  }

  if (expectedNonce && !timingSafeEqualStr(payload.nonce, expectedNonce)) {
    throw new Error('ID token nonce mismatch.');
  }

  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('ID token is missing subject (sub).');
  }

  return payload;
}

/**
 * Returns ONLY sanitized non-secret metadata safe for the frontend.
 * NEVER includes access_token, refresh_token, id_token, or client_secret.
 */
export function getPublicConnectionStatus(userId, req) {
  const cfg = getOAuthConfiguration(req);
  const store = loadConnections();
  const record = store.connections[userId];

  if (!record) {
    return {
      status: 'not_connected',
      hasPlanUsage: false,
      mode: cfg.mode,
      canStartOfficialOAuth: cfg.canStartOfficialOAuth,
      configurationIssue: cfg.configurationIssue,
      redirectUri: cfg.redirectUri,
      approvalRequired: cfg.mode === 'commercial_oauth' && !cfg.hasClientSecret,
      email: null,
      name: null,
      expiresAt: null,
      scopes: [],
      lastError: null,
    };
  }

  let effectiveStatus = record.status || 'not_connected';
  if (effectiveStatus === 'connected' && record.expiresAt && record.expiresAt <= Date.now()) {
    effectiveStatus = record.hasRefreshToken ? 'connected' : 'expired';
  }

  return {
    status: effectiveStatus,
    hasPlanUsage: Boolean(record.hasPlanUsage),
    mode: cfg.mode,
    canStartOfficialOAuth: cfg.canStartOfficialOAuth,
    configurationIssue: cfg.configurationIssue,
    redirectUri: cfg.redirectUri,
    approvalRequired: cfg.mode === 'commercial_oauth' && !cfg.hasClientSecret,
    email: record.email || null,
    name: record.name || null,
    clientIdIssued: record.clientId && record.clientId !== 'dynamic_agent_client' ? true : false,
    expiresAt: record.expiresAt || null,
    scopes: Array.isArray(record.scopes) ? record.scopes : [],
    lastError: record.lastError || null,
    updatedAt: record.updatedAt || null,
  };
}

export async function startChatGPTOAuthFlow(userId, req) {
  const cfg = getOAuthConfiguration(req);
  if (!cfg.canStartOfficialOAuth) {
    return {
      error: cfg.configurationIssue || 'Official ChatGPT OAuth is not configured for this environment.',
      status: 400,
    };
  }

  const discovery = await getOidcDiscovery();
  const existing = loadConnections().connections[userId];
  const reuseClientId =
    cfg.mode === 'oss_dynamic' &&
    existing?.clientId &&
    existing.clientId !== 'dynamic_agent_client'
      ? existing.clientId
      : cfg.clientId;

  const isNewRegistration = reuseClientId === 'dynamic_agent_client';
  const state = randomUrlToken(32);
  const nonce = randomUrlToken(32);
  const codeVerifier = randomUrlToken(64);
  const codeChallenge = sha256Base64Url(codeVerifier);
  const extAgentHostId = getOrCreateHostId();

  const txStore = loadPendingTransactions();
  txStore.tx[state] = {
    userId,
    state,
    nonce,
    codeVerifier,
    codeChallenge,
    redirectUri: cfg.redirectUri,
    resource: cfg.resource,
    clientId: reuseClientId,
    isNewRegistration,
    issuer: discovery.issuer,
    tokenEndpoint: discovery.token_endpoint,
    jwksUri: discovery.jwks_uri,
    extAgentHostId,
    createdAt: Date.now(),
    expiresAt: Date.now() + PENDING_TX_TTL_MS,
  };
  savePendingTransactions(txStore);

  // Mark user connection state as connecting
  const connStore = loadConnections();
  connStore.connections[userId] = {
    ...(connStore.connections[userId] || {}),
    status: 'connecting',
    hasPlanUsage: Boolean(connStore.connections[userId]?.hasPlanUsage),
    lastError: null,
    updatedAt: Date.now(),
  };
  saveConnections(connStore);

  const authUrl = new URL(discovery.authorization_endpoint);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', reuseClientId);
  authUrl.searchParams.set('redirect_uri', cfg.redirectUri);
  authUrl.searchParams.set('scope', cfg.requestedScopes);
  authUrl.searchParams.set('resource', cfg.resource);
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('nonce', nonce);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('code_challenge', codeChallenge);

  if (isNewRegistration) {
    authUrl.searchParams.set('ext_agent_host_id', extAgentHostId);
    authUrl.searchParams.set('ext_agent_name', 'Multi-AI Studio');
  } else if (existing?.idToken) {
    authUrl.searchParams.set('id_token_hint', existing.idToken);
  }

  return {
    authorizationUrl: authUrl.toString(),
    state,
    mode: cfg.mode,
    redirectUri: cfg.redirectUri,
  };
}

export async function handleChatGPTOAuthCallback({ query, currentUserId, req }) {
  const { code, state, error, error_description: errorDescription, client_id: callbackClientId } =
    query || {};

  if (!state || typeof state !== 'string') {
    return { status: 'connection_failed', message: 'Missing OAuth state parameter.' };
  }

  // Atomic one-time consumption of pending transaction
  const txStore = loadPendingTransactions();
  const tx = txStore.tx[state];
  if (!tx) {
    return { status: 'connection_failed', message: 'OAuth session expired or invalid state.' };
  }
  delete txStore.tx[state];
  savePendingTransactions(txStore);

  if (currentUserId && tx.userId !== currentUserId) {
    return { status: 'connection_failed', message: 'OAuth session does not match the signed-in user.' };
  }

  const connStore = loadConnections();
  const fail = (status, message) => {
    connStore.connections[tx.userId] = {
      ...(connStore.connections[tx.userId] || {}),
      status,
      hasPlanUsage: false,
      lastError: message,
      updatedAt: Date.now(),
    };
    saveConnections(connStore);
    return { status, message };
  };

  if (error) {
    const desc = String(errorDescription || error);
    if (error === 'access_denied') {
      return fail(
        'authorization_required',
        'ChatGPT authorization was declined. Please approve access when prompted to connect.'
      );
    }
    return fail('connection_failed', `OpenAI authorization error: ${desc}`);
  }

  if (!code || typeof code !== 'string') {
    return fail('connection_failed', 'Missing authorization code from OpenAI.');
  }

  // Resolve issued client ID per OpenAI OSS dynamic registration rules
  let issuedClientId = tx.clientId;
  if (tx.isNewRegistration) {
    if (!callbackClientId || typeof callbackClientId !== 'string' || callbackClientId === 'dynamic_agent_client') {
      return fail(
        'connection_failed',
        'Registration incomplete: OpenAI callback did not return an issued client_id.'
      );
    }
    issuedClientId = callbackClientId.trim();
  } else if (callbackClientId && callbackClientId !== tx.clientId) {
    return fail(
      'connection_failed',
      'Callback client_id did not match the registered connection. Rejected for security.'
    );
  }

  const cfg = getOAuthConfiguration(req);
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: issuedClientId,
    code,
    code_verifier: tx.codeVerifier,
    redirect_uri: tx.redirectUri,
    resource: tx.resource,
  });

  if (cfg.mode === 'commercial_oauth' && cfg.clientSecret) {
    body.set('client_secret', cfg.clientSecret);
  }

  let tokenData;
  try {
    const res = await fetch(tx.tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const text = await res.text();
    try {
      tokenData = JSON.parse(text);
    } catch {
      tokenData = null;
    }
    if (!res.ok || !tokenData?.access_token) {
      const msg =
        tokenData?.error_description ||
        tokenData?.error ||
        `Token exchange failed (HTTP ${res.status}).`;
      return fail('connection_failed', msg);
    }
  } catch (err) {
    return fail('connection_failed', err instanceof Error ? err.message : 'Token exchange network error.');
  }

  // Cryptographically verify OpenAI ID token against JWKS
  let idClaims;
  try {
    idClaims = await verifyOpenAiIdToken(tokenData.id_token, {
      expectedIssuer: tx.issuer,
      expectedClientId: issuedClientId,
      expectedNonce: tx.nonce,
      jwksUri: tx.jwksUri,
    });
  } catch (err) {
    return fail(
      'connection_failed',
      err instanceof Error ? `ID token verification failed: ${err.message}` : 'ID token verification failed.'
    );
  }

  const existingRecord = connStore.connections[tx.userId];
  if (
    !tx.isNewRegistration &&
    existingRecord?.subject &&
    existingRecord.subject !== idClaims.sub
  ) {
    return fail(
      'connection_failed',
      'Signed-in ChatGPT account did not match the existing linked account.'
    );
  }

  const grantedScopes = String(tokenData.scope || '')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const hasPlanUsage = grantedScopes.includes(REQUIRED_PLAN_SCOPE);

  const expiresInSec = Number(tokenData.expires_in) || 3600;
  const now = Date.now();

  connStore.connections[tx.userId] = {
    status: hasPlanUsage ? 'connected' : 'authorization_required',
    hasPlanUsage,
    issuer: tx.issuer,
    subject: idClaims.sub,
    email: idClaims.email || null,
    name: idClaims.name || null,
    clientId: issuedClientId,
    extAgentHostId: tx.extAgentHostId,
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || existingRecord?.refreshToken || null,
    hasRefreshToken: Boolean(tokenData.refresh_token || existingRecord?.refreshToken),
    idToken: tokenData.id_token,
    tokenType: tokenData.token_type || 'Bearer',
    scopes: grantedScopes,
    expiresAt: now + expiresInSec * 1000,
    lastError: hasPlanUsage
      ? null
      : 'Signed in, but ChatGPT plan usage scope (chatgpt.tokens.use.direct) was not granted.',
    savedAt: new Date(now).toISOString(),
    updatedAt: now,
  };
  saveConnections(connStore);

  return {
    status: hasPlanUsage ? 'connected' : 'authorization_required',
    hasPlanUsage,
    email: idClaims.email || null,
    message: hasPlanUsage
      ? 'ChatGPT account connected with plan usage enabled.'
      : 'Signed in with ChatGPT, but plan usage permission was not granted.',
  };
}

export function disconnectChatGPTAccount(userId) {
  const connStore = loadConnections();
  if (connStore.connections[userId]) {
    connStore.connections[userId] = {
      status: 'disconnected',
      hasPlanUsage: false,
      email: null,
      name: null,
      scopes: [],
      expiresAt: null,
      hasRefreshToken: false,
      lastError: null,
      updatedAt: Date.now(),
    };
    saveConnections(connStore);
  }
  return { status: 'disconnected' };
}

/**
 * Retrieves a valid access token for the user, refreshing automatically when within 60s of expiry.
 * Never silently falls back to an API key.
 */
export async function getValidChatGPTAccessToken(userId, req) {
  const connStore = loadConnections();
  const record = connStore.connections[userId];
  if (!record || !record.accessToken) {
    return {
      error: 'ChatGPT account is not connected. Click "Connect ChatGPT" first.',
      status: 401,
      connectionStatus: record?.status || 'not_connected',
    };
  }
  if (!record.hasPlanUsage) {
    return {
      error: 'ChatGPT plan usage permission (chatgpt.tokens.use.direct) is required. Please reconnect and approve access.',
      status: 403,
      connectionStatus: 'authorization_required',
    };
  }

  const now = Date.now();
  if (record.expiresAt && record.expiresAt - now > 60_000) {
    return { accessToken: record.accessToken, record };
  }

  if (!record.refreshToken) {
    record.status = 'expired';
    record.lastError = 'ChatGPT session expired. Please reconnect your account.';
    record.updatedAt = now;
    saveConnections(connStore);
    return {
      error: 'ChatGPT authorization expired. Please reconnect your account.',
      status: 401,
      connectionStatus: 'expired',
    };
  }

  // Attempt official refresh_token grant
  try {
    const discovery = await getOidcDiscovery();
    const cfg = getOAuthConfiguration(req);
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: record.clientId,
      refresh_token: record.refreshToken,
      resource: OPENAI_API_RESOURCE,
    });
    if (cfg.mode === 'commercial_oauth' && cfg.clientSecret) {
      body.set('client_secret', cfg.clientSecret);
    }

    const res = await fetch(discovery.token_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }

    if (!res.ok || !data?.access_token) {
      record.status = 'expired';
      record.lastError =
        data?.error_description || data?.error || 'Token refresh failed. Please reconnect ChatGPT.';
      record.updatedAt = Date.now();
      saveConnections(connStore);
      return {
        error: 'ChatGPT authorization expired. Please reconnect your account.',
        status: 401,
        connectionStatus: 'expired',
      };
    }

    const grantedScopes = data.scope
      ? String(data.scope).split(/\s+/).filter(Boolean)
      : record.scopes;
    const hasPlanUsage = grantedScopes.includes(REQUIRED_PLAN_SCOPE);

    record.accessToken = data.access_token;
    if (data.refresh_token) record.refreshToken = data.refresh_token;
    record.hasRefreshToken = Boolean(record.refreshToken);
    if (data.id_token) record.idToken = data.id_token;
    record.scopes = grantedScopes;
    record.hasPlanUsage = hasPlanUsage;
    record.expiresAt = Date.now() + (Number(data.expires_in) || 3600) * 1000;
    record.status = hasPlanUsage ? 'connected' : 'authorization_required';
    record.lastError = hasPlanUsage ? null : 'Plan usage scope was revoked. Please re-authorize.';
    record.updatedAt = Date.now();
    saveConnections(connStore);

    if (!hasPlanUsage) {
      return {
        error: 'ChatGPT plan usage scope is no longer active. Please re-authorize.',
        status: 403,
        connectionStatus: 'authorization_required',
      };
    }

    return { accessToken: record.accessToken, record };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Unable to refresh ChatGPT token.',
      status: 502,
      connectionStatus: 'expired',
    };
  }
}

/**
 * Fetches account-specific displayable models from official GET https://api.openai.com/v1/models
 */
export async function fetchChatGPTAccountModels(userId, req) {
  const tokenResult = await getValidChatGPTAccessToken(userId, req);
  if (tokenResult.error) return tokenResult;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(`${OPENAI_API_RESOURCE}/models`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${tokenResult.accessToken}` },
      signal: controller.signal,
    });
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }

    if (!res.ok) {
      const msg = data?.error?.message || `Failed to list ChatGPT models (${res.status})`;
      return { error: msg, status: res.status };
    }

    // Per official SIWC docs: filter .models[] where visibility == "list"
    const rawList = Array.isArray(data?.models)
      ? data.models.filter((m) => m?.visibility === 'list').map((m) => ({
          slug: String(m.slug || ''),
          displayName: String(m.display_name || m.slug || ''),
        }))
      : Array.isArray(data?.data)
      ? data.data.map((m) => ({
          slug: String(m.id || ''),
          displayName: String(m.id || ''),
        }))
      : [];

    return { models: rawList.filter((m) => m.slug) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Calls official POST https://api.openai.com/v1/responses with store: false, stream: true.
 * Omits all unsupported fields (temperature, top_p, max_output_tokens, previous_response_id, etc.)
 * and uses `instructions` instead of explicit `{role: "system"}` messages.
 */
export async function streamChatGPTResponse({ userId, model, messages, systemPrompt, req, res }) {
  const tokenResult = await getValidChatGPTAccessToken(userId, req);
  if (tokenResult.error) {
    return res.status(tokenResult.status || 401).json({
      error: tokenResult.error,
      connectionStatus: tokenResult.connectionStatus,
    });
  }

  const input = messages.map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: m.content,
  }));

  const payload = {
    model: String(model || 'gpt-6.2-sol').trim(),
    input,
    store: false,
    stream: true,
    ...(systemPrompt && systemPrompt.trim() ? { instructions: systemPrompt.trim().slice(0, 8000) } : {}),
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);
  req.on('close', () => {
    controller.abort();
  });

  try {
    const upstream = await fetch(`${OPENAI_API_RESOURCE}/responses`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenResult.accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!upstream.ok || !upstream.body) {
      const errText = await upstream.text().catch(() => '');
      let errData = null;
      try {
        errData = JSON.parse(errText);
      } catch {
        errData = null;
      }
      const msg =
        errData?.error?.message ||
        errData?.detail ||
        `ChatGPT Responses API error (${upstream.status}): ${errText.slice(0, 180)}`;
      return res.status(upstream.status).json({ error: msg });
    }

    // Stream clean SSE events back to our frontend
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    const writeEvent = (eventObj) => {
      res.write(`data: ${JSON.stringify(eventObj)}\n\n`);
    };

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let sawCompleted = false;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split(/\r?\n\r?\n/);
      buffer = chunks.pop() || '';

      for (const chunk of chunks) {
        const lines = chunk.split(/\r?\n/);
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const rawData = line.slice(5).trim();
          if (!rawData || rawData === '[DONE]') continue;
          try {
            const evt = JSON.parse(rawData);
            if (evt.type === 'response.output_text.delta' && typeof evt.delta === 'string') {
              writeEvent({ type: 'delta', text: evt.delta });
            } else if (evt.type === 'response.failed') {
              const code = evt?.response?.error?.message || evt?.response?.error?.code || 'response_failed';
              writeEvent({ type: 'error', error: `ChatGPT response failed: ${code}` });
              sawCompleted = true;
            } else if (evt.type === 'response.completed') {
              writeEvent({ type: 'done' });
              sawCompleted = true;
            }
          } catch {
            // Skip non-JSON SSE comments/heartbeats
          }
        }
      }
    }

    if (!sawCompleted) {
      writeEvent({ type: 'error', error: 'Stream ended before response completed.' });
    }
    res.end();
  } catch (err) {
    if (!res.headersSent) {
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return res.status(isAbort ? 504 : 502).json({
        error: isAbort ? 'ChatGPT request timed out.' : err instanceof Error ? err.message : 'Streaming failed.',
      });
    }
    res.end();
  } finally {
    clearTimeout(timeout);
  }
}
