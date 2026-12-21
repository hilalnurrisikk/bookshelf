import { Router } from 'express';
import type Database from 'better-sqlite3';
import type { TagSummary } from '../types';

/**
 * Creates the /api/tags router bound to the provided SQLite instance.
 */
export function createTagsRouter(db: Database.Database): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const userId = req.userId!;
    const tags = db
      .prepare(
        `SELECT t.id, t.name, COUNT(bt.book_id) AS book_count
        FROM tags t
        INNER JOIN book_tags bt ON bt.tag_id = t.id
        INNER JOIN books b ON b.id = bt.book_id AND b.user_id = ?
        WHERE t.user_id = ?
        GROUP BY t.id, t.name
        HAVING COUNT(bt.book_id) > 0
        ORDER BY book_count DESC, t.name ASC`
      )
      .all(userId, userId) as TagSummary[];

    res.status(200).json({ tags });
  });

  return router;
}
