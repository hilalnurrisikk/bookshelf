import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

function resolveDefaultDbPath(): string {
  if (process.env.DB_PATH) {
    return process.env.DB_PATH;
  }
  if (process.env.VITEST) {
    return ':memory:';
  }
  return path.resolve(process.cwd(), 'data', 'bookshelf.sqlite');
}

export function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS books (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      google_id TEXT,
      title TEXT NOT NULL,
      author TEXT,
      description TEXT,
      cover_url TEXT,
      year INTEGER,
      status TEXT NOT NULL DEFAULT 'Want to read'
        CHECK (status IN ('Want to read', 'Reading', 'Finished')),
      rating INTEGER
        CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
      notes TEXT
        CHECK (notes IS NULL OR length(notes) <= 2000),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_books_user_google
      ON books(user_id, google_id)
      WHERE google_id IS NOT NULL;

    CREATE INDEX IF NOT EXISTS idx_books_user_status
      ON books(user_id, status);

    CREATE INDEX IF NOT EXISTS idx_books_user_created
      ON books(user_id, created_at DESC, id DESC);
  `);

  const userColumns = db
    .prepare('PRAGMA table_info(users)')
    .all() as Array<{ name: string }>;
  if (!userColumns.some((col) => col.name === 'full_name')) {
    db.exec('ALTER TABLE users ADD COLUMN full_name TEXT');
  }
}

export function createDatabase(dbPath: string = resolveDefaultDbPath()): Database.Database {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new Database(dbPath);
  if (dbPath !== ':memory:') {
    db.pragma('journal_mode = WAL');
  }
  db.pragma('foreign_keys = ON');

  initSchema(db);
  return db;
}
