import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcrypt';
import type Database from 'better-sqlite3';
import type { PublicUser, UserRow } from '../types';
import {
  clearAuthCookie,
  requireAuth,
  setAuthCookie,
  signAuthToken,
} from '../middleware/auth';
import {
  validateChangeEmailInput,
  validateChangePasswordInput,
  validateDeleteAccountInput,
  validateLoginInput,
  validateSignupInput,
  validateUpdateProfileInput,
} from '../validation/auth';
import {
  defaultSendPasswordResetEmail,
  type PasswordResetSender,
} from '../services/mailer';
import { deleteLocalCoverIfPresent, resolveUploadDir } from '../services/uploads';

export interface AuthRouterOptions {
  uploadDir?: string;
  sendResetEmail?: PasswordResetSender;
}

const BCRYPT_ROUNDS = process.env.VITEST ? 4 : 10;
const RESET_TOKEN_TTL_MINUTES = 30;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENERIC_FORGOT_PASSWORD_MESSAGE =
  'Eğer bu e-posta adresine kayıtlı bir hesap varsa, şifre sıfırlama bağlantısı gönderildi.';

function hashResetToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

function resolveFrontendUrl(): string {
  const raw = process.env.FRONTEND_URL?.trim() || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'SQLITE_CONSTRAINT_UNIQUE'
  );
}

/**
 * Creates the /api/auth router bound to the provided SQLite instance.
 */
