import { Router } from 'express';
import type Database from 'better-sqlite3';
import type { Book } from '../types';
import {
  parsePositiveInt,
  validateCreateBook,
  validateListBooksQuery,
  validateUpdateBook,
} from '../validation/books';
import {
  GoogleBooksError,
  searchGoogleBooks,
  type FetchLike,
} from '../services/googleBooks';

const RECENT_BOOKS_LIMIT = 6;
const UPDATABLE_COLUMNS = [
  'google_id',
  'title',
  'author',
  'description',
  'cover_url',
  'year',
  'status',
  'rating',
  'notes',
] as const;

function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 'SQLITE_CONSTRAINT_UNIQUE'
  );
}

export interface BooksRouterOptions {
  fetchFn?: FetchLike;
}

/**
 * Creates the /api/books router bound to the provided SQLite instance.
 */
export function createBooksRouter(
  db: Database.Database,
  options: BooksRouterOptions = {}
): Router {
  const router = Router();

  router.get('/search', async (req, res, next) => {
    const userId = req.userId!;
    const rawQuery = req.query.q;
    const query = typeof rawQuery === 'string' ? rawQuery.trim() : '';

    if (query.length === 0) {
      res.status(400).json({ error: 'Search query (q) is required' });
      return;
    }

    try {
      const items = await searchGoogleBooks(query, { fetchFn: options.fetchFn });

      let shelfIds = new Set<string>();
      if (items.length > 0) {
        const googleIds = Array.from(new Set(items.map((item) => item.google_id)));
        const placeholders = googleIds.map(() => '?').join(', ');
        const existingRows = db
          .prepare(
            `SELECT google_id FROM books WHERE user_id = ? AND google_id IN (${placeholders})`
          )
          .all(userId, ...googleIds) as Array<{ google_id: string }>;

        shelfIds = new Set(existingRows.map((row) => row.google_id));
      }

      const books = items.map((item) => ({
        ...item,
        alreadyOnShelf: shelfIds.has(item.google_id),
      }));

      res.status(200).json({ books });
    } catch (err) {
      if (err instanceof GoogleBooksError) {
        res.status(502).json({
          error: 'Could not search Google Books at the moment. Please try again later.',
        });
        return;
      }
      next(err);
    }
  });

  router.get('/stats', (req, res) => {
    const userId = req.userId!;
    const currentYear = String(new Date().getFullYear());

    const counts = db
      .prepare(
        `SELECT
          COUNT(*) AS totalCount,
          COALESCE(SUM(CASE WHEN status = ? THEN 1 ELSE 0 END), 0) AS readingCount,
          COALESCE(SUM(CASE WHEN status = ? AND strftime('%Y', COALESCE(updated_at, created_at)) = ? THEN 1 ELSE 0 END), 0) AS finishedThisYearCount
        FROM books
        WHERE user_id = ?`
      )
      .get('Reading', 'Finished', currentYear, userId) as {
      totalCount: number;
      readingCount: number;
      finishedThisYearCount: number;
    };

    const readingBooks = db
      .prepare(
        `SELECT * FROM books
        WHERE user_id = ? AND status = ?
        ORDER BY updated_at DESC, id DESC`
      )
      .all(userId, 'Reading') as Book[];

    const recentBooks = db
      .prepare(
        `SELECT * FROM books
        WHERE user_id = ?
        ORDER BY created_at DESC, id DESC
        LIMIT ?`
      )
      .all(userId, RECENT_BOOKS_LIMIT) as Book[];

    res.status(200).json({
      totalCount: counts.totalCount,
      readingCount: counts.readingCount,
      finishedThisYearCount: counts.finishedThisYearCount,
      readingBooks,
      recentBooks,
    });
  });

  router.get('/', (req, res) => {
    const userId = req.userId!;
    const parsedQuery = validateListBooksQuery(req.query as Record<string, unknown>);
    if (!parsedQuery.ok) {
      res.status(400).json({ error: parsedQuery.error });
      return;
    }

    const { status, search, page, limit } = parsedQuery.data;
    const conditions: string[] = ['user_id = ?'];
    const params: unknown[] = [userId];

    if (status !== undefined) {
      conditions.push('status = ?');
      params.push(status);
    }

    if (search !== undefined) {
      conditions.push("title LIKE ? ESCAPE '\\'");
      params.push(`%${escapeLikePattern(search)}%`);
    }

    const whereClause = conditions.join(' AND ');

    const countRow = db
      .prepare(`SELECT COUNT(*) AS total FROM books WHERE ${whereClause}`)
      .get(...params) as { total: number };

    const offset = (page - 1) * limit;
    const books = db
      .prepare(
        `SELECT * FROM books
        WHERE ${whereClause}
        ORDER BY created_at DESC, id DESC
        LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset) as Book[];

    res.status(200).json({
      books,
      total: countRow.total,
      page,
      limit,
      totalPages: Math.ceil(countRow.total / limit),
    });
  });

  router.post('/', (req, res) => {
    const userId = req.userId!;
    const parsedBody = validateCreateBook(req.body);
    if (!parsedBody.ok) {
      res.status(400).json({ error: parsedBody.error });
      return;
    }

    const data = parsedBody.data;

    if (data.google_id !== null) {
      const duplicate = db
        .prepare('SELECT id FROM books WHERE user_id = ? AND google_id = ?')
        .get(userId, data.google_id);

      if (duplicate) {
        res.status(409).json({
          error: 'A book with this google_id already exists in your bookshelf',
        });
        return;
      }
    }

    try {
      const result = db
        .prepare(
          `INSERT INTO books (
            user_id, google_id, title, author, description, cover_url, year, status, rating, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          userId,
          data.google_id,
          data.title,
          data.author,
          data.description,
          data.cover_url,
          data.year,
          data.status,
          data.rating,
          data.notes
        );

      const book = db
        .prepare('SELECT * FROM books WHERE id = ? AND user_id = ?')
        .get(result.lastInsertRowid, userId) as Book;

      res.status(201).json({ book });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        res.status(409).json({
          error: 'A book with this google_id already exists in your bookshelf',
        });
        return;
      }
      throw err;
    }
  });

  router.get('/:id', (req, res) => {
    const userId = req.userId!;
    const idResult = parsePositiveInt(req.params.id, 'id');
    if (!idResult.ok) {
      res.status(400).json({ error: idResult.error });
      return;
    }

    const book = db
      .prepare('SELECT * FROM books WHERE id = ? AND user_id = ?')
      .get(idResult.data, userId) as Book | undefined;

    if (!book) {
      res.status(404).json({ error: 'Book not found' });
      return;
    }

    res.status(200).json({ book });
  });

  router.patch('/:id', (req, res) => {
    const userId = req.userId!;
    const idResult = parsePositiveInt(req.params.id, 'id');
    if (!idResult.ok) {
      res.status(400).json({ error: idResult.error });
      return;
    }

    const parsedBody = validateUpdateBook(req.body);
    if (!parsedBody.ok) {
      res.status(400).json({ error: parsedBody.error });
      return;
    }

    const existing = db
      .prepare('SELECT * FROM books WHERE id = ? AND user_id = ?')
      .get(idResult.data, userId) as Book | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Book not found' });
      return;
    }

    const updates = parsedBody.data;
    const setClauses: string[] = [];
    const params: unknown[] = [];

    for (const column of UPDATABLE_COLUMNS) {
      const value = updates[column];
      if (value !== undefined) {
        setClauses.push(`${column} = ?`);
        params.push(value);
      }
    }
    setClauses.push("updated_at = datetime('now')");

    try {
      db.prepare(
        `UPDATE books SET ${setClauses.join(', ')} WHERE id = ? AND user_id = ?`
      ).run(...params, idResult.data, userId);

      const updatedBook = db
        .prepare('SELECT * FROM books WHERE id = ? AND user_id = ?')
        .get(idResult.data, userId) as Book;

      res.status(200).json({ book: updatedBook });
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        res.status(409).json({
          error: 'A book with this google_id already exists in your bookshelf',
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
      .prepare('DELETE FROM books WHERE id = ? AND user_id = ?')
      .run(idResult.data, userId);

    if (result.changes === 0) {
      res.status(404).json({ error: 'Book not found' });
      return;
    }

    res.status(200).json({ deleted: true, id: idResult.data });
  });

  return router;
}
