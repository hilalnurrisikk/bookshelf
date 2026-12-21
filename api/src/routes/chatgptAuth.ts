import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import { decryptSecret, encryptSecret } from '../lib/encryption';
import {
  AUTH_COOKIE_NAME,
  requireAuth,
  setAuthCookie,
  signAuthToken,
} from '../middleware/auth';
import type { FetchLike } from '../services/googleBooks';
import { hasPlanUsageScope } from './aiSettings';

export interface ChatGptOAuthConfig {
  clientId?: string;
  clientSecret?: string;
  authorizeUrl?: string;
  tokenUrl?: string;
  revokeUrl?: string;
  userinfoUrl?: string;
  redirectUri?: string;
}

export interface ChatGptAuthRouterOptions {
  fetchFn?: FetchLike;
  oauthConfig?: ChatGptOAuthConfig;
}

const OAUTH_STATE_COOKIE = 'bookshelf_chatgpt_oauth';
const OAUTH_STATE_MAX_AGE_MS = 10 * 60 * 1000;

const LOGIN_SCOPES = 'openid profile email';
const PLAN_USAGE_SCOPES =
  'openid profile email chatgpt.tokens.use.direct offline_access resource.invoke';

interface OAuthStatePayload {
  state: string;
  code_verifier: string;
  purpose: 'login' | 'link' | 'plan_usage';
  return_to: string;
}

interface TokenEndpointResponse {
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
  scope?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface UserIdentityRow {
  id: number;
  user_id: number;
  provider_subject: string;
  provider_email: string | null;
  access_token_encrypted: string | null;
  refresh_token_encrypted: string | null;
  granted_scopes: string | null;
}

function resolveOAuthConfig(override?: ChatGptOAuthConfig) {
  return {
    clientId: (override?.clientId ?? process.env.OPENAI_OAUTH_CLIENT_ID ?? '').trim(),
    clientSecret: (
      override?.clientSecret ??
      process.env.OPENAI_OAUTH_CLIENT_SECRET ??
      ''
    ).trim(),
    authorizeUrl:
      override?.authorizeUrl ??
      process.env.OPENAI_OAUTH_AUTHORIZE_URL ??
      'https://auth.openai.com/oauth/authorize',
    tokenUrl:
      override?.tokenUrl ??
      process.env.OPENAI_OAUTH_TOKEN_URL ??
      'https://auth.openai.com/oauth/token',
    revokeUrl:
      override?.revokeUrl ??
      process.env.OPENAI_OAUTH_REVOKE_URL ??
      'https://auth.openai.com/oauth/revoke',
    userinfoUrl:
      override?.userinfoUrl ??
      process.env.OPENAI_OAUTH_USERINFO_URL ??
      'https://auth.openai.com/userinfo',
    redirectUri:
      override?.redirectUri ??
      process.env.OPENAI_OAUTH_REDIRECT_URI ??
      'http://localhost:3000/api/auth/chatgpt/callback',
  };
}

function oauthCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  };
}

