import { Router } from 'express';
import type Database from 'better-sqlite3';
import type { ReadingGoalResponse } from '../types';

const DEFAULT_TARGET_BOOKS = 12;
const MIN_YEAR = 1900;
const MAX_YEAR = 2100;
const MIN_TARGET = 1;
const MAX_TARGET = 1000;

function parseGoalYear(raw: string): number | null {
  if (!/^\d{4}$/.test(raw.trim())) {
    return null;
  }
  const year = Number(raw.trim());
  if (year < MIN_YEAR || year > MAX_YEAR) {
    return null;
  }
  return year;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function computeGoalProgress(
  year: number,
  targetBooks: number,
  finishedCount: number,
  now: Date = new Date()
): ReadingGoalResponse {
  const remaining = Math.max(0, targetBooks - finishedCount);
  const currentYear = now.getFullYear();

  let expectedByNow: number;
  if (year < currentYear) {
    expectedByNow = targetBooks;
  } else if (year > currentYear) {
    expectedByNow = 0;
  } else {
    const startOfYear = new Date(year, 0, 1);
    const dayOfYear =
      Math.floor((now.getTime() - startOfYear.getTime()) / 86_400_000) + 1;
    const totalDays = isLeapYear(year) ? 366 : 365;
    expectedByNow = Math.floor(targetBooks * (dayOfYear / totalDays));
  }

  if (finishedCount >= targetBooks) {
    return {
      year,
      target_books: targetBooks,
      finished_count: finishedCount,
      remaining: 0,
      expected_by_now: expectedByNow,
      on_track: true,
      status_message: 'Goal reached for this year!',
    };
  }

  if (finishedCount >= expectedByNow) {
    return {
      year,
      target_books: targetBooks,
      finished_count: finishedCount,
      remaining,
      expected_by_now: expectedByNow,
      on_track: true,
      status_message: 'You are on track for this year.',
    };
  }

  const behind = expectedByNow - finishedCount;
  return {
    year,
    target_books: targetBooks,
    finished_count: finishedCount,
    remaining,
    expected_by_now: expectedByNow,
    on_track: false,
    status_message: `${behind} ${behind === 1 ? 'book' : 'books'} behind schedule. You can catch up!`,
  };
}

function loadGoalSummary(
  db: Database.Database,
  userId: number,
  year: number
): ReadingGoalResponse {
  const goalRow = db
    .prepare('SELECT target_books FROM reading_goals WHERE user_id = ? AND year = ?')
    .get(userId, year) as { target_books: number } | undefined;

  const targetBooks = goalRow ? goalRow.target_books : DEFAULT_TARGET_BOOKS;

  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS finished_count
      FROM books
      WHERE user_id = ?
        AND status = ?
        AND strftime('%Y', COALESCE(finished_at, updated_at, created_at)) = ?`
    )
    .get(userId, 'Finished', String(year)) as { finished_count: number };

  return computeGoalProgress(year, targetBooks, countRow.finished_count);
}

/**
 * Creates the /api/goals router bound to the provided SQLite instance.
 */
export function createGoalsRouter(db: Database.Database): Router {
  const router = Router();

  router.get('/:year', (req, res) => {
    const year = parseGoalYear(req.params.year);
    if (year === null) {
      res.status(400).json({ error: 'Year must be a valid 4-digit year (1900-2100)' });
      return;
    }

    res.status(200).json(loadGoalSummary(db, req.userId!, year));
  });

  router.put('/:year', (req, res) => {
    const year = parseGoalYear(req.params.year);
    if (year === null) {
      res.status(400).json({ error: 'Year must be a valid 4-digit year (1900-2100)' });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    const target = body?.target_books;
    if (
      typeof target !== 'number' ||
      !Number.isInteger(target) ||
      target < MIN_TARGET ||
      target > MAX_TARGET
    ) {
      res.status(400).json({
        error: `target_books must be an integer between ${MIN_TARGET} and ${MAX_TARGET}`,
      });
      return;
    }

    db.prepare(
      `INSERT INTO reading_goals (user_id, year, target_books)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id, year) DO UPDATE SET target_books = excluded.target_books`
    ).run(req.userId!, year, target);

    res.status(200).json(loadGoalSummary(db, req.userId!, year));
  });

  return router;
}
