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
import { validateLoginInput, validateSignupInput } from '../validation/auth';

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

      const { email, password } = parsed.data;
      const existing = db
        .prepare('SELECT id FROM users WHERE email = ?')
        .get(email);

      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
      }

      const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
      const result = db
        .prepare('INSERT INTO users (email, password_hash) VALUES (?, ?)')
        .run(email, passwordHash);

      const userId = Number(result.lastInsertRowid);
      const token = signAuthToken(userId);
      setAuthCookie(res, token);

      const user: PublicUser = { id: userId, email };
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
        .prepare('SELECT id, email, password_hash FROM users WHERE email = ?')
        .get(email) as Pick<UserRow, 'id' | 'email' | 'password_hash'> | undefined;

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
      .prepare('SELECT id, email FROM users WHERE id = ?')
      .get(req.userId!) as PublicUser | undefined;

    if (!user) {
      clearAuthCookie(res);
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    res.status(200).json({ user });
  });

  return router;
}
