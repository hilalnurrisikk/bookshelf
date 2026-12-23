import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import type Database from 'better-sqlite3';
import { createDatabase } from './db';
import { requireAuth } from './middleware/auth';
import { createAiSettingsRouter } from './routes/aiSettings';
import { createAuthRouter } from './routes/auth';
import { createBooksRouter } from './routes/books';
import { createChatRouter } from './routes/chat';
import {
  createChatGptAuthRouter,
  type ChatGptOAuthConfig,
} from './routes/chatgptAuth';
import { createCollectionsRouter } from './routes/collections';
import { createGoalsRouter } from './routes/goals';
import { createPublicShelfRouter, createShareRouter } from './routes/share';
import { createStatsRouter } from './routes/stats';
import { createTagsRouter } from './routes/tags';
import type { FetchLike } from './services/googleBooks';
import type { PasswordResetSender } from './services/mailer';
import {
  getMimeForUploadFilename,
  isValidUploadFilename,
  resolveUploadDir,
} from './services/uploads';

export interface CreateAppOptions {
  db?: Database.Database;
  fetchFn?: FetchLike;
  uploadDir?: string;
  oauthConfig?: ChatGptOAuthConfig;
  sendResetEmail?: PasswordResetSender;
}

export function createApp(options: CreateAppOptions = {}) {
  const db = options.db ?? createDatabase();
  const uploadDir = resolveUploadDir(options.uploadDir);
  const app = express();

  app.set('trust proxy', 1);
  app.locals.db = db;
  app.locals.uploadDir = uploadDir;

  app.use(express.json());
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true, service: 'bookshelf-api' });
  });

  app.get('/api/uploads/:filename', (req, res) => {
    const filename = req.params.filename;
    if (!isValidUploadFilename(filename)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    const fullPath = path.join(uploadDir, filename);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }

    res.setHeader('Content-Type', getMimeForUploadFilename(filename));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(fullPath);
  });

  app.use(
    '/api/auth/chatgpt',
    createChatGptAuthRouter(db, {
      fetchFn: options.fetchFn,
      oauthConfig: options.oauthConfig,
    })
  );
  app.use(
    '/api/auth',
    createAuthRouter(db, {
      uploadDir,
      sendResetEmail: options.sendResetEmail,
    })
  );
  app.use('/api/settings/ai', requireAuth, createAiSettingsRouter(db));
  app.use('/api/settings/public-shelf', requireAuth, createShareRouter(db));
  app.use(
    '/api/books',
    requireAuth,
    createBooksRouter(db, { fetchFn: options.fetchFn, uploadDir })
  );
  app.use('/api/collections', requireAuth, createCollectionsRouter(db));
  app.use('/api/tags', requireAuth, createTagsRouter(db));
  app.use('/api/goals', requireAuth, createGoalsRouter(db));
  app.use('/api/stats', requireAuth, createStatsRouter(db));
  app.use('/api/chat', requireAuth, createChatRouter(db, { fetchFn: options.fetchFn }));
  app.use('/api/share', requireAuth, createShareRouter(db));
  app.use('/api/public', createPublicShelfRouter(db));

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