export function createAuthRouter(
  db: Database.Database,
  options: AuthRouterOptions = {}
): Router {
  const router = Router();
  const uploadDir = options.uploadDir ?? resolveUploadDir();
  const sendResetEmail = options.sendResetEmail ?? defaultSendPasswordResetEmail;

  router.post('/signup', async (req, res, next) => {
    try {
      const parsed = validateSignupInput(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }

      const { full_name, email, password } = parsed.data;
      const existing = db
        .prepare('SELECT id FROM users WHERE email = ?')
        .get(email);

      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
      }

      const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
      const result = db
        .prepare('INSERT INTO users (full_name, email, password_hash) VALUES (?, ?, ?)')
        .run(full_name, email, passwordHash);

      const userId = Number(result.lastInsertRowid);
      const token = signAuthToken(userId, 0);
      setAuthCookie(res, token);

      const user: PublicUser = { id: userId, full_name, email };
      res.status(201).json({ user });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
      }
      next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const parsed = validateLoginInput(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }

      const { email, password } = parsed.data;
      const user = db
        .prepare(
          'SELECT id, full_name, email, password_hash, has_password, token_version FROM users WHERE email = ?'
        )
        .get(email) as
        | Pick<
            UserRow,
            'id' | 'full_name' | 'email' | 'password_hash' | 'has_password' | 'token_version'
          >
        | undefined;

      if (!user || user.has_password !== 1) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const matches = await bcrypt.compare(password, user.password_hash);
      if (!matches) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const token = signAuthToken(user.id, user.token_version);
      setAuthCookie(res, token);

      res.status(200).json({
        user: {
          id: user.id,
          full_name: user.full_name ?? null,
          email: user.email,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', (_req, res) => {
    clearAuthCookie(res);
    res.status(200).json({ ok: true });
  });

  router.post('/forgot-password', async (req, res, next) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

      if (EMAIL_REGEX.test(rawEmail)) {
        const user = db
          .prepare('SELECT id, email FROM users WHERE email = ?')
          .get(rawEmail) as { id: number; email: string } | undefined;

        if (user) {
          const rawToken = crypto.randomBytes(32).toString('base64url');
          const tokenHash = hashResetToken(rawToken);
          const nowIso = new Date().toISOString();
          const expiresAtIso = new Date(
            Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000
          ).toISOString();

          const createTokenTx = db.transaction(() => {
            db.prepare(
              'UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL'
            ).run(nowIso, user.id);

            db.prepare(
              `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, created_at)
               VALUES (?, ?, ?, ?)`
            ).run(user.id, tokenHash, expiresAtIso, nowIso);
          });

          createTokenTx();

          const resetUrl = `${resolveFrontendUrl()}/reset-password?token=${encodeURIComponent(rawToken)}`;
          await sendResetEmail({
            to: user.email,
            resetUrl,
            expiresInMinutes: RESET_TOKEN_TTL_MINUTES,
          });
        }
      }

      res.status(200).json({ message: GENERIC_FORGOT_PASSWORD_MESSAGE });
    } catch (err) {
      next(err);
    }
  });

  router.post('/reset-password', async (req, res, next) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
      const rawNewPassword =
        typeof body.newPassword === 'string'
          ? body.newPassword
          : typeof body.new_password === 'string'
            ? body.new_password
            : '';

      if (!rawToken) {
        res.status(400).json({
          error: 'Şifre sıfırlama bağlantısı geçersiz veya süresi dolmuş.',
        });
        return;
      }

      if (rawNewPassword.length < 8) {
        res.status(400).json({
          error: 'Yeni şifre en az 8 karakter olmalıdır.',
        });
        return;
      }

      const tokenHash = hashResetToken(rawToken);
      const tokenRow = db
        .prepare(
          `SELECT id, user_id, expires_at, used_at
           FROM password_reset_tokens
           WHERE token_hash = ?`
        )
        .get(tokenHash) as
        | {
            id: number;
            user_id: number;
            expires_at: string;
            used_at: string | null;
          }
        | undefined;

      const nowMs = Date.now();
      const expiresMs = tokenRow ? Date.parse(tokenRow.expires_at) : NaN;

      if (
        !tokenRow ||
        tokenRow.used_at !== null ||
        !Number.isFinite(expiresMs) ||
        expiresMs <= nowMs
      ) {
        res.status(400).json({
          error: 'Şifre sıfırlama bağlantısı geçersiz veya süresi dolmuş.',
        });
        return;
      }

      const newPasswordHash = await bcrypt.hash(rawNewPassword, BCRYPT_ROUNDS);
      const nowIso = new Date().toISOString();

      const applyResetTx = db.transaction(() => {
        const markUsed = db
          .prepare(
            'UPDATE password_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL'
          )
          .run(nowIso, tokenRow.id);

        if (markUsed.changes === 0) {
          return false;
        }

        // Update password and bump token_version to revoke all existing sessions
        db.prepare(
          `UPDATE users
           SET password_hash = ?, has_password = 1, token_version = token_version + 1
           WHERE id = ?`
        ).run(newPasswordHash, tokenRow.user_id);

        return true;
      });

      const applied = applyResetTx();
      if (!applied) {
        res.status(400).json({
          error: 'Şifre sıfırlama bağlantısı geçersiz veya süresi dolmuş.',
        });
        return;
      }

      clearAuthCookie(res);
      res.status(200).json({
        ok: true,
        message: 'Şifreniz güncellendi, giriş yapabilirsiniz.',
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    const user = db
      .prepare('SELECT id, full_name, email, has_password FROM users WHERE id = ?')
      .get(req.userId!) as
      | { id: number; full_name: string | null; email: string; has_password: number }
      | undefined;

    if (!user) {
      clearAuthCookie(res);
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const identity = db
      .prepare(
        `SELECT provider_email
         FROM user_identities
         WHERE user_id = ? AND provider = 'chatgpt'`
      )
      .get(user.id) as { provider_email: string | null } | undefined;

    res.status(200).json({
      user: {
        id: user.id,
        full_name: user.full_name ?? null,
        email: user.email,
        has_password: user.has_password === 1,
        chatgpt_linked: Boolean(identity),
        chatgpt_email: identity?.provider_email ?? null,
      },
    });
  });

  router.patch('/profile', requireAuth, async (req, res, next) => {
    try {
      const parsed = validateUpdateProfileInput(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }

      const existing = db
        .prepare(
          'SELECT id, full_name, email, password_hash, token_version FROM users WHERE id = ?'
        )
        .get(req.userId!) as
        | Pick<
            UserRow,
            'id' | 'full_name' | 'email' | 'password_hash' | 'token_version'
          >
        | undefined;

      if (!existing) {
        clearAuthCookie(res);
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const { full_name, current_password, new_password } = parsed.data;
      const setClauses: string[] = [];
      const params: unknown[] = [];
      let nextTokenVersion: number | null = null;

      if (full_name !== undefined) {
        setClauses.push('full_name = ?');
        params.push(full_name);
      }

      if (new_password !== undefined && current_password !== undefined) {
        const matches = await bcrypt.compare(
          current_password,
          existing.password_hash
        );
        if (!matches) {
          res.status(400).json({ error: 'Current password is incorrect' });
          return;
        }

        const nextHash = await bcrypt.hash(new_password, BCRYPT_ROUNDS);
        nextTokenVersion = existing.token_version + 1;
        setClauses.push('password_hash = ?', 'token_version = ?');
        params.push(nextHash, nextTokenVersion);
      }

      db.prepare(`UPDATE users SET ${setClauses.join(', ')} WHERE id = ?`).run(
        ...params,
        existing.id
      );

      if (nextTokenVersion !== null) {
        setAuthCookie(res, signAuthToken(existing.id, nextTokenVersion));
      }

      const updated = db
        .prepare('SELECT id, full_name, email FROM users WHERE id = ?')
        .get(existing.id) as PublicUser;

      res.status(200).json({
        user: {
          id: updated.id,
          full_name: updated.full_name ?? null,
          email: updated.email,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/email', requireAuth, async (req, res, next) => {
    try {
      const parsed = validateChangeEmailInput(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }

      const existing = db
        .prepare('SELECT id, full_name, email, password_hash FROM users WHERE id = ?')
        .get(req.userId!) as
        | Pick<UserRow, 'id' | 'full_name' | 'email' | 'password_hash'>
        | undefined;

      if (!existing) {
        clearAuthCookie(res);
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const matches = await bcrypt.compare(
        parsed.data.current_password,
        existing.password_hash
      );
      if (!matches) {
        res.status(401).json({ error: 'Current password is incorrect' });
        return;
      }

      const conflict = db
        .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
        .get(parsed.data.email, existing.id);

      if (conflict) {
        // Neutral message that does not enumerate whether the address belongs to another user.
        res
          .status(400)
          .json({ error: 'Could not update email with that address.' });
        return;
      }

      try {
        db.prepare('UPDATE users SET email = ? WHERE id = ?').run(
          parsed.data.email,
          existing.id
        );
      } catch (err) {
        if (isUniqueConstraintError(err)) {
          res
            .status(400)
            .json({ error: 'Could not update email with that address.' });
          return;
        }
        throw err;
      }

      res.status(200).json({
        user: {
          id: existing.id,
          full_name: existing.full_name ?? null,
          email: parsed.data.email,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/password', requireAuth, async (req, res, next) => {
    try {
      const parsed = validateChangePasswordInput(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }

      const existing = db
        .prepare('SELECT id, password_hash, token_version FROM users WHERE id = ?')
        .get(req.userId!) as
        | Pick<UserRow, 'id' | 'password_hash' | 'token_version'>
        | undefined;

      if (!existing) {
        clearAuthCookie(res);
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const matches = await bcrypt.compare(
        parsed.data.current_password,
        existing.password_hash
      );
      if (!matches) {
        res.status(401).json({ error: 'Current password is incorrect' });
        return;
      }

      const nextHash = await bcrypt.hash(parsed.data.new_password, BCRYPT_ROUNDS);
      const nextVersion = existing.token_version + 1;

      db.prepare(
        'UPDATE users SET password_hash = ?, token_version = ? WHERE id = ?'
      ).run(nextHash, nextVersion, existing.id);

      // Re-issue httpOnly cookie with incremented token_version so this session stays active
      // while all previously issued cookies are immediately invalidated.
      setAuthCookie(res, signAuthToken(existing.id, nextVersion));
      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/account', requireAuth, async (req, res, next) => {
    try {
      const parsed = validateDeleteAccountInput(req.body);
      if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
      }

      const existing = db
        .prepare('SELECT id, password_hash FROM users WHERE id = ?')
        .get(req.userId!) as Pick<UserRow, 'id' | 'password_hash'> | undefined;

      if (!existing) {
        clearAuthCookie(res);
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const matches = await bcrypt.compare(
        parsed.data.current_password,
        existing.password_hash
      );
      if (!matches) {
        res.status(401).json({ error: 'Current password is incorrect' });
        return;
      }

      const coverRows = db
        .prepare('SELECT cover_url FROM books WHERE user_id = ? AND cover_url IS NOT NULL')
        .all(existing.id) as Array<{ cover_url: string }>;

      const deleteAllUserData = db.transaction((uid: number) => {
        db.prepare('DELETE FROM book_quotes WHERE user_id = ?').run(uid);
        db.prepare(
          `DELETE FROM book_collections
          WHERE book_id IN (SELECT id FROM books WHERE user_id = ?)
             OR collection_id IN (SELECT id FROM collections WHERE user_id = ?)`
        ).run(uid, uid);
        db.prepare(
          `DELETE FROM book_tags
          WHERE book_id IN (SELECT id FROM books WHERE user_id = ?)
             OR tag_id IN (SELECT id FROM tags WHERE user_id = ?)`
        ).run(uid, uid);
        db.prepare('DELETE FROM books WHERE user_id = ?').run(uid);
        db.prepare('DELETE FROM collections WHERE user_id = ?').run(uid);
        db.prepare('DELETE FROM tags WHERE user_id = ?').run(uid);
        db.prepare('DELETE FROM reading_goals WHERE user_id = ?').run(uid);
        db.prepare('DELETE FROM users WHERE id = ?').run(uid);
      });

      deleteAllUserData(existing.id);

      for (const row of coverRows) {
        deleteLocalCoverIfPresent(row.cover_url, uploadDir);
      }

      clearAuthCookie(res);
      res.status(200).json({ deleted: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
