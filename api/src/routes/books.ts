import { Router, type NextFunction, type Request, type Response } from 'express';
import type Database from 'better-sqlite3';
import multer from 'multer';
import type {
  Book,
  BookCollectionRef,
  BookQuote,
  BookTagRef,
  BookWithRelations,
} from '../types';
import {
  parsePositiveInt,
  validateAddTag,
  validateCreateBook,
  validateCreateQuote,
  validateListBooksQuery,
  validateSetBookCollections,
  validateUpdateBook,
} from '../validation/books';
import {
  fetchOpenLibraryWorkDescription,
  GoogleBooksError,
  isValidOpenLibraryWorkKey,
  searchGoogleBooks,
  type FetchLike,
} from '../services/googleBooks';
import {
  createBooksCsvStream,
  importBooksFromCsv,
  MAX_CSV_BYTES,
} from '../services/csvBooks';
import {
  deleteLocalCoverIfPresent,
  InvalidCoverError,
  MAX_COVER_BYTES,
  resolveUploadDir,
  saveCoverBuffer,
} from '../services/uploads';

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
  'started_at',
  'finished_at',
  'page_count',
  'current_page',
] as const;

function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

function attachCollectionsAndTags(
  db: Database.Database,
  userId: number,
  books: Book[]
): BookWithRelations[] {
  if (books.length === 0) {
    return [];
  }

  const bookIds = books.map((b) => b.id);
  const placeholders = bookIds.map(() => '?').join(', ');

  const colRows = db
    .prepare(
      `SELECT bc.book_id, c.id, c.name
      FROM book_collections bc
      INNER JOIN collections c ON c.id = bc.collection_id AND c.user_id = ?
      WHERE bc.book_id IN (${placeholders})
      ORDER BY c.name ASC`
    )
    .all(userId, ...bookIds) as Array<{
    book_id: number;
    id: number;
    name: string;
  }>;

  const tagRows = db
    .prepare(
      `SELECT bt.book_id, t.id, t.name
      FROM book_tags bt
      INNER JOIN tags t ON t.id = bt.tag_id AND t.user_id = ?
      WHERE bt.book_id IN (${placeholders})
      ORDER BY t.name ASC`
    )
    .all(userId, ...bookIds) as Array<{
    book_id: number;
    id: number;
    name: string;
  }>;

  const collectionsByBook = new Map<number, BookCollectionRef[]>();
  for (const row of colRows) {
    const list = collectionsByBook.get(row.book_id) ?? [];
    list.push({ id: row.id, name: row.name });
    collectionsByBook.set(row.book_id, list);
  }

  const tagsByBook = new Map<number, BookTagRef[]>();
  for (const row of tagRows) {
    const list = tagsByBook.get(row.book_id) ?? [];
    list.push({ id: row.id, name: row.name });
    tagsByBook.set(row.book_id, list);
  }

  return books.map((book) => ({
    ...book,
    collections: collectionsByBook.get(book.id) ?? [],
    tags: tagsByBook.get(book.id) ?? [],
  }));
}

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
  uploadDir?: string;
}

function handleSingleFileUpload(
  fieldName: string,
  maxBytes: number,
  tooLargeMessage: string
) {
  const uploader = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes },
  }).single(fieldName);

  return (req: Request, res: Response, next: NextFunction) => {
    uploader(req, res, (err: unknown) => {
      if (!err) {
        next();
        return;
      }
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: tooLargeMessage });
        return;
      }
      res.status(400).json({ error: 'Invalid file upload' });
    });
  };
}

/**
 * Creates the /api/books router bound to the provided SQLite instance.
 */
