import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/db';
import { decryptSecret } from '../src/lib/encryption';
import type { FetchLike } from '../src/services/googleBooks';

function makeFakeIdToken(claims: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
    'base64url'
  );
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${header}.${payload}.sig`;
}

async function signupAndGetCookie(
  app: ReturnType<typeof createApp>,
  fullName: string,
  email: string,
  password = 'password123'
): Promise<string[]> {
  const res = await request(app)
    .post('/api/auth/signup')
    .send({ full_name: fullName, email, password });

  expect(res.status).toBe(201);
  const cookies = res.headers['set-cookie'];
  return Array.isArray(cookies) ? cookies : [cookies];
}

function extractCookies(header: string | string[] | undefined): string[] {
  if (!header) return [];
  return Array.isArray(header) ? header : [header];
}

const TEST_OAUTH_CONFIG = {
  clientId: 'test-openai-client-id',
  clientSecret: 'test-openai-client-secret',
  authorizeUrl: 'https://auth.openai.example/oauth/authorize',
  tokenUrl: 'https://auth.openai.example/oauth/token',
  revokeUrl: 'https://auth.openai.example/oauth/revoke',
  userinfoUrl: 'https://auth.openai.example/userinfo',
  redirectUri: 'http://localhost:3000/api/auth/chatgpt/callback',
};

describe('ChatGPT OAuth (PKCE) & OpenAI API Key Fallback', () => {
  it('stores OpenAI API key encrypted in SQLite and only returns last4 in API responses', async () => {
    const db = createDatabase(':memory:');
    const app = createApp({ db });
    const cookie = await signupAndGetCookie(app, 'Ada Lovelace', 'ada@example.com');
    const rawKey = 'sk-proj-secretkeyvalue9876';

    const initial = await request(app).get('/api/settings/ai').set('Cookie', cookie);
    expect(initial.status).toBe(200);
    expect(initial.body).toEqual({
      chatgpt_connected: false,
      chatgpt_email: null,
      has_api_key: false,
      api_key_last4: null,
      active_mode: 'none',
    });

    const saveRes = await request(app)
      .put('/api/settings/ai/key')
      .set('Cookie', cookie)
      .send({ api_key: rawKey });
    expect(saveRes.status).toBe(200);
    expect(saveRes.body).toEqual({
      chatgpt_connected: false,
      chatgpt_email: null,
      has_api_key: true,
      api_key_last4: '9876',
      active_mode: 'api_key',
    });
    expect(JSON.stringify(saveRes.body)).not.toContain(rawKey);

    // Check raw SQLite column is encrypted, not plaintext
    const row = db
      .prepare(
        'SELECT openai_api_key_encrypted, openai_api_key_last4 FROM users WHERE email = ?'
      )
      .get('ada@example.com') as {
      openai_api_key_encrypted: string;
      openai_api_key_last4: string;
    };
    expect(row.openai_api_key_encrypted).toMatch(/^v1:/);
    expect(row.openai_api_key_encrypted).not.toContain(rawKey);
    expect(decryptSecret(row.openai_api_key_encrypted)).toBe(rawKey);
    expect(row.openai_api_key_last4).toBe('9876');

    // Delete key
    const delRes = await request(app)
      .delete('/api/settings/ai/key')
      .set('Cookie', cookie);
    expect(delRes.status).toBe(200);
    expect(delRes.body.has_api_key).toBe(false);
    expect(delRes.body.api_key_last4).toBeNull();
    expect(delRes.body.active_mode).toBe('none');

    db.close();
  });

  it('rejects OAuth callback with missing or mismatched state (400)', async () => {
    const db = createDatabase(':memory:');
    const app = createApp({ db, oauthConfig: TEST_OAUTH_CONFIG });

    const startRes = await request(app).get('/api/auth/chatgpt/start');
    expect(startRes.status).toBe(302);
    const oauthCookies = extractCookies(startRes.headers['set-cookie']);

    // Missing cookie
    const noCookieRes = await request(app).get(
      '/api/auth/chatgpt/callback?code=abc&state=wrong'
    );
    expect(noCookieRes.status).toBe(400);

    // Mismatched state
    const badStateRes = await request(app)
      .get('/api/auth/chatgpt/callback?code=abc&state=tampered_state')
      .set('Cookie', oauthCookies);
    expect(badStateRes.status).toBe(400);

    db.close();
  });

  it('allows a password user to link and unlink ChatGPT, and blocks unlinking for ChatGPT-only users', async () => {
    const db = createDatabase(':memory:');
    const revokeSpy = vi.fn();

    const mockFetch: FetchLike = async (url) => {
      if (url === TEST_OAUTH_CONFIG.tokenUrl) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            access_token: 'chatgpt-access-token-secret',
            refresh_token: 'chatgpt-refresh-token-secret',
            scope:
              'openid profile email chatgpt.tokens.use.direct offline_access resource.invoke',
            expires_in: 3600,
            id_token: makeFakeIdToken({
              sub: 'openai-sub-password-user',
              email: 'ada.chatgpt@example.com',
              name: 'Ada ChatGPT',
            }),
          }),
        };
      }
      if (url === TEST_OAUTH_CONFIG.revokeUrl) {
        revokeSpy();
        return { ok: true, status: 200, json: async () => ({}) };
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    };

    const app = createApp({
      db,
      fetchFn: mockFetch,
      oauthConfig: TEST_OAUTH_CONFIG,
    });

    // 1. Password user links ChatGPT with plan_usage scope
    const authCookie = await signupAndGetCookie(
      app,
      'Ada Lovelace',
      'ada@example.com'
    );

    const startRes = await request(app)
      .get('/api/auth/chatgpt/start?purpose=plan_usage')
      .set('Cookie', authCookie);
    expect(startRes.status).toBe(302);
    const authUrl = new URL(startRes.headers.location);
    expect(authUrl.searchParams.get('scope')).toContain(
      'chatgpt.tokens.use.direct'
    );
    const state = authUrl.searchParams.get('state')!;
    const oauthCookies = extractCookies(startRes.headers['set-cookie']);

    const cbRes = await request(app)
      .get(`/api/auth/chatgpt/callback?code=auth-code-1&state=${encodeURIComponent(state)}`)
      .set('Cookie', [...authCookie, ...oauthCookies]);
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.location).toBe('/settings?chatgpt=connected');

    // Verify /me and /api/settings/ai
    const meRes = await request(app).get('/api/auth/me').set('Cookie', authCookie);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.has_password).toBe(true);
    expect(meRes.body.user.chatgpt_linked).toBe(true);
    expect(meRes.body.user.chatgpt_email).toBe('ada.chatgpt@example.com');

    const aiRes = await request(app)
      .get('/api/settings/ai')
      .set('Cookie', authCookie);
    expect(aiRes.status).toBe(200);
    expect(aiRes.body.chatgpt_connected).toBe(true);
    expect(aiRes.body.active_mode).toBe('chatgpt');

    // Verify token stored encrypted in DB
    const identityRow = db
      .prepare('SELECT access_token_encrypted FROM user_identities WHERE provider_subject = ?')
      .get('openai-sub-password-user') as { access_token_encrypted: string };
    expect(identityRow.access_token_encrypted).toMatch(/^v1:/);
    expect(decryptSecret(identityRow.access_token_encrypted)).toBe(
      'chatgpt-access-token-secret'
    );

    // Unlink succeeds for password user and calls revoke
    const unlinkRes = await request(app)
      .post('/api/auth/chatgpt/disconnect')
      .set('Cookie', authCookie);
    expect(unlinkRes.status).toBe(200);
    expect(revokeSpy).toHaveBeenCalledTimes(1);

    const meAfterUnlink = await request(app)
      .get('/api/auth/me')
      .set('Cookie', authCookie);
    expect(meAfterUnlink.body.user.chatgpt_linked).toBe(false);

    // 2. ChatGPT-only user (no password) signs up via OAuth
    const mockFetchOnlyUser: FetchLike = async (url) => {
      if (url === TEST_OAUTH_CONFIG.tokenUrl) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            access_token: 'only-user-access',
            scope: 'openid profile email',
            id_token: makeFakeIdToken({
              sub: 'openai-sub-only-user',
              email: 'onlychatgpt@example.com',
              name: 'Only ChatGPT',
            }),
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    };

    const app2 = createApp({
      db,
      fetchFn: mockFetchOnlyUser,
      oauthConfig: TEST_OAUTH_CONFIG,
    });

    const startOnly = await request(app2).get('/api/auth/chatgpt/start');
    const stateOnly = new URL(startOnly.headers.location).searchParams.get(
      'state'
    )!;
    const oauthCookiesOnly = extractCookies(startOnly.headers['set-cookie']);

    const cbOnly = await request(app2)
      .get(
        `/api/auth/chatgpt/callback?code=code-only&state=${encodeURIComponent(stateOnly)}`
      )
      .set('Cookie', oauthCookiesOnly);
    expect(cbOnly.status).toBe(302);
    expect(cbOnly.headers.location).toBe('/');
    const onlyUserSessionCookies = extractCookies(cbOnly.headers['set-cookie']);

    const meOnly = await request(app2)
      .get('/api/auth/me')
      .set('Cookie', onlyUserSessionCookies);
    expect(meOnly.status).toBe(200);
    expect(meOnly.body.user.has_password).toBe(false);
    expect(meOnly.body.user.chatgpt_linked).toBe(true);

    // Unlink must be rejected with 400
    const unlinkBlocked = await request(app2)
      .post('/api/auth/chatgpt/disconnect')
      .set('Cookie', onlyUserSessionCookies);
    expect(unlinkBlocked.status).toBe(400);
    expect(unlinkBlocked.body.error).toMatch(/only way to sign in/i);

    db.close();
  });

  it('handles missing plan scope, 403 not_eligible, and 429 usage_limit_exceeded from OpenAI token endpoint', async () => {
    const db = createDatabase(':memory:');

    // Scenario A: missing scope when purpose=plan_usage
    const missingScopeApp = createApp({
      db,
      oauthConfig: TEST_OAUTH_CONFIG,
      fetchFn: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          access_token: 'tok',
          scope: 'openid profile email',
          id_token: makeFakeIdToken({ sub: 'sub-1', email: 'a@b.com' }),
        }),
      }),
    });

    const authCookie = await signupAndGetCookie(
      missingScopeApp,
      'Test User',
      'scope@example.com'
    );
    const s1 = await request(missingScopeApp)
      .get('/api/auth/chatgpt/start?purpose=plan_usage')
      .set('Cookie', authCookie);
    const st1 = new URL(s1.headers.location).searchParams.get('state')!;
    const c1 = extractCookies(s1.headers['set-cookie']);
    const cb1 = await request(missingScopeApp)
      .get(`/api/auth/chatgpt/callback?code=c1&state=${encodeURIComponent(st1)}`)
      .set('Cookie', [...authCookie, ...c1]);
    expect(cb1.status).toBe(302);
    expect(cb1.headers.location).toBe('/settings?chatgpt_error=missing_scope');

    // Scenario B: 403 subscription_sharing_user_not_eligible
    const notEligibleApp = createApp({
      db,
      oauthConfig: TEST_OAUTH_CONFIG,
      fetchFn: async () => ({
        ok: false,
        status: 403,
        json: async () => ({
          error: 'subscription_sharing_user_not_eligible',
        }),
      }),
    });

    const s2 = await request(notEligibleApp)
      .get('/api/auth/chatgpt/start?purpose=plan_usage')
      .set('Cookie', authCookie);
    const st2 = new URL(s2.headers.location).searchParams.get('state')!;
    const c2 = extractCookies(s2.headers['set-cookie']);
    const cb2 = await request(notEligibleApp)
      .get(`/api/auth/chatgpt/callback?code=c2&state=${encodeURIComponent(st2)}`)
      .set('Cookie', [...authCookie, ...c2]);
    expect(cb2.status).toBe(302);
    expect(cb2.headers.location).toBe(
      '/settings?chatgpt_error=subscription_sharing_user_not_eligible'
    );

    // Scenario C: 429 subscription_sharing_usage_limit_exceeded
    const limitApp = createApp({
      db,
      oauthConfig: TEST_OAUTH_CONFIG,
      fetchFn: async () => ({
        ok: false,
        status: 429,
        json: async () => ({
          error: 'subscription_sharing_usage_limit_exceeded',
        }),
      }),
    });

    const s3 = await request(limitApp)
      .get('/api/auth/chatgpt/start?purpose=plan_usage')
      .set('Cookie', authCookie);
    const st3 = new URL(s3.headers.location).searchParams.get('state')!;
    const c3 = extractCookies(s3.headers['set-cookie']);
    const cb3 = await request(limitApp)
      .get(`/api/auth/chatgpt/callback?code=c3&state=${encodeURIComponent(st3)}`)
      .set('Cookie', [...authCookie, ...c3]);
    expect(cb3.status).toBe(302);
    expect(cb3.headers.location).toBe(
      '/settings?chatgpt_error=subscription_sharing_usage_limit_exceeded'
    );

    db.close();
  });
});
