import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

// Use an isolated temporary data directory for every test run
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'multi-ai-test-'));
process.env.MULTI_AI_DATA_DIR = tmpDir;

const {
  encryptJson,
  decryptJson,
  isSafeExternalHttpsUrl,
  isValidLoopbackRedirectUri,
  sha256Base64Url,
} = await import('../server/security.js');

const {
  registerLocalUser,
  loginLocalUser,
  listUserChatSessions,
  upsertUserChatSession,
  deleteUserChatSession,
} = await import('../server/authStore.js');

const {
  getOAuthConfiguration,
  getPublicConnectionStatus,
  startChatGPTOAuthFlow,
  handleChatGPTOAuthCallback,
  disconnectChatGPTAccount,
  getValidChatGPTAccessToken,
} = await import('../server/chatgptOAuth.js');

test('AES-256-GCM encrypt/decrypt roundtrip and tamper detection', () => {
  const payload = { accessToken: 'secret-token-123', email: 'test@example.com' };
  const envelope = encryptJson(payload);
  assert.equal(envelope.alg, 'aes-256-gcm');
  assert.notEqual(envelope.data.includes('secret-token-123'), true);
  assert.deepEqual(decryptJson(envelope), payload);

  // Tampering with ciphertext must fail auth tag check
  const tampered = { ...envelope, tag: Buffer.alloc(16, 1).toString('base64') };
  assert.throws(() => decryptJson(tampered));
});

test('SSRF guard blocks private, loopback, IPv6-mapped, and obfuscated IPs', () => {
  const blocked = [
    'http://example.com',
    'https://localhost/v1',
    'https://127.0.0.1/v1',
    'https://127.0.0.1:8080/v1',
    'https://[::1]/v1',
    'https://[::ffff:127.0.0.1]/v1',
    'https://2130706433/v1',
    'https://0x7f000001/v1',
    'https://10.0.0.5/v1',
    'https://172.16.0.1/v1',
    'https://192.168.1.1/v1',
    'https://169.254.169.254/latest/meta-data',
    'https://metadata.google.internal/v1',
    'https://service.internal/v1',
    'https://user:pass@api.openai.com/v1',
  ];
  for (const url of blocked) {
    assert.equal(isSafeExternalHttpsUrl(url), false, `Expected blocked: ${url}`);
  }
  assert.equal(isSafeExternalHttpsUrl('https://api.openai.com/v1'), true);
  assert.equal(isSafeExternalHttpsUrl('https://api.deepseek.com'), true);
  assert.equal(isValidLoopbackRedirectUri('http://127.0.0.1:8080/api/oauth/chatgpt/callback'), true);
  assert.equal(isValidLoopbackRedirectUri('http://localhost:8080/api/oauth/chatgpt/callback'), true);
  assert.equal(isValidLoopbackRedirectUri('http://evil.com/callback'), false);
});

test('Local account auth and strict per-user chat session isolation', () => {
  const shortPw = registerLocalUser({ name: 'Short', email: 'short@example.com', password: '123' });
  assert.equal(shortPw.status, 400);

  const userA = registerLocalUser({ name: 'Alice', email: 'alice@example.com', password: 'password1234' });
  assert.ok(userA.user?.id);
  assert.equal(userA.user.email, 'alice@example.com');
  assert.equal('passwordHash' in userA.user, false);

  const dup = registerLocalUser({ name: 'Alice2', email: 'alice@example.com', password: 'password1234' });
  assert.equal(dup.status, 409);

  const badLogin = loginLocalUser({ email: 'alice@example.com', password: 'wrongpassword' });
  assert.equal(badLogin.status, 401);

  const goodLogin = loginLocalUser({ email: 'alice@example.com', password: 'password1234' });
  assert.equal(goodLogin.user.id, userA.user.id);

  const userB = registerLocalUser({ name: 'Bob', email: 'bob@example.com', password: 'password5678' });
  assert.ok(userB.user?.id);

  const savedA = upsertUserChatSession(userA.user.id, {
    title: 'Alice Private Chat',
    panes: [{ id: 'p1', name: 'ChatGPT', provider: 'openai', model: 'gpt-6.2-sol', messages: [] }],
  });
  assert.ok(savedA.session?.id);

  // Bob must NOT see, modify, or delete Alice's session
  assert.equal(listUserChatSessions(userB.user.id).length, 0);
  const bobModify = upsertUserChatSession(userB.user.id, {
    id: savedA.session.id,
    title: 'Hijacked',
    panes: [{ id: 'p1', name: 'ChatGPT', provider: 'openai', model: 'gpt-6.2-sol', messages: [] }],
  });
  assert.equal(bobModify.status, 403);
  const bobDelete = deleteUserChatSession(userB.user.id, savedA.session.id);
  assert.equal(bobDelete.status, 403);

  // Alice can read & delete her own session
  assert.equal(listUserChatSessions(userA.user.id).length, 1);
  assert.equal(deleteUserChatSession(userA.user.id, savedA.session.id).deleted, true);
  assert.equal(listUserChatSessions(userA.user.id).length, 0);
});