export function createBooksRouter(
  db: Database.Database,
  options: BooksRouterOptions = {}
): Router {
  const router = Router();
  const uploadDir = options.uploadDir ?? resolveUploadDir();

  router.get('/export', (req, res) => {
    const userId = req.userId!;
    const books = db
      .prepare(
        `SELECT * FROM books
        WHERE user_id = ?
        ORDER BY created_at DESC, id DESC`
      )
      .all(userId) as Book[];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="bookshelf-export.csv"'
    );

    const stream = createBooksCsvStream(books);
    stream.pipe(res);
  });

  router.post(
    '/import',
    handleSingleFileUpload('file', MAX_CSV_BYTES, 'CSV file must be 2 MB or smaller'),
    (req, res) => {
      const userId = req.userId!;
      if (!req.file) {
        res.status(400).json({ error: 'Please upload a CSV file' });
        return;
      }

      const lowerName = req.file.originalname.toLowerCase();
      const lowerMime = req.file.mimetype.toLowerCase();
      const looksCsv =
        lowerName.endsWith('.csv') ||
        lowerMime.includes('csv') ||
        lowerMime === 'text/plain' ||
        lowerMime === 'application/vnd.ms-excel';

      if (!looksCsv) {
        res.status(400).json({ error: 'Only CSV files are supported' });
        return;
      }

      try {
        const summary = importBooksFromCsv(db, userId, req.file.buffer);
        res.status(200).json(summary);
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Could not import CSV file.',
        });
      }
    }
  );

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

  router.get('/search/details', async (req, res, next) => {
    const rawKey = req.query.key;
    const workKey = typeof rawKey === 'string' ? rawKey.trim() : '';

    if (!isValidOpenLibraryWorkKey(workKey)) {
      res.status(400).json({ error: 'A valid Open Library work key is required' });
      return;
    }

    try {
      const description = await fetchOpenLibraryWorkDescription(workKey, {
        fetchFn: options.fetchFn,
      });
      res.status(200).json({ description });
    } catch (err) {
      if (err instanceof GoogleBooksError) {
        res.status(502).json({
          error: 'Could not load book summary at the moment. Please try again later.',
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
          COALESCE(SUM(CASE WHEN status = ? AND strftime('%Y', COALESCE(finished_at, updated_at, created_at)) = ? THEN 1 ELSE 0 END), 0) AS finishedThisYearCount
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

    const { status, search, collection_id, tag_id, tag, page, limit } =
      parsedQuery.data;

    // Build SQL params in exact clause order (JOINs first, then WHERE)
    const joinParams: unknown[] = [];
    const whereParams: unknown[] = [userId];
    const joinClauses: string[] = [];
    const whereClauses: string[] = ['books.user_id = ?'];

    if (collection_id !== undefined) {
      joinClauses.push(
        'INNER JOIN book_collections bc ON bc.book_id = books.id AND bc.collection_id = ?',
        'INNER JOIN collections c ON c.id = bc.collection_id AND c.user_id = ?'
      );
      joinParams.push(collection_id, userId);
    }

    if (tag_id !== undefined || tag !== undefined) {
      joinClauses.push(
        'INNER JOIN book_tags bt ON bt.book_id = books.id',
        'INNER JOIN tags t ON t.id = bt.tag_id AND t.user_id = ?'
      );
      joinParams.push(userId);
      if (tag_id !== undefined) {
        whereClauses.push('t.id = ?');
        whereParams.push(tag_id);
      }
      if (tag !== undefined) {
        whereClauses.push('t.name = ?');
        whereParams.push(tag);
      }
    }

    if (status !== undefined) {
      whereClauses.push('books.status = ?');
      whereParams.push(status);
    }

    if (search !== undefined) {
      whereClauses.push("books.title LIKE ? ESCAPE '\\'");
      whereParams.push(`%${escapeLikePattern(search)}%`);
    }

    const joinSql = joinClauses.join(' ');
    const whereSql = whereClauses.join(' AND ');
    const queryParams = [...joinParams, ...whereParams];

    const countRow = db
      .prepare(
        `SELECT COUNT(DISTINCT books.id) AS total
        FROM books
        ${joinSql}
        WHERE ${whereSql}`
      )
      .get(...queryParams) as { total: number };

    const offset = (page - 1) * limit;
    const rawBooks = db
      .prepare(
        `SELECT DISTINCT books.*
        FROM books
        ${joinSql}
        WHERE ${whereSql}
        ORDER BY books.created_at DESC, books.id DESC
        LIMIT ? OFFSET ?`
      )
      .all(...queryParams, limit, offset) as Book[];

    const books = attachCollectionsAndTags(db, userId, rawBooks);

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

    /**
     * Status transition defaults on creation:
     * - Want to read: current_page defaults to 0, finished_at is null unless explicitly provided.
     * - Reading: keeps current_page, auto-sets started_at to today if empty, clears finished_at.
     * - Finished: sets current_page = page_count (100%) if page_count is known and current_page was not explicitly set,
     *   auto-sets finished_at to today if empty, and backfills started_at = finished_at if empty.
     */
    const data = parsedBody.data;
    const today = getTodayDateString();
    const explicitCurrentPage =
      typeof req.body === 'object' &&
      req.body !== null &&
      'current_page' in req.body;

    if (data.status === 'Reading') {
      if (data.started_at === null) {
        data.started_at = today;
      }
      data.finished_at = null;
    } else if (data.status === 'Finished') {
      if (data.finished_at === null) {
        data.finished_at = today;
      }
      if (data.started_at === null) {
        data.started_at = data.finished_at;
      }
      if (!explicitCurrentPage && data.page_count !== null) {
        data.current_page = data.page_count;
      }
    }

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
            user_id, google_id, title, author, description, cover_url, year, status, rating, notes, started_at, finished_at, page_count, current_page
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
          data.notes,
          data.started_at,
          data.finished_at,
          data.page_count,
          data.current_page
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

    const [bookWithRelations] = attachCollectionsAndTags(db, userId, [book]);
    res.status(200).json({ book: bookWithRelations });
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

    /**
     * Status transition rules on update:
     * - Want to read: resets current_page = 0 and finished_at = null unless explicitly provided.
     * - Reading: keeps existing current_page, sets started_at = today if empty, clears finished_at = null.
     * - Finished: sets current_page = page_count (100%) if page_count is known and current_page not explicitly sent;
     *   sets finished_at = today if empty; sets started_at = finished_at if started_at is empty.
     */
    const updates = { ...parsedBody.data };
    const effectivePageCount =
      updates.page_count !== undefined ? updates.page_count : existing.page_count;

    if (updates.status !== undefined) {
      const today = getTodayDateString();
      if (updates.status === 'Want to read') {
        if (updates.current_page === undefined) {
          updates.current_page = 0;
        }
        if (updates.finished_at === undefined) {
          updates.finished_at = null;
        }
      } else if (updates.status === 'Reading') {
        if (updates.started_at === undefined && existing.started_at === null) {
          updates.started_at = today;
        }
        if (updates.finished_at === undefined) {
          updates.finished_at = null;
        }
      } else if (updates.status === 'Finished') {
        const resolvedFinishedAt =
          updates.finished_at !== undefined
            ? updates.finished_at
            : existing.finished_at ?? today;
        if (updates.finished_at === undefined && existing.finished_at === null) {
          updates.finished_at = resolvedFinishedAt;
        }
        if (
          updates.started_at === undefined &&
          existing.started_at === null &&
          resolvedFinishedAt !== null
        ) {
          updates.started_at = resolvedFinishedAt;
        }
        if (updates.current_page === undefined && effectivePageCount !== null) {
          updates.current_page = effectivePageCount;
        }
      }
    }

    const effectiveCurrentPage =
      updates.current_page !== undefined
        ? updates.current_page
        : existing.current_page;

    if (
      effectivePageCount !== null &&
      effectiveCurrentPage > effectivePageCount
    ) {
      res.status(400).json({
        error: `current_page (${effectiveCurrentPage}) cannot exceed page_count (${effectivePageCount})`,
      });
      return;
    }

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

    const existing = db
      .prepare('SELECT id, cover_url FROM books WHERE id = ? AND user_id = ?')
      .get(idResult.data, userId) as { id: number; cover_url: string | null } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Book not found' });
      return;
    }

    db.prepare('DELETE FROM books WHERE id = ? AND user_id = ?').run(
      idResult.data,
      userId
    );
    deleteLocalCoverIfPresent(existing.cover_url, uploadDir);

    res.status(200).json({ deleted: true, id: idResult.data });
  });

  router.post(
    '/:id/cover',
    handleSingleFileUpload(
      'cover',
      MAX_COVER_BYTES,
      'Cover image must be 2 MB or smaller'
    ),
    (req, res) => {
      const userId = req.userId!;
      const idResult = parsePositiveInt(req.params.id, 'id');
      if (!idResult.ok) {
        res.status(400).json({ error: idResult.error });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'Cover image file is required' });
        return;
      }

      const existing = db
        .prepare('SELECT * FROM books WHERE id = ? AND user_id = ?')
        .get(idResult.data, userId) as Book | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Book not found' });
        return;
      }

      try {
        const saved = saveCoverBuffer(req.file.buffer, uploadDir);
        db.prepare(
          "UPDATE books SET cover_url = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?"
        ).run(saved.coverUrl, idResult.data, userId);

        deleteLocalCoverIfPresent(existing.cover_url, uploadDir);

        const updated = db
          .prepare('SELECT * FROM books WHERE id = ? AND user_id = ?')
          .get(idResult.data, userId) as Book;
        const [bookWithRelations] = attachCollectionsAndTags(db, userId, [updated]);

        res.status(200).json({ book: bookWithRelations });
      } catch (err) {
        if (err instanceof InvalidCoverError) {
          res.status(400).json({ error: err.message });
          return;
        }
        throw err;
      }
    }
  );

  router.get('/:id/quotes', (req, res) => {
    const userId = req.userId!;
    const bookIdResult = parsePositiveInt(req.params.id, 'id');
    if (!bookIdResult.ok) {
      res.status(400).json({ error: bookIdResult.error });
      return;
    }

    const ownedBook = db
      .prepare('SELECT id FROM books WHERE id = ? AND user_id = ?')
      .get(bookIdResult.data, userId);

    if (!ownedBook) {
      res.status(404).json({ error: 'Book not found' });
      return;
    }

    const quotes = db
      .prepare(
        `SELECT * FROM book_quotes
        WHERE book_id = ? AND user_id = ?
        ORDER BY created_at DESC, id DESC`
      )
      .all(bookIdResult.data, userId) as BookQuote[];

    res.status(200).json({ quotes });
  });

  router.post('/:id/quotes', (req, res) => {
    const userId = req.userId!;
    const bookIdResult = parsePositiveInt(req.params.id, 'id');
    if (!bookIdResult.ok) {
      res.status(400).json({ error: bookIdResult.error });
      return;
    }

    const parsedBody = validateCreateQuote(req.body);
    if (!parsedBody.ok) {
      res.status(400).json({ error: parsedBody.error });
      return;
    }

    const ownedBook = db
      .prepare('SELECT id FROM books WHERE id = ? AND user_id = ?')
      .get(bookIdResult.data, userId);

    if (!ownedBook) {
      res.status(404).json({ error: 'Book not found' });
      return;
    }

    const { content, page_number } = parsedBody.data;
    const result = db
      .prepare(
        'INSERT INTO book_quotes (book_id, user_id, content, page_number) VALUES (?, ?, ?, ?)'
      )
      .run(bookIdResult.data, userId, content, page_number);

    const quote = db
      .prepare('SELECT * FROM book_quotes WHERE id = ? AND user_id = ?')
      .get(result.lastInsertRowid, userId) as BookQuote;

    res.status(201).json({ quote });
  });

  router.delete('/:id/quotes/:quoteId', (req, res) => {
    const userId = req.userId!;
    const bookIdResult = parsePositiveInt(req.params.id, 'id');
    if (!bookIdResult.ok) {
      res.status(400).json({ error: bookIdResult.error });
      return;
    }

    const quoteIdResult = parsePositiveInt(req.params.quoteId, 'quoteId');
    if (!quoteIdResult.ok) {
      res.status(400).json({ error: quoteIdResult.error });
      return;
    }

    const result = db
      .prepare(
        'DELETE FROM book_quotes WHERE id = ? AND book_id = ? AND user_id = ?'
      )
      .run(quoteIdResult.data, bookIdResult.data, userId);

    if (result.changes === 0) {
      res.status(404).json({ error: 'Quote not found' });
      return;
    }

    res.status(200).json({ deleted: true, id: quoteIdResult.data });
  });

  router.put('/:id/collections', (req, res) => {
    const userId = req.userId!;
    const bookIdResult = parsePositiveInt(req.params.id, 'id');
    if (!bookIdResult.ok) {
      res.status(400).json({ error: bookIdResult.error });
      return;
    }

    const parsedIds = validateSetBookCollections(req.body);
    if (!parsedIds.ok) {
      res.status(400).json({ error: parsedIds.error });
      return;
    }

    const ownedBook = db
      .prepare('SELECT id FROM books WHERE id = ? AND user_id = ?')
      .get(bookIdResult.data, userId);

    if (!ownedBook) {
      res.status(404).json({ error: 'Book not found' });
      return;
    }

    const collectionIds = parsedIds.data;
    if (collectionIds.length > 0) {
      const placeholders = collectionIds.map(() => '?').join(', ');
      const ownedCollections = db
        .prepare(
          `SELECT id FROM collections WHERE user_id = ? AND id IN (${placeholders})`
        )
        .all(userId, ...collectionIds) as Array<{ id: number }>;

      if (ownedCollections.length !== collectionIds.length) {
        res.status(404).json({ error: 'One or more collections were not found' });
        return;
      }
    }

    const replaceCollections = db.transaction((ids: number[]) => {
      db.prepare('DELETE FROM book_collections WHERE book_id = ?').run(
        bookIdResult.data
      );
      const insertStmt = db.prepare(
        'INSERT OR IGNORE INTO book_collections (book_id, collection_id) VALUES (?, ?)'
      );
      for (const colId of ids) {
        insertStmt.run(bookIdResult.data, colId);
      }
    });

    replaceCollections(collectionIds);

    const collections = db
      .prepare(
        `SELECT c.id, c.name
        FROM book_collections bc
        INNER JOIN collections c ON c.id = bc.collection_id AND c.user_id = ?
        WHERE bc.book_id = ?
        ORDER BY c.name ASC`
      )
      .all(userId, bookIdResult.data) as BookCollectionRef[];

    res.status(200).json({ collections });
  });

  router.post('/:id/tags', (req, res) => {
    const userId = req.userId!;
    const bookIdResult = parsePositiveInt(req.params.id, 'id');
    if (!bookIdResult.ok) {
      res.status(400).json({ error: bookIdResult.error });
      return;
    }

    const parsedTag = validateAddTag(req.body);
    if (!parsedTag.ok) {
      res.status(400).json({ error: parsedTag.error });
      return;
    }

    const ownedBook = db
      .prepare('SELECT id FROM books WHERE id = ? AND user_id = ?')
      .get(bookIdResult.data, userId);

    if (!ownedBook) {
      res.status(404).json({ error: 'Book not found' });
      return;
    }

    const tagName = parsedTag.data;
    db.prepare('INSERT OR IGNORE INTO tags (user_id, name) VALUES (?, ?)').run(
      userId,
      tagName
    );
    const tagRow = db
      .prepare('SELECT id, name FROM tags WHERE user_id = ? AND name = ?')
      .get(userId, tagName) as BookTagRef;

    db.prepare(
      'INSERT OR IGNORE INTO book_tags (book_id, tag_id) VALUES (?, ?)'
    ).run(bookIdResult.data, tagRow.id);

    const tags = db
      .prepare(
        `SELECT t.id, t.name
        FROM book_tags bt
        INNER JOIN tags t ON t.id = bt.tag_id AND t.user_id = ?
        WHERE bt.book_id = ?
        ORDER BY t.name ASC`
      )
      .all(userId, bookIdResult.data) as BookTagRef[];

    res.status(201).json({ tag: tagRow, tags });
  });

  router.delete('/:id/tags/:tagId', (req, res) => {
    const userId = req.userId!;
    const bookIdResult = parsePositiveInt(req.params.id, 'id');
    if (!bookIdResult.ok) {
      res.status(400).json({ error: bookIdResult.error });
      return;
    }

    const tagIdResult = parsePositiveInt(req.params.tagId, 'tagId');
    if (!tagIdResult.ok) {
      res.status(400).json({ error: tagIdResult.error });
      return;
    }

    const ownedBook = db
      .prepare('SELECT id FROM books WHERE id = ? AND user_id = ?')
      .get(bookIdResult.data, userId);

    if (!ownedBook) {
      res.status(404).json({ error: 'Book not found' });
      return;
    }

    const result = db
      .prepare('DELETE FROM book_tags WHERE book_id = ? AND tag_id = ?')
      .run(bookIdResult.data, tagIdResult.data);

    if (result.changes === 0) {
      res.status(404).json({ error: 'Tag not found on this book' });
      return;
    }

    db.prepare(
      `DELETE FROM tags
      WHERE id = ? AND user_id = ?
        AND NOT EXISTS (SELECT 1 FROM book_tags WHERE tag_id = ?)`
    ).run(tagIdResult.data, userId, tagIdResult.data);

    res.status(200).json({ deleted: true, id: tagIdResult.data });
  });

  return router;
}
