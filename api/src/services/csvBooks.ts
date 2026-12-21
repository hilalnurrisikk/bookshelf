import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify';
import type Database from 'better-sqlite3';
import type { Book, BookStatus } from '../types';
import { MAX_NOTES_LENGTH } from '../validation/books';

export const MAX_CSV_BYTES = 2 * 1024 * 1024;

export interface CsvImportFailure {
  row: number;
  reason: string;
}

export interface CsvImportSummary {
  added: number;
  duplicates: number;
  failed: CsvImportFailure[];
}

export const EXPORT_CSV_COLUMNS = [
  'title',
  'author',
  'published_year',
  'status',
  'rating',
  'page_count',
  'current_page',
  'started_at',
  'finished_at',
  'notes',
  'cover_url',
] as const;

/**
 * Creates a readable CSV stream of the user's books using csv-stringify.
 */
export function createBooksCsvStream(books: Book[]) {
  const rows = books.map((book) => ({
    title: book.title,
    author: book.author ?? '',
    published_year: book.year ?? '',
    status: book.status,
    rating: book.rating ?? '',
    page_count: book.page_count ?? '',
    current_page: book.current_page ?? 0,
    started_at: book.started_at ?? '',
    finished_at: book.finished_at ?? '',
    notes: book.notes ?? '',
    cover_url: book.cover_url ?? '',
  }));

  return stringify(rows, {
    header: true,
    columns: [...EXPORT_CSV_COLUMNS],
  });
}

function getField(
  record: Record<string, string>,
  candidates: readonly string[]
): string {
  for (const key of Object.keys(record)) {
    const normalized = key.trim().toLowerCase();
    if (candidates.includes(normalized)) {
      const value = record[key];
      if (typeof value === 'string' && value.trim().length > 0) {
        return value.trim();
      }
    }
  }
  return '';
}

function normalizeStatus(raw: string): BookStatus | null {
  if (!raw) return 'Want to read';
  const lower = raw.trim().toLowerCase();
  if (lower === 'finished' || lower === 'read') return 'Finished';
  if (lower === 'reading' || lower === 'currently-reading' || lower === 'currently reading') {
    return 'Reading';
  }
  if (lower === 'want to read' || lower === 'to-read' || lower === 'want_to_read') {
    return 'Want to read';
  }
  return null;
}

function normalizeDate(raw: string): string | null | 'INVALID' {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/\//g, '-');
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(cleaned);
  if (!match) return 'INVALID';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return 'INVALID';
  }
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

function duplicateKey(title: string, author: string | null): string {
  return `${title.trim().toLowerCase()}::${(author ?? '').trim().toLowerCase()}`;
}

/**
 * Parses a Bookshelf or Goodreads CSV export and inserts valid non-duplicate rows.
 */
export function importBooksFromCsv(
  db: Database.Database,
  userId: number,
  buffer: Buffer
): CsvImportSummary {
  let records: Array<Record<string, string>>;
  try {
    records = parse(buffer, {
      columns: true,
      skip_empty_lines: true,
      relax_column_count: true,
      bom: true,
      trim: false,
    }) as Array<Record<string, string>>;
  } catch {
    throw new Error('Could not parse CSV file. Please upload a valid CSV.');
  }

  const existingRows = db
    .prepare('SELECT title, author FROM books WHERE user_id = ?')
    .all(userId) as Array<{ title: string; author: string | null }>;

  const seenKeys = new Set<string>(
    existingRows.map((row) => duplicateKey(row.title, row.author))
  );

  const insertStmt = db.prepare(
    `INSERT INTO books (
      user_id, title, author, year, status, rating, page_count, current_page, started_at, finished_at, notes, cover_url
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  let added = 0;
  let duplicates = 0;
  const failed: CsvImportFailure[] = [];

  for (let i = 0; i < records.length; i++) {
    const rowNumber = i + 2; // 1-indexed including header row
    const record = records[i];

    const title = getField(record, ['title']);
    if (!title) {
      failed.push({ row: rowNumber, reason: 'Title is required' });
      continue;
    }

    const author = getField(record, ['author']) || null;
    const key = duplicateKey(title, author);
    if (seenKeys.has(key)) {
      duplicates += 1;
      continue;
    }

    const rawStatus = getField(record, ['status', 'exclusive shelf']);
    const status = normalizeStatus(rawStatus);
    if (!status) {
      failed.push({ row: rowNumber, reason: `Invalid status "${rawStatus}"` });
      continue;
    }

    const rawRating = getField(record, ['rating', 'my rating']);
    let rating: number | null = null;
    if (rawRating && rawRating !== '0') {
      const parsedRating = Number(rawRating);
      if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
        failed.push({ row: rowNumber, reason: `Invalid rating "${rawRating}"` });
        continue;
      }
      rating = parsedRating;
    }

    const rawYear = getField(record, [
      'published_year',
      'year',
      'year published',
      'original publication year',
    ]);
    let year: number | null = null;
    if (rawYear) {
      const parsedYear = Number(rawYear);
      if (!Number.isInteger(parsedYear) || parsedYear < 0 || parsedYear > 9999) {
        failed.push({ row: rowNumber, reason: `Invalid year "${rawYear}"` });
        continue;
      }
      year = parsedYear;
    }

    const rawPages = getField(record, ['page_count', 'number of pages']);
    let pageCount: number | null = null;
    if (rawPages) {
      const parsedPages = Number(rawPages);
      if (!Number.isInteger(parsedPages) || parsedPages < 1) {
        failed.push({ row: rowNumber, reason: `Invalid page count "${rawPages}"` });
        continue;
      }
      pageCount = parsedPages;
    }

    const rawCurrentPage = getField(record, ['current_page']);
    let currentPage = 0;
    if (rawCurrentPage) {
      const parsedCur = Number(rawCurrentPage);
      if (!Number.isInteger(parsedCur) || parsedCur < 0) {
        failed.push({
          row: rowNumber,
          reason: `Invalid current_page "${rawCurrentPage}"`,
        });
        continue;
      }
      if (pageCount !== null && parsedCur > pageCount) {
        failed.push({
          row: rowNumber,
          reason: 'current_page cannot exceed page_count',
        });
        continue;
      }
      currentPage = parsedCur;
    } else if (status === 'Finished' && pageCount !== null) {
      currentPage = pageCount;
    }

    const rawStarted = getField(record, ['started_at']);
    const startedAt = normalizeDate(rawStarted);
    if (startedAt === 'INVALID') {
      failed.push({ row: rowNumber, reason: `Invalid started_at "${rawStarted}"` });
      continue;
    }

    const rawFinished = getField(record, ['finished_at', 'date read']);
    const finishedAt = normalizeDate(rawFinished);
    if (finishedAt === 'INVALID') {
      failed.push({ row: rowNumber, reason: `Invalid finished_at "${rawFinished}"` });
      continue;
    }

    const rawNotes = getField(record, ['notes', 'my review']);
    if (rawNotes.length > MAX_NOTES_LENGTH) {
      failed.push({
        row: rowNumber,
        reason: `Notes exceed ${MAX_NOTES_LENGTH} characters`,
      });
      continue;
    }
    const notes = rawNotes || null;
    const coverUrl = getField(record, ['cover_url']) || null;

    insertStmt.run(
      userId,
      title,
      author,
      year,
      status,
      rating,
      pageCount,
      currentPage,
      startedAt,
      finishedAt,
      notes,
      coverUrl
    );
    seenKeys.add(key);
    added += 1;
  }

  return { added, duplicates, failed };
}
