import { Router } from 'express';
import type Database from 'better-sqlite3';
import type { AuthorStat, MonthlyStat, StatsResponse } from '../types';

const MIN_YEAR = 1900;
const MAX_YEAR = 2100;

const MONTHS: ReadonlyArray<{ month: number; label: string; short: string }> = [
  { month: 1, label: 'Jan', short: 'J' },
  { month: 2, label: 'Feb', short: 'F' },
  { month: 3, label: 'Mar', short: 'M' },
  { month: 4, label: 'Apr', short: 'A' },
  { month: 5, label: 'May', short: 'M' },
  { month: 6, label: 'Jun', short: 'J' },
  { month: 7, label: 'Jul', short: 'J' },
  { month: 8, label: 'Aug', short: 'A' },
  { month: 9, label: 'Sep', short: 'S' },
  { month: 10, label: 'Oct', short: 'O' },
  { month: 11, label: 'Nov', short: 'N' },
  { month: 12, label: 'Dec', short: 'D' },
];

function parseRequestedYear(raw: unknown, fallbackYear: number): number | null {
  if (raw === undefined || raw === '') {
    return fallbackYear;
  }
  if (typeof raw !== 'string' || !/^\d{4}$/.test(raw.trim())) {
    return null;
  }
  const parsed = Number(raw.trim());
  if (parsed < MIN_YEAR || parsed > MAX_YEAR) {
    return null;
  }
  return parsed;
}

/**
 * Creates the /api/stats router backed purely by SQL aggregate queries.
 */
export function createStatsRouter(db: Database.Database): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const userId = req.userId!;
    const currentYear = new Date().getFullYear();
    const year = parseRequestedYear(req.query.year, currentYear);

    if (year === null) {
      res.status(400).json({ error: 'year must be a valid 4-digit year (1900-2100)' });
      return;
    }

    const yearStr = String(year);

    // 1. Summary aggregates in a single SQL query
    const summary = db
      .prepare(
        `SELECT
          COUNT(*) AS total_books,
          COALESCE(SUM(CASE WHEN status = ? AND strftime('%Y', COALESCE(finished_at, updated_at, created_at)) = ? THEN 1 ELSE 0 END), 0) AS books_finished,
          COALESCE(SUM(CASE WHEN strftime('%Y', created_at) = ? THEN 1 ELSE 0 END), 0) AS books_added,
          COALESCE(SUM(CASE WHEN status = ? AND strftime('%Y', COALESCE(finished_at, updated_at, created_at)) = ? THEN COALESCE(page_count, 0) ELSE 0 END), 0) AS pages_read,
          ROUND(AVG(rating), 1) AS average_rating
        FROM books
        WHERE user_id = ?`
      )
      .get('Finished', yearStr, yearStr, 'Finished', yearStr, userId) as {
      total_books: number;
      books_finished: number;
      books_added: number;
      pages_read: number;
      average_rating: number | null;
    };

    // 2. Monthly finished & added aggregates
    const finishedMonthlyRows = db
      .prepare(
        `SELECT
          CAST(strftime('%m', COALESCE(finished_at, updated_at, created_at)) AS INTEGER) AS month,
          COUNT(*) AS count
        FROM books
        WHERE user_id = ?
          AND status = ?
          AND strftime('%Y', COALESCE(finished_at, updated_at, created_at)) = ?
        GROUP BY month`
      )
      .all(userId, 'Finished', yearStr) as Array<{ month: number; count: number }>;

    const addedMonthlyRows = db
      .prepare(
        `SELECT
          CAST(strftime('%m', created_at) AS INTEGER) AS month,
          COUNT(*) AS count
        FROM books
        WHERE user_id = ?
          AND strftime('%Y', created_at) = ?
        GROUP BY month`
      )
      .all(userId, yearStr) as Array<{ month: number; count: number }>;

    const finishedByMonth = new Map(
      finishedMonthlyRows.map((row) => [row.month, row.count])
    );
    const addedByMonth = new Map(
      addedMonthlyRows.map((row) => [row.month, row.count])
    );

    const monthly: MonthlyStat[] = MONTHS.map((m) => ({
      month: m.month,
      label: m.label,
      short: m.short,
      finished: finishedByMonth.get(m.month) ?? 0,
      added: addedByMonth.get(m.month) ?? 0,
    }));

    // 3. Shelf breakdown by status (GROUP BY status)
    const statusRows = db
      .prepare(
        `SELECT status, COUNT(*) AS count
        FROM books
        WHERE user_id = ?
        GROUP BY status`
      )
      .all(userId) as Array<{ status: string; count: number }>;

    const statusMap = new Map(statusRows.map((r) => [r.status, r.count]));
    const by_status = {
      finished: statusMap.get('Finished') ?? 0,
      reading: statusMap.get('Reading') ?? 0,
      want_to_read: statusMap.get('Want to read') ?? 0,
    };

    // 4. Top 5 authors (GROUP BY author ORDER BY count DESC LIMIT 5)
    const top_authors = db
      .prepare(
        `SELECT TRIM(author) AS author, COUNT(*) AS count
        FROM books
        WHERE user_id = ? AND author IS NOT NULL AND TRIM(author) != ''
        GROUP BY TRIM(author)
        ORDER BY count DESC, author ASC
        LIMIT 5`
      )
      .all(userId) as AuthorStat[];

    // 5. Available years (always includes current year and previous year)
    const yearRows = db
      .prepare(
        `SELECT DISTINCT CAST(yr AS INTEGER) AS year FROM (
          SELECT strftime('%Y', created_at) AS yr FROM books WHERE user_id = ?
          UNION
          SELECT strftime('%Y', finished_at) AS yr FROM books WHERE user_id = ? AND finished_at IS NOT NULL
        )
        WHERE yr IS NOT NULL`
      )
      .all(userId, userId) as Array<{ year: number }>;

    const yearSet = new Set<number>([currentYear, currentYear - 1]);
    for (const row of yearRows) {
      if (Number.isInteger(row.year) && row.year >= MIN_YEAR && row.year <= MAX_YEAR) {
        yearSet.add(row.year);
      }
    }
    const available_years = Array.from(yearSet).sort((a, b) => b - a);

    const payload: StatsResponse = {
      year,
      total_books: summary.total_books,
      books_finished: summary.books_finished,
      books_added: summary.books_added,
      pages_read: summary.pages_read,
      average_rating: summary.average_rating,
      monthly,
      by_status,
      top_authors,
      available_years,
    };

    res.status(200).json(payload);
  });

  return router;
}
