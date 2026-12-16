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
  validateLoginInput,
  validateSignupInput,
  validateUpdateProfileInput,
} from '../validation/auth';

const BCRYPT_ROUNDS = process.env.VITEST ? 4 : 10;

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
export function createAuthRouter(db: Database.Database): Router {
  const router = Router();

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
      const token = signAuthToken(userId);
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
        .prepare('SELECT id, full_name, email, password_hash FROM users WHERE email = ?')
        .get(email) as Pick<UserRow, 'id' | 'full_name' | 'email' | 'password_hash'> | undefined;

      if (!user) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const matches = await bcrypt.compare(password, user.password_hash);
      if (!matches) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const token = signAuthToken(user.id);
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

  router.get('/me', requireAuth, (req, res) => {
    const user = db
      .prepare('SELECT id, full_name, email FROM users WHERE id = ?')
      .get(req.userId!) as PublicUser | undefined;

    if (!user) {
      clearAuthCookie(res);
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    res.status(200).json({
      user: {
        id: user.id,
        full_name: user.full_name ?? null,
        email: user.email,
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
        .prepare('SELECT id, full_name, email, password_hash FROM users WHERE id = ?')
        .get(req.userId!) as
        | Pick<UserRow, 'id' | 'full_name' | 'email' | 'password_hash'>
        | undefined;

      if (!existing) {
        clearAuthCookie(res);
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const { full_name, current_password, new_password } = parsed.data;
      const setClauses: string[] = [];
      const params: unknown[] = [];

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
        setClauses.push('password_hash = ?');
        params.push(nextHash);
      }

      db.prepare(`UPDATE users SET ${setClauses.join(', ')} WHERE id = ?`).run(
        ...params,
        existing.id
      );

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

  return router;
}