test('Official ChatGPT OAuth PKCE, state validation, access_denied, and token privacy', async () => {
  const reqLoopback = {
    headers: { host: 'localhost:8080' },
    protocol: 'http',
  };
  const cfg = getOAuthConfiguration(reqLoopback);
  assert.equal(cfg.mode, 'oss_dynamic');
  assert.equal(cfg.canStartOfficialOAuth, true);
  assert.equal(cfg.resource, 'https://api.openai.com/v1');
  assert.ok(cfg.requestedScopes.includes('chatgpt.tokens.use.direct'));

  const user = registerLocalUser({ name: 'Carol', email: 'carol@example.com', password: 'password9999' });
  const initialStatus = getPublicConnectionStatus(user.user.id, reqLoopback);
  assert.equal(initialStatus.status, 'not_connected');
  assert.equal(initialStatus.hasPlanUsage, false);
  assert.equal('accessToken' in initialStatus, false);

  const started = await startChatGPTOAuthFlow(user.user.id, reqLoopback);
  assert.ok(started.authorizationUrl);
  const authUrl = new URL(started.authorizationUrl);
  assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(authUrl.searchParams.get('resource'), 'https://api.openai.com/v1');
  assert.ok(authUrl.searchParams.get('nonce'));
  assert.ok(authUrl.searchParams.get('state'));
  assert.ok(authUrl.searchParams.get('ext_agent_host_id')?.startsWith('urn:uuid:'));

  // State mismatch must be rejected
  const badState = await handleChatGPTOAuthCallback({
    query: { code: 'abc', state: 'forged-state' },
    currentUserId: user.user.id,
    req: reqLoopback,
  });
  assert.equal(badState.status, 'connection_failed');

  // access_denied must transition to authorization_required without exchanging code
  const denied = await handleChatGPTOAuthCallback({
    query: { error: 'access_denied', state: started.state },
    currentUserId: user.user.id,
    req: reqLoopback,
  });
  assert.equal(denied.status, 'authorization_required');

  const statusAfterDeny = getPublicConnectionStatus(user.user.id, reqLoopback);
  assert.equal(statusAfterDeny.status, 'authorization_required');
  assert.equal(statusAfterDeny.hasPlanUsage, false);

  // Access token helper must refuse unauthenticated/unauthorized calls (never silent billing fallback)
  const tokAttempt = await getValidChatGPTAccessToken(user.user.id, reqLoopback);
  assert.ok(tokAttempt.error);

  // Disconnect clears connection status cleanly
  const disc = disconnectChatGPTAccount(user.user.id);
  assert.equal(disc.status, 'disconnected');
  assert.equal(getPublicConnectionStatus(user.user.id, reqLoopback).status, 'disconnected');

  // Verify PKCE S256 helper produces valid base64url without padding
  const challenge = sha256Base64Url('test-verifier');
  assert.equal(challenge.includes('='), false);
});

test('Cleanup temp directory', () => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
