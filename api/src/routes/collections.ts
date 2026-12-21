import { Router } from 'express';
import type Database from 'better-sqlite3';
import type { CollectionSummary } from '../types';
import { parsePositiveInt } from '../validation/books';

const MAX_COLLECTION_NAME_LENGTH = 80;

function validateCollectionName(
  body: unknown
): { ok: true; data: string } | { ok: false; error: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }
  const rawName = (body as Record<string, unknown>).name;
  if (typeof rawName !== 'string' || rawName.trim().length === 0) {
    return { ok: false, error: 'Collection name is required' };
  }
  const trimmed = rawName.trim();
  if (trimmed.length > MAX_COLLECTION_NAME_LENGTH) {
    return {
      ok: false,
      error: `Collection name must be at most ${MAX_COLLECTION_NAME_LENGTH} characters`,
    };
  }
  return { ok: true, data: trimmed };
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'SQLITE_CONSTRAINT_UNIQUE'
  );
}

function buildCollectionSummary(
  db: Database.Database,
  userId: number,
  row: { id: number; user_id: number; name: string; created_at: string }
): CollectionSummary {
  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS book_count
      FROM book_collections bc
      INNER JOIN books b ON b.id = bc.book_id
      WHERE bc.collection_id = ? AND b.user_id = ?`
    )
    .get(row.id, userId) as { book_count: number };

  const coverRows = db
    .prepare(
      `SELECT b.cover_url
      FROM book_collections bc
      INNER JOIN books b ON b.id = bc.book_id
      WHERE bc.collection_id = ? AND b.user_id = ? AND b.cover_url IS NOT NULL
      ORDER BY b.created_at DESC, b.id DESC
      LIMIT 3`
    )
    .all(row.id, userId) as Array<{ cover_url: string }>;

  return {
    id: row.id,
    user_id: row.user_id,
    name: row.name,
    created_at: row.created_at,
    book_count: countRow.book_count,
    cover_urls: coverRows.map((c) => c.cover_url),
  };
}

/**
 * Creates the /api/collections router bound to the provided SQLite instance.
 */
export function createCollectionsRouter(db: Database.Database): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const userId = req.userId!;
    const rows = db
      .prepare(
        `SELECT id, user_id, name, created_at
        FROM collections
        WHERE user_id = ?
        ORDER BY created_at DESC, id DESC`
      )
      .all(userId) as Array<{
      id: number;
      user_id: number;
      name: string;
      created_at: string;
    }>;

    const collections = rows.map((row) =>
      buildCollectionSummary(db, userId, row)
    );

    res.status(200).json({ collections });
  });

  router.post('/', (req, res) => {
    const userId = req.userId!;
    const parsed = validateCollectionName(req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const name = parsed.data;
    const duplicate = db
      .prepare(
        'SELECT id FROM collections WHERE user_id = ? AND LOWER(name) = LOWER(?)'
      )
      .get(userId, name);

    if (duplicate) {
      res.status(409).json({
        error: 'A collection with this name already exists',
      });
      return;
    }

    try {
      const result = db
        .prepare('INSERT INTO collections (user_id, name) VALUES (?, ?)')
        .run(userId, name);

      const created = db
        .prepare(
          'SELECT id, user_id, name, created_at FROM collections WHERE id = ? AND user_id = ?'
        )
        .get(result.lastInsertRowid, userId) as {
        id: number;
        user_id: number;
        name: string;
        created_at: string;
      };

      res.status(201).json({
        collection: buildCollectionSummary(db, userId, created),
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        res.status(409).json({
          error: 'A collection with this name already exists',
        });
        return;
      }
      throw err;
    }
  });

  router.patch('/:id', (req, res) => {
    const userId = req.userId!;
    const idResult = parsePositiveInt(req.params.id, 'id');
    if (!idResult.ok) {
      res.status(400).json({ error: idResult.error });
      return;
    }

    const parsed = validateCollectionName(req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM collections WHERE id = ? AND user_id = ?')
      .get(idResult.data, userId);

    if (!existing) {
      res.status(404).json({ error: 'Collection not found' });
      return;
    }

    const name = parsed.data;
    const duplicate = db
      .prepare(
        'SELECT id FROM collections WHERE user_id = ? AND LOWER(name) = LOWER(?) AND id != ?'
      )
      .get(userId, name, idResult.data);

    if (duplicate) {
      res.status(409).json({
        error: 'A collection with this name already exists',
      });
      return;
    }

    try {
      db.prepare(
        'UPDATE collections SET name = ? WHERE id = ? AND user_id = ?'
      ).run(name, idResult.data, userId);

      const updated = db
        .prepare(
          'SELECT id, user_id, name, created_at FROM collections WHERE id = ? AND user_id = ?'
        )
        .get(idResult.data, userId) as {
        id: number;
        user_id: number;
        name: string;
        created_at: string;
      };

      res.status(200).json({
        collection: buildCollectionSummary(db, userId, updated),
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        res.status(409).json({
          error: 'A collection with this name already exists',
        });
        return;
      }
      throw err;
    }
  });

  router.delete('/:id', (req, res) => {
    const userId = req.userId!;
    const idResult = parsePositiveInt(req.params.id, 'id');
    if (!idResult.ok) {
      res.status(400).json({ error: idResult.error });
      return;
    }

    const result = db
      .prepare('DELETE FROM collections WHERE id = ? AND user_id = ?')
      .run(idResult.data, userId);

    if (result.changes === 0) {
      res.status(404).json({ error: 'Collection not found' });
      return;
    }

    res.status(200).json({ deleted: true, id: idResult.data });
  });

  return router;
}
