import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

function resolveDefaultDbPath(): string {
  const configured =
    process.env.DATABASE_PATH?.trim() || process.env.DB_PATH?.trim();
  if (configured) {
    return configured;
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
      has_password INTEGER NOT NULL DEFAULT 1,
      token_version INTEGER NOT NULL DEFAULT 0,
      share_enabled INTEGER NOT NULL DEFAULT 0,
      share_token TEXT,
      openai_api_key_encrypted TEXT,
      openai_api_key_last4 TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_identities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      provider TEXT NOT NULL,
      provider_subject TEXT NOT NULL,
      provider_email TEXT,
      access_token_encrypted TEXT,
      refresh_token_encrypted TEXT,
      granted_scopes TEXT,
      token_expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE (provider, provider_subject)
    );

    CREATE INDEX IF NOT EXISTS idx_user_identities_user_provider
      ON user_identities(user_id, provider);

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
      started_at TEXT,
      finished_at TEXT,
      page_count INTEGER CHECK (page_count IS NULL OR page_count >= 1),
      current_page INTEGER NOT NULL DEFAULT 0 CHECK (current_page >= 0),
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

    CREATE TABLE IF NOT EXISTS book_quotes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL CHECK (length(trim(content)) > 0 AND length(content) <= 1000),
      page_number INTEGER CHECK (page_number IS NULL OR page_number >= 1),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_book_quotes_book_user
      ON book_quotes(book_id, user_id, created_at DESC, id DESC);

    CREATE TABLE IF NOT EXISTS collections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE (user_id, name COLLATE NOCASE)
    );

    CREATE INDEX IF NOT EXISTS idx_collections_user
      ON collections(user_id);

    CREATE TABLE IF NOT EXISTS book_collections (
      book_id INTEGER NOT NULL,
      collection_id INTEGER NOT NULL,
      PRIMARY KEY (book_id, collection_id),
      FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
      FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_book_collections_collection
      ON book_collections(collection_id);

    CREATE TABLE IF NOT EXISTS tags (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE (user_id, name)
    );

    CREATE INDEX IF NOT EXISTS idx_tags_user
      ON tags(user_id);

    CREATE TABLE IF NOT EXISTS book_tags (
      book_id INTEGER NOT NULL,
      tag_id INTEGER NOT NULL,
      PRIMARY KEY (book_id, tag_id),
      FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
      FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_book_tags_tag
      ON book_tags(tag_id);

    CREATE TABLE IF NOT EXISTS reading_goals (
      user_id INTEGER NOT NULL,
      year INTEGER NOT NULL,
      target_books INTEGER NOT NULL DEFAULT 12 CHECK (target_books >= 1),
      PRIMARY KEY (user_id, year),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user
      ON password_reset_tokens(user_id);
  `);

  const userColumns = db
    .prepare('PRAGMA table_info(users)')
    .all() as Array<{ name: string }>;
  if (!userColumns.some((col) => col.name === 'full_name')) {
    db.exec('ALTER TABLE users ADD COLUMN full_name TEXT');
  }
  if (!userColumns.some((col) => col.name === 'token_version')) {
    db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0');
  }
  if (!userColumns.some((col) => col.name === 'share_enabled')) {
    db.exec('ALTER TABLE users ADD COLUMN share_enabled INTEGER NOT NULL DEFAULT 0');
  }
  if (!userColumns.some((col) => col.name === 'share_token')) {
    db.exec('ALTER TABLE users ADD COLUMN share_token TEXT');
  }
  if (!userColumns.some((col) => col.name === 'has_password')) {
    db.exec('ALTER TABLE users ADD COLUMN has_password INTEGER NOT NULL DEFAULT 1');
  }
  if (!userColumns.some((col) => col.name === 'openai_api_key_encrypted')) {
    db.exec('ALTER TABLE users ADD COLUMN openai_api_key_encrypted TEXT');
  }
  if (!userColumns.some((col) => col.name === 'openai_api_key_last4')) {
    db.exec('ALTER TABLE users ADD COLUMN openai_api_key_last4 TEXT');
  }

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_share_token
      ON users(share_token)
      WHERE share_token IS NOT NULL;
  `);

  const bookColumns = db
    .prepare('PRAGMA table_info(books)')
    .all() as Array<{ name: string }>;
  if (!bookColumns.some((col) => col.name === 'started_at')) {
    db.exec('ALTER TABLE books ADD COLUMN started_at TEXT');
  }
  if (!bookColumns.some((col) => col.name === 'finished_at')) {
    db.exec('ALTER TABLE books ADD COLUMN finished_at TEXT');
  }
  if (!bookColumns.some((col) => col.name === 'page_count')) {
    db.exec('ALTER TABLE books ADD COLUMN page_count INTEGER');
  }
  if (!bookColumns.some((col) => col.name === 'current_page')) {
    db.exec('ALTER TABLE books ADD COLUMN current_page INTEGER NOT NULL DEFAULT 0');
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
