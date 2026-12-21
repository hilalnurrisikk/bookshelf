import { Router } from 'express';
import type Database from 'better-sqlite3';
import { encryptSecret } from '../lib/encryption';

export type AiActiveMode = 'chatgpt' | 'api_key' | 'none';

export interface AiSettingsStatus {
  chatgpt_connected: boolean;
  chatgpt_email: string | null;
  has_api_key: boolean;
  api_key_last4: string | null;
  active_mode: AiActiveMode;
}

interface UserAiRow {
  openai_api_key_encrypted: string | null;
  openai_api_key_last4: string | null;
}

interface IdentityRow {
  provider_email: string | null;
  access_token_encrypted: string | null;
  granted_scopes: string | null;
}

export function hasPlanUsageScope(scopes: string | null | undefined): boolean {
  if (!scopes) return false;
  return scopes
    .split(/\s+/)
    .map((s) => s.trim())
    .includes('chatgpt.tokens.use.direct');
}

export function getAiSettingsStatus(
  db: Database.Database,
  userId: number
): AiSettingsStatus {
  const userRow = db
    .prepare(
      'SELECT openai_api_key_encrypted, openai_api_key_last4 FROM users WHERE id = ?'
    )
    .get(userId) as UserAiRow | undefined;

  const identityRow = db
    .prepare(
      `SELECT provider_email, access_token_encrypted, granted_scopes
       FROM user_identities
       WHERE user_id = ? AND provider = 'chatgpt'`
    )
    .get(userId) as IdentityRow | undefined;

  const chatgptConnected = Boolean(
    identityRow?.access_token_encrypted &&
      hasPlanUsageScope(identityRow.granted_scopes)
  );
  const hasApiKey = Boolean(
    userRow?.openai_api_key_encrypted && userRow?.openai_api_key_last4
  );

  const activeMode: AiActiveMode = chatgptConnected
    ? 'chatgpt'
    : hasApiKey
      ? 'api_key'
      : 'none';

  return {
    chatgpt_connected: chatgptConnected,
    chatgpt_email: identityRow?.provider_email ?? null,
    has_api_key: hasApiKey,
    api_key_last4: hasApiKey ? (userRow?.openai_api_key_last4 ?? null) : null,
    active_mode: activeMode,
  };
}

export function createAiSettingsRouter(db: Database.Database): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const status = getAiSettingsStatus(db, req.userId!);
    res.status(200).json(status);
  });

  router.put('/key', (req, res) => {
    const userId = req.userId!;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawKey = typeof body.api_key === 'string' ? body.api_key.trim() : '';

    if (rawKey.length < 10 || /\s/.test(rawKey)) {
      res.status(400).json({
        error: 'Please enter a valid OpenAI API key (at least 10 characters, no spaces).',
      });
      return;
    }

    const encrypted = encryptSecret(rawKey);
    const last4 = rawKey.slice(-4);

    db.prepare(
      `UPDATE users
       SET openai_api_key_encrypted = ?, openai_api_key_last4 = ?
       WHERE id = ?`
    ).run(encrypted, last4, userId);

    const status = getAiSettingsStatus(db, userId);
    res.status(200).json(status);
  });

  router.delete('/key', (req, res) => {
    const userId = req.userId!;
    db.prepare(
      `UPDATE users
       SET openai_api_key_encrypted = NULL, openai_api_key_last4 = NULL
       WHERE id = ?`
    ).run(userId);

    const status = getAiSettingsStatus(db, userId);
    res.status(200).json(status);
  });

  return router;
}
