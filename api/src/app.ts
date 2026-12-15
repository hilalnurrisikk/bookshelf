import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import type Database from 'better-sqlite3';
import { createDatabase } from './db';
import { requireAuth } from './middleware/auth';
import { createAuthRouter } from './routes/auth';
import { createBooksRouter } from './routes/books';
import type { FetchLike } from './services/googleBooks';

export interface CreateAppOptions {
  db?: Database.Database;
  fetchFn?: FetchLike;
}

export function createApp(options: CreateAppOptions = {}) {
  const db = options.db ?? createDatabase();
  const app = express();

  app.locals.db = db;

  app.use(express.json());
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true, service: 'bookshelf-api' });
  });

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/books', requireAuth, createBooksRouter(db, { fetchFn: options.fetchFn }));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (
      err instanceof SyntaxError &&
      'status' in err &&
      (err as { status?: number }).status === 400
    ) {
      res.status(400).json({ error: 'Invalid JSON payload' });
      return;
    }

    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

export const app = createApp();
