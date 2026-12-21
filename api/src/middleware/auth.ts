import type { NextFunction, Request, Response } from 'express';
import type Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

declare global {
  namespace Express {
    interface Request {
      userId?: number;
    }
  }
}

export const AUTH_COOKIE_NAME = 'bookshelf_token';
const TOKEN_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.trim().length > 0) {
    return secret;
  }
  if (process.env.VITEST) {
    return 'vitest-jwt-secret';
  }
  throw new Error('JWT_SECRET environment variable is required');
}

export function signAuthToken(userId: number, tokenVersion = 0): string {
  return jwt.sign({ userId, tokenVersion }, getJwtSecret(), { expiresIn: '7d' });
}

function authCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  };
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, {
    ...authCookieOptions(),
    maxAge: TOKEN_MAX_AGE_MS,
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAME, authCookieOptions());
}

/**
 * Verifies the httpOnly JWT cookie and checks token_version against SQLite.
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const token = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof token !== 'string' || token.length === 0) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  try {
    const payload = jwt.verify(token, getJwtSecret());
    if (
      typeof payload !== 'object' ||
      payload === null ||
      typeof payload.userId !== 'number' ||
      !Number.isInteger(payload.userId) ||
      payload.userId <= 0 ||
      typeof payload.tokenVersion !== 'number' ||
      !Number.isInteger(payload.tokenVersion) ||
      payload.tokenVersion < 0
    ) {
      res.status(401).json({ error: 'Invalid or expired authentication token' });
      return;
    }

    const db = req.app.locals.db as Database.Database | undefined;
    if (db) {
      const userRow = db
        .prepare('SELECT id, token_version FROM users WHERE id = ?')
        .get(payload.userId) as { id: number; token_version: number } | undefined;

      if (!userRow || userRow.token_version !== payload.tokenVersion) {
        clearAuthCookie(res);
        res.status(401).json({ error: 'Invalid or expired authentication token' });
        return;
      }
    }

    req.userId = payload.userId;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}
