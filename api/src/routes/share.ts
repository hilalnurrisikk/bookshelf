import crypto from 'node:crypto';
import { Router } from 'express';
import type Database from 'better-sqlite3';

type BookStatus = 'Want to read' | 'Reading' | 'Finished';

interface UserShareRow {
  share_enabled: number;
  share_token: string | null;
}

interface PublicOwnerRow {
  id: number;
  full_name: string | null;
}

interface PublicBookRow {
  title: string;
  author: string | null;
  cover_url: string | null;
  status: BookStatus;
}

interface StatusCountRow {
  status: BookStatus;
  count: number;
}

function generateShareToken(): string {
  return crypto.randomBytes(16).toString('base64url');
}

function normalizeStatusFilter(raw: unknown): BookStatus | null | 'invalid' {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (typeof raw !== 'string') {
    return 'invalid';
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === '' || normalized === 'all') {
    return null;
  }
  if (normalized === 'want to read' || normalized === 'want_to_read') {
    return 'Want to read';
  }
  if (normalized === 'reading') {
    return 'Reading';
  }
  if (normalized === 'finished') {
    return 'Finished';
  }
  return 'invalid';
}

function deriveOwnerName(fullName: string | null): string {
  if (typeof fullName === 'string' && fullName.trim().length > 0) {
    return fullName.trim();
  }
  return 'Reader';
}

export function createShareRouter(db: Database.Database): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const userId = req.userId!;
    const row = db
      .prepare('SELECT share_enabled, share_token FROM users WHERE id = ?')
      .get(userId) as UserShareRow | undefined;

    if (!row) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.status(200).json({
      enabled: row.share_enabled === 1,
      token: row.share_token,
    });
  });

  function handleSetEnabled(req: import('express').Request, res: import('express').Response) {
    const userId = req.userId!;
    const body = (req.body ?? {}) as Record<string, unknown>;

    if (typeof body.enabled !== 'boolean') {
      res.status(400).json({ error: 'enabled must be a boolean' });
      return;
    }

    const row = db
      .prepare('SELECT share_enabled, share_token FROM users WHERE id = ?')
      .get(userId) as UserShareRow | undefined;

    if (!row) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const enabledInt = body.enabled ? 1 : 0;
    let token = row.share_token;

    if (body.enabled && !token) {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const candidate = generateShareToken();
        try {
          db.prepare(
            'UPDATE users SET share_enabled = ?, share_token = ? WHERE id = ?'
          ).run(enabledInt, candidate, userId);
          token = candidate;
          break;
        } catch (err) {
          if (attempt === 4) {
            throw err;
          }
        }
      }
    } else {
      db.prepare('UPDATE users SET share_enabled = ? WHERE id = ?').run(
        enabledInt,
        userId
      );
    }

    res.status(200).json({
      enabled: body.enabled,
      token,
    });
  }

  router.put('/', handleSetEnabled);
  router.patch('/', handleSetEnabled);

  router.post('/regenerate', (req, res) => {
    const userId = req.userId!;
    let newToken = '';

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = generateShareToken();
      try {
        const result = db
          .prepare(
            'UPDATE users SET share_token = ?, share_enabled = 1 WHERE id = ?'
          )
          .run(candidate, userId);

        if (result.changes === 0) {
          res.status(404).json({ error: 'User not found' });
          return;
        }

        newToken = candidate;
        break;
      } catch (err) {
        if (attempt === 4) {
          throw err;
        }
      }
    }

    res.status(200).json({
      enabled: true,
      token: newToken,
    });
  });

  return router;
}

export function createPublicShelfRouter(db: Database.Database): Router {
  const router = Router();

  router.get('/shelf/:token', (req, res) => {
    const token = req.params.token?.trim();
    if (!token || token.length < 8) {
      res.status(404).json({ error: 'Shelf not found' });
      return;
    }

    const statusFilter = normalizeStatusFilter(req.query.status);
    if (statusFilter === 'invalid') {
      res.status(400).json({ error: 'Invalid status filter' });
      return;
    }

    const owner = db
      .prepare(
        'SELECT id, full_name FROM users WHERE share_token = ? AND share_enabled = 1'
      )
      .get(token) as PublicOwnerRow | undefined;

    if (!owner) {
      res.status(404).json({ error: 'Shelf not found' });
      return;
    }

    const countRows = db
      .prepare(
        'SELECT status, COUNT(*) AS count FROM books WHERE user_id = ? GROUP BY status'
      )
      .all(owner.id) as StatusCountRow[];

    const counts = {
      total: 0,
      want_to_read: 0,
      reading: 0,
      finished: 0,
    };

    for (const row of countRows) {
      counts.total += row.count;
      if (row.status === 'Want to read') {
        counts.want_to_read = row.count;
      } else if (row.status === 'Reading') {
        counts.reading = row.count;
      } else if (row.status === 'Finished') {
        counts.finished = row.count;
      }
    }

    // Strictly select only public fields (title, author, cover_url, status).
    // Never select private fields such as notes, rating, dates, pages, id, or user_id.
    const books = statusFilter
      ? (db
          .prepare(
            `SELECT title, author, cover_url, status
             FROM books
             WHERE user_id = ? AND status = ?
             ORDER BY created_at DESC, id DESC`
          )
          .all(owner.id, statusFilter) as PublicBookRow[])
      : (db
          .prepare(
            `SELECT title, author, cover_url, status
             FROM books
             WHERE user_id = ?
             ORDER BY created_at DESC, id DESC`
          )
          .all(owner.id) as PublicBookRow[]);

    res.status(200).json({
      owner_name: deriveOwnerName(owner.full_name),
      counts,
      books,
    });
  });

  // Strict anonymous public shelf endpoint: returns ONLY counts and book { title, author, cover_url, status }
  // Never returns owner name, email, user_id, notes, or any account details.
  router.get('/shelves/:token', (req, res) => {
    const token = req.params.token?.trim();
    if (!token || token.length < 8) {
      res.status(404).json({ error: 'Shelf not found' });
      return;
    }

    const statusFilter = normalizeStatusFilter(req.query.status);
    if (statusFilter === 'invalid') {
      res.status(400).json({ error: 'Invalid status filter' });
      return;
    }

    const owner = db
      .prepare(
        'SELECT id FROM users WHERE share_token = ? AND share_enabled = 1'
      )
      .get(token) as { id: number } | undefined;

    if (!owner) {
      res.status(404).json({ error: 'Shelf not found' });
      return;
    }

    const countRows = db
      .prepare(
        'SELECT status, COUNT(*) AS count FROM books WHERE user_id = ? GROUP BY status'
      )
      .all(owner.id) as StatusCountRow[];

    const counts = {
      total: 0,
      want_to_read: 0,
      reading: 0,
      finished: 0,
    };

    for (const row of countRows) {
      counts.total += row.count;
      if (row.status === 'Want to read') {
        counts.want_to_read = row.count;
      } else if (row.status === 'Reading') {
        counts.reading = row.count;
      } else if (row.status === 'Finished') {
        counts.finished = row.count;
      }
    }

    const books = statusFilter
      ? (db
          .prepare(
            `SELECT title, author, cover_url, status
             FROM books
             WHERE user_id = ? AND status = ?
             ORDER BY created_at DESC, id DESC`
          )
          .all(owner.id, statusFilter) as PublicBookRow[])
      : (db
          .prepare(
            `SELECT title, author, cover_url, status
             FROM books
             WHERE user_id = ?
             ORDER BY created_at DESC, id DESC`
          )
          .all(owner.id) as PublicBookRow[]);

    res.status(200).json({
      counts,
      books,
    });
  });

  return router;
}