function getAuthenticatedUserId(req: Request, db: Database.Database): number | null {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof token !== 'string' || token.length === 0) {
    return null;
  }

  const secret =
    process.env.JWT_SECRET?.trim() ||
    (process.env.VITEST ? 'vitest-jwt-secret' : '');
  if (!secret) {
    return null;
  }

  try {
    const payload = jwt.verify(token, secret);
    if (
      typeof payload !== 'object' ||
      payload === null ||
      typeof payload.userId !== 'number' ||
      typeof payload.tokenVersion !== 'number'
    ) {
      return null;
    }

    const row = db
      .prepare('SELECT id, token_version FROM users WHERE id = ?')
      .get(payload.userId) as { id: number; token_version: number } | undefined;

    if (!row || row.token_version !== payload.tokenVersion) {
      return null;
    }
    return row.id;
  } catch {
    return null;
  }
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length < 2) return null;
  try {
    const decoded = Buffer.from(parts[1], 'base64url').toString('utf8');
    const parsed = JSON.parse(decoded);
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function redirectWithQuery(
  res: Response,
  basePath: string,
  key: string,
  value: string
): void {
  const separator = basePath.includes('?') ? '&' : '?';
  res.redirect(302, `${basePath}${separator}${key}=${encodeURIComponent(value)}`);
}

export function createChatGptAuthRouter(
  db: Database.Database,
  options: ChatGptAuthRouterOptions = {}
): Router {
  const router = Router();
  const fetchFn: FetchLike =
    options.fetchFn ?? ((url, init) => fetch(url, init));

  router.get('/start', (req, res) => {
    const config = resolveOAuthConfig(options.oauthConfig);
    const rawPurpose =
      typeof req.query.purpose === 'string' ? req.query.purpose.trim() : 'login';
    const purpose: OAuthStatePayload['purpose'] =
      rawPurpose === 'plan_usage'
        ? 'plan_usage'
        : rawPurpose === 'link'
          ? 'link'
          : 'login';

    const returnTo =
      purpose === 'link' || purpose === 'plan_usage' ? '/settings' : '/login';

    if (!config.clientId) {
      const wantsJson =
        req.query.format === 'json' ||
        (req.headers.accept?.includes('application/json') &&
          !req.headers.accept?.includes('text/html'));
      if (wantsJson) {
        res.status(200).json({
          status: 'not_configured',
          error: 'Sign in with ChatGPT is not configured on this server.',
        });
        return;
      }
      redirectWithQuery(res, returnTo, 'chatgpt', 'not_configured');
      return;
    }

    const state = crypto.randomBytes(24).toString('base64url');
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto
      .createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');

    const scope =
      purpose === 'plan_usage' ? PLAN_USAGE_SCOPES : LOGIN_SCOPES;

    const cookiePayload: OAuthStatePayload = {
      state,
      code_verifier: codeVerifier,
      purpose,
      return_to: returnTo,
    };

    res.cookie(
      OAUTH_STATE_COOKIE,
      encryptSecret(JSON.stringify(cookiePayload)),
      {
        ...oauthCookieOptions(),
        maxAge: OAUTH_STATE_MAX_AGE_MS,
      }
    );

    const authorizeUrl = new URL(config.authorizeUrl);
    authorizeUrl.searchParams.set('response_type', 'code');
    authorizeUrl.searchParams.set('client_id', config.clientId);
    authorizeUrl.searchParams.set('redirect_uri', config.redirectUri);
    authorizeUrl.searchParams.set('scope', scope);
    authorizeUrl.searchParams.set('state', state);
    authorizeUrl.searchParams.set('code_challenge', codeChallenge);
    authorizeUrl.searchParams.set('code_challenge_method', 'S256');

    res.redirect(302, authorizeUrl.toString());
  });

  router.get('/callback', async (req, res, next) => {
    try {
      const config = resolveOAuthConfig(options.oauthConfig);
      const rawCookie = req.cookies?.[OAUTH_STATE_COOKIE];
      const queryState =
        typeof req.query.state === 'string' ? req.query.state : '';

      res.clearCookie(OAUTH_STATE_COOKIE, oauthCookieOptions());

      if (typeof rawCookie !== 'string' || !queryState) {
        res.status(400).json({ error: 'Invalid or missing OAuth state' });
        return;
      }

      let stored: OAuthStatePayload;
      try {
        stored = JSON.parse(decryptSecret(rawCookie)) as OAuthStatePayload;
      } catch {
        res.status(400).json({ error: 'Invalid or missing OAuth state' });
        return;
      }

      if (!stored.state || stored.state !== queryState) {
        res.status(400).json({ error: 'Invalid or missing OAuth state' });
        return;
      }

      const returnTo = stored.return_to || '/login';

      if (typeof req.query.error === 'string' && req.query.error.length > 0) {
        redirectWithQuery(res, returnTo, 'chatgpt_error', req.query.error);
        return;
      }

      const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
      if (!code) {
        res.status(400).json({ error: 'Missing authorization code' });
        return;
      }

      const tokenBody = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: config.redirectUri,
        client_id: config.clientId,
        code_verifier: stored.code_verifier,
      });
      if (config.clientSecret) {
        tokenBody.set('client_secret', config.clientSecret);
      }

      const tokenResponse = await fetchFn(config.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenBody.toString(),
      });

      let tokenData: TokenEndpointResponse = {};
      try {
        tokenData = (await tokenResponse.json()) as TokenEndpointResponse;
      } catch {
        tokenData = {};
      }

      if (!tokenResponse.ok) {
        if (
          tokenResponse.status === 403 ||
          tokenData.error === 'subscription_sharing_user_not_eligible'
        ) {
          redirectWithQuery(
            res,
            returnTo,
            'chatgpt_error',
            'subscription_sharing_user_not_eligible'
          );
          return;
        }
        if (
          tokenResponse.status === 429 ||
          tokenData.error === 'subscription_sharing_usage_limit_exceeded'
        ) {
          redirectWithQuery(
            res,
            returnTo,
            'chatgpt_error',
            'subscription_sharing_usage_limit_exceeded'
          );
          return;
        }

        redirectWithQuery(
          res,
          returnTo,
          'chatgpt_error',
          tokenData.error || 'token_exchange_failed'
        );
        return;
      }

      const grantedScopes =
        typeof tokenData.scope === 'string' ? tokenData.scope.trim() : '';

      if (stored.purpose === 'plan_usage' && !hasPlanUsageScope(grantedScopes)) {
        redirectWithQuery(res, returnTo, 'chatgpt_error', 'missing_scope');
        return;
      }

      let subject = '';
      let providerEmail: string | null = null;
      let providerName: string | null = null;

      if (typeof tokenData.id_token === 'string') {
        const claims = decodeJwtPayload(tokenData.id_token);
        if (claims) {
          if (typeof claims.sub === 'string') subject = claims.sub.trim();
          if (typeof claims.email === 'string') {
            providerEmail = claims.email.trim().toLowerCase();
          }
          if (typeof claims.name === 'string' && claims.name.trim().length > 0) {
            providerName = claims.name.trim();
          }
        }
      }

      if (!subject && typeof tokenData.access_token === 'string') {
        const userinfoRes = await fetchFn(config.userinfoUrl, {
          method: 'GET',
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        });
        if (userinfoRes.ok) {
          const info = (await userinfoRes.json()) as Record<string, unknown>;
          if (typeof info.sub === 'string') subject = info.sub.trim();
          if (!providerEmail && typeof info.email === 'string') {
            providerEmail = info.email.trim().toLowerCase();
          }
          if (!providerName && typeof info.name === 'string' && info.name.trim()) {
            providerName = info.name.trim();
          }
        }
      }

      if (!subject) {
        redirectWithQuery(res, returnTo, 'chatgpt_error', 'missing_subject');
        return;
      }

      const accessTokenEncrypted =
        typeof tokenData.access_token === 'string' && tokenData.access_token
          ? encryptSecret(tokenData.access_token)
          : null;
      const refreshTokenEncrypted =
        typeof tokenData.refresh_token === 'string' && tokenData.refresh_token
          ? encryptSecret(tokenData.refresh_token)
          : null;
      const expiresAt =
        typeof tokenData.expires_in === 'number' && tokenData.expires_in > 0
          ? new Date(Date.now() + tokenData.expires_in * 1000).toISOString()
          : null;

      const currentUserId = getAuthenticatedUserId(req, db);
      const existingIdentity = db
        .prepare(
          `SELECT id, user_id, provider_subject, provider_email,
                  access_token_encrypted, refresh_token_encrypted, granted_scopes
           FROM user_identities
           WHERE provider = 'chatgpt' AND provider_subject = ?`
        )
        .get(subject) as UserIdentityRow | undefined;

      // Case A: Authenticated user linking / connecting ChatGPT from Settings
      if (currentUserId !== null) {
        if (existingIdentity && existingIdentity.user_id !== currentUserId) {
          redirectWithQuery(
            res,
            '/settings',
            'chatgpt_error',
            'already_linked_elsewhere'
          );
          return;
        }

        const currentUserIdentity = db
          .prepare(
            `SELECT id FROM user_identities WHERE user_id = ? AND provider = 'chatgpt'`
          )
          .get(currentUserId) as { id: number } | undefined;

        if (currentUserIdentity) {
          db.prepare(
            `UPDATE user_identities
             SET provider_subject = ?,
                 provider_email = ?,
                 access_token_encrypted = COALESCE(?, access_token_encrypted),
                 refresh_token_encrypted = COALESCE(?, refresh_token_encrypted),
                 granted_scopes = COALESCE(NULLIF(?, ''), granted_scopes),
                 token_expires_at = COALESCE(?, token_expires_at),
                 updated_at = datetime('now')
             WHERE id = ?`
          ).run(
            subject,
            providerEmail,
            accessTokenEncrypted,
            refreshTokenEncrypted,
            grantedScopes,
            expiresAt,
            currentUserIdentity.id
          );
        } else {
          db.prepare(
            `INSERT INTO user_identities (
               user_id, provider, provider_subject, provider_email,
               access_token_encrypted, refresh_token_encrypted, granted_scopes, token_expires_at
             ) VALUES (?, 'chatgpt', ?, ?, ?, ?, ?, ?)`
          ).run(
            currentUserId,
            subject,
            providerEmail,
            accessTokenEncrypted,
            refreshTokenEncrypted,
            grantedScopes || null,
            expiresAt
          );
        }

        redirectWithQuery(res, '/settings', 'chatgpt', 'connected');
        return;
      }

      // Case B: Unauthenticated sign-in (match strictly by provider_subject, NEVER by email)
      if (existingIdentity) {
        db.prepare(
          `UPDATE user_identities
           SET provider_email = COALESCE(?, provider_email),
               access_token_encrypted = COALESCE(?, access_token_encrypted),
               refresh_token_encrypted = COALESCE(?, refresh_token_encrypted),
               granted_scopes = COALESCE(NULLIF(?, ''), granted_scopes),
               token_expires_at = COALESCE(?, token_expires_at),
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          providerEmail,
          accessTokenEncrypted,
          refreshTokenEncrypted,
          grantedScopes,
          expiresAt,
          existingIdentity.id
        );

        const owner = db
          .prepare('SELECT id, token_version FROM users WHERE id = ?')
          .get(existingIdentity.user_id) as
          | { id: number; token_version: number }
          | undefined;

        if (!owner) {
          redirectWithQuery(res, '/login', 'chatgpt_error', 'account_not_found');
          return;
        }

        setAuthCookie(res, signAuthToken(owner.id, owner.token_version));
        res.redirect(302, '/');
        return;
      }

      // New ChatGPT user: never auto-merge with an existing password account by email
      const emailToUse =
        providerEmail ?? `chatgpt-${crypto.randomBytes(6).toString('hex')}@users.local`;
      const emailConflict = db
        .prepare('SELECT id FROM users WHERE email = ?')
        .get(emailToUse);

      if (emailConflict) {
        redirectWithQuery(
          res,
          '/login',
          'chatgpt_error',
          'email_exists_link_in_settings'
        );
        return;
      }

      const unusablePasswordHash = `!chatgpt-only:${crypto.randomBytes(24).toString('hex')}`;
      const createAccountTx = db.transaction(() => {
        const userResult = db
          .prepare(
            `INSERT INTO users (full_name, email, password_hash, has_password)
             VALUES (?, ?, ?, 0)`
          )
          .run(providerName ?? 'Reader', emailToUse, unusablePasswordHash);
        const newUserId = Number(userResult.lastInsertRowid);

        db.prepare(
          `INSERT INTO user_identities (
             user_id, provider, provider_subject, provider_email,
             access_token_encrypted, refresh_token_encrypted, granted_scopes, token_expires_at
           ) VALUES (?, 'chatgpt', ?, ?, ?, ?, ?, ?)`
        ).run(
          newUserId,
          subject,
          providerEmail,
          accessTokenEncrypted,
          refreshTokenEncrypted,
          grantedScopes || null,
          expiresAt
        );

        return newUserId;
      });

      const newUserId = createAccountTx();
      setAuthCookie(res, signAuthToken(newUserId, 0));
      res.redirect(302, '/');
    } catch (err) {
      next(err);
    }
  });

  router.post('/disconnect', requireAuth, async (req, res, next) => {
    try {
      const userId = req.userId!;
      const config = resolveOAuthConfig(options.oauthConfig);
      const body = (req.body ?? {}) as Record<string, unknown>;
      const planOnly = body.mode === 'plan_only';

      const userRow = db
        .prepare('SELECT id, has_password FROM users WHERE id = ?')
        .get(userId) as { id: number; has_password: number } | undefined;

      if (!userRow) {
        res.status(404).json({ error: 'User not found' });
        return;
      }

      const identity = db
        .prepare(
          `SELECT id, access_token_encrypted, refresh_token_encrypted
           FROM user_identities
           WHERE user_id = ? AND provider = 'chatgpt'`
        )
        .get(userId) as
        | {
            id: number;
            access_token_encrypted: string | null;
            refresh_token_encrypted: string | null;
          }
        | undefined;

      if (!identity) {
        res.status(200).json({ ok: true });
        return;
      }

      if (!planOnly && userRow.has_password !== 1) {
        res.status(400).json({
          error: 'You cannot remove your only way to sign in.',
        });
        return;
      }

      // Best-effort revocation at OpenAI
      const tokenToRevoke = identity.refresh_token_encrypted
        ? (() => {
            try {
              return decryptSecret(identity.refresh_token_encrypted);
            } catch {
              return null;
            }
          })()
        : identity.access_token_encrypted
          ? (() => {
              try {
                return decryptSecret(identity.access_token_encrypted);
              } catch {
                return null;
              }
            })()
          : null;

      if (tokenToRevoke && config.clientId) {
        try {
          const revokeBody = new URLSearchParams({
            token: tokenToRevoke,
            client_id: config.clientId,
          });
          if (config.clientSecret) {
            revokeBody.set('client_secret', config.clientSecret);
          }
          await fetchFn(config.revokeUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: revokeBody.toString(),
          });
        } catch {
          // Proceed with local token cleanup even if remote revoke fails
        }
      }

      if (planOnly) {
        db.prepare(
          `UPDATE user_identities
           SET access_token_encrypted = NULL,
               refresh_token_encrypted = NULL,
               granted_scopes = NULL,
               token_expires_at = NULL,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(identity.id);
      } else {
        db.prepare('DELETE FROM user_identities WHERE id = ?').run(identity.id);
      }

      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
