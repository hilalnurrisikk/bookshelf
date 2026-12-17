import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import Database from 'better-sqlite3';
import { createDatabase, initSchema } from '../src/db';
import { createApp } from '../src/app';

describe('Books API (/api/books)', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let agent: ReturnType<typeof request.agent>;
  let currentUserId: number;

  beforeEach(async () => {
    db = createDatabase(':memory:');
    app = createApp({ db });
    agent = request.agent(app);

    const signupRes = await agent.post('/api/auth/signup').send({
      full_name: 'Reader One',
      email: 'reader1@example.com',
      password: 'password123',
    });
    expect(signupRes.status).toBe(201);
    currentUserId = signupRes.body.user.id;
  });

  afterEach(() => {
    db.close();
  });

  async function createOtherUserAndBook(overrides: {
    google_id?: string | null;
    title?: string;
    status?: string;
  } = {}): Promise<number> {
    const otherAgent = request.agent(app);
    await otherAgent.post('/api/auth/signup').send({
      full_name: 'Other Reader',
      email: `other-${Math.random().toString(36).slice(2)}@example.com`,
      password: 'password123',
    });

    const created = await otherAgent.post('/api/books').send({
      google_id: overrides.google_id ?? null,
      title: overrides.title ?? 'Other User Book',
      status: overrides.status ?? 'Reading',
    });
    expect(created.status).toBe(201);
    return created.body.book.id as number;
  }

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/books');
    expect(res.status).toBe(401);
  });

  describe('POST /api/books', () => {
    it('creates a book with minimal required title and default status', async () => {
      const res = await agent.post('/api/books').send({
        title: '  Dune  ',
      });

      expect(res.status).toBe(201);
      expect(res.body.book).toMatchObject({
        user_id: currentUserId,
        title: 'Dune',
        status: 'Want to read',
        rating: null,
        notes: null,
        google_id: null,
      });
      expect(res.body.book.id).toBeTypeOf('number');
      expect(res.body.book.created_at).toBeTypeOf('string');
      expect(res.body.book.updated_at).toBeTypeOf('string');
    });

    it('creates a book with all fields', async () => {
      const notes = 'Great world-building!';
      const res = await agent.post('/api/books').send({
        google_id: 'gid-123',
        title: 'The Left Hand of Darkness',
        author: 'Ursula K. Le Guin',
        description: 'Classic sci-fi novel',
        cover_url: 'https://example.com/cover.jpg',
        year: 1969,
        status: 'Finished',
        rating: 5,
        notes,
      });

      expect(res.status).toBe(201);
      expect(res.body.book).toMatchObject({
        user_id: currentUserId,
        google_id: 'gid-123',
        title: 'The Left Hand of Darkness',
        author: 'Ursula K. Le Guin',
        description: 'Classic sci-fi novel',
        cover_url: 'https://example.com/cover.jpg',
        year: 1969,
        status: 'Finished',
        rating: 5,
        notes,
      });
    });

    it('returns 400 when title is missing or blank', async () => {
      const missing = await agent.post('/api/books').send({ author: 'Anon' });
      expect(missing.status).toBe(400);

      const blank = await agent.post('/api/books').send({ title: '   ' });
      expect(blank.status).toBe(400);
    });

    it('returns 400 for invalid status, rating, or notes exceeding 2000 chars', async () => {
      const badStatus = await agent
        .post('/api/books')
        .send({ title: 'Test', status: 'Paused' });
      expect(badStatus.status).toBe(400);

      for (const rating of [0, 6, 3.5, '5']) {
        const badRating = await agent
          .post('/api/books')
          .send({ title: 'Test', rating });
        expect(badRating.status).toBe(400);
      }

      const tooLongNotes = 'a'.repeat(2001);
      const badNotes = await agent
        .post('/api/books')
        .send({ title: 'Test', notes: tooLongNotes });
      expect(badNotes.status).toBe(400);

      const exactNotes = 'a'.repeat(2000);
      const okNotes = await agent
        .post('/api/books')
        .send({ title: 'Valid Max Notes', notes: exactNotes });
      expect(okNotes.status).toBe(201);
    });

    it('returns 409 on duplicate google_id for the same user, while allowing null or other users', async () => {
      await createOtherUserAndBook({ google_id: 'shared-gid' });

      const first = await agent
        .post('/api/books')
        .send({ title: 'Book 1', google_id: 'shared-gid' });
      expect(first.status).toBe(201);

      const duplicate = await agent
        .post('/api/books')
        .send({ title: 'Book 1 Duplicate', google_id: 'shared-gid' });
      expect(duplicate.status).toBe(409);

      const null1 = await agent.post('/api/books').send({ title: 'No GID 1' });
      const null2 = await agent.post('/api/books').send({ title: 'No GID 2' });
      expect(null1.status).toBe(201);
      expect(null2.status).toBe(201);
    });
  });

  describe('GET /api/books', () => {
    it('returns paginated books with default limit 8 and excludes other users', async () => {
      await createOtherUserAndBook({ title: 'Hidden Book' });

      for (let i = 1; i <= 10; i++) {
        await agent.post('/api/books').send({
          title: `Book ${i}`,
          status: i % 2 === 0 ? 'Reading' : 'Want to read',
        });
      }

      const page1 = await agent.get('/api/books');
      expect(page1.status).toBe(200);
      expect(page1.body.total).toBe(10);
      expect(page1.body.page).toBe(1);
      expect(page1.body.limit).toBe(8);
      expect(page1.body.totalPages).toBe(2);
      expect(page1.body.books).toHaveLength(8);
      expect(page1.body.books[0].title).toBe('Book 10');

      const page2 = await agent.get('/api/books?page=2');
      expect(page2.status).toBe(200);
      expect(page2.body.books).toHaveLength(2);
      expect(page2.body.books[1].title).toBe('Book 1');
    });

    it('filters by status and searches by title safely', async () => {
      await agent.post('/api/books').send({
        title: 'Clean Code',
        status: 'Finished',
      });
      await agent.post('/api/books').send({
        title: 'Clean Architecture',
        status: 'Reading',
      });
      await agent.post('/api/books').send({
        title: '100% Pure % Match',
        status: 'Want to read',
      });

      const byStatus = await agent.get('/api/books?status=Reading');
      expect(byStatus.status).toBe(200);
      expect(byStatus.body.total).toBe(1);
      expect(byStatus.body.books[0].title).toBe('Clean Architecture');

      const bySearch = await agent.get('/api/books?search=clean');
      expect(bySearch.status).toBe(200);
      expect(bySearch.body.total).toBe(2);

      const escapedSearch = await agent.get('/api/books?search=%25');
      expect(escapedSearch.status).toBe(200);
      expect(escapedSearch.body.total).toBe(1);
      expect(escapedSearch.body.books[0].title).toBe('100% Pure % Match');
    });

    it('returns 400 for invalid query parameters', async () => {
      expect((await agent.get('/api/books?status=Unknown')).status).toBe(400);
      expect((await agent.get('/api/books?page=0')).status).toBe(400);
      expect((await agent.get('/api/books?limit=abc')).status).toBe(400);
    });
  });

  describe('GET /api/books/stats', () => {
    it('returns counts, currently reading books, and recent 6 books for current user', async () => {
      await createOtherUserAndBook({ title: 'Other Reading', status: 'Reading' });

      for (let i = 1; i <= 7; i++) {
        await agent.post('/api/books').send({
          title: `Book ${i}`,
          status: i <= 2 ? 'Reading' : i === 3 ? 'Finished' : 'Want to read',
        });
      }

      db.prepare(
        `INSERT INTO books (user_id, title, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(
        currentUserId,
        'Old Finished Book',
        'Finished',
        '2020-05-01 12:00:00',
        '2020-06-01 12:00:00'
      );

      const res = await agent.get('/api/books/stats');
      expect(res.status).toBe(200);
      expect(res.body.totalCount).toBe(8);
      expect(res.body.readingCount).toBe(2);
      expect(res.body.finishedThisYearCount).toBe(1);
      expect(res.body.readingBooks).toHaveLength(2);
      expect(res.body.recentBooks).toHaveLength(6);
      expect(res.body.recentBooks[0].title).toBe('Book 7');
    });
  });

  describe('GET / PATCH / DELETE /api/books/:id', () => {
    it('reads, updates, and deletes a book owned by the current user', async () => {
      const created = await agent.post('/api/books').send({
        title: 'Project Hail Mary',
        author: 'Andy Weir',
      });
      const bookId = created.body.book.id;

      const fetched = await agent.get(`/api/books/${bookId}`);
      expect(fetched.status).toBe(200);
      expect(fetched.body.book.title).toBe('Project Hail Mary');

      const updated = await agent.patch(`/api/books/${bookId}`).send({
        status: 'Finished',
        rating: 5,
        notes: 'Amazing ending',
      });
      expect(updated.status).toBe(200);
      expect(updated.body.book).toMatchObject({
        id: bookId,
        status: 'Finished',
        rating: 5,
        notes: 'Amazing ending',
      });

      const deleted = await agent.delete(`/api/books/${bookId}`);
      expect(deleted.status).toBe(200);
      expect(deleted.body).toEqual({ deleted: true, id: bookId });

      const afterDelete = await agent.get(`/api/books/${bookId}`);
      expect(afterDelete.status).toBe(404);
    });

    it('returns 404 for non-existent book or book belonging to another user', async () => {
      const otherBookId = await createOtherUserAndBook({ title: 'Private Book' });

      expect((await agent.get('/api/books/99999')).status).toBe(404);
      expect((await agent.patch('/api/books/99999').send({ rating: 4 })).status).toBe(404);
      expect((await agent.delete('/api/books/99999')).status).toBe(404);

      expect((await agent.get(`/api/books/${otherBookId}`)).status).toBe(404);
      expect(
        (await agent.patch(`/api/books/${otherBookId}`).send({ rating: 4 })).status
      ).toBe(404);
      expect((await agent.delete(`/api/books/${otherBookId}`)).status).toBe(404);
    });

    it('returns 400 on invalid id or invalid PATCH fields and 409 on duplicate google_id', async () => {
      const b1 = await agent.post('/api/books').send({
        title: 'Book One',
        google_id: 'gid-one',
      });
      const b2 = await agent.post('/api/books').send({
        title: 'Book Two',
        google_id: 'gid-two',
      });

      expect((await agent.get('/api/books/abc')).status).toBe(400);
      expect((await agent.get('/api/books/0')).status).toBe(400);

      expect((await agent.patch(`/api/books/${b1.body.book.id}`).send({})).status).toBe(400);
      expect(
        (await agent.patch(`/api/books/${b1.body.book.id}`).send({ title: '  ' })).status
      ).toBe(400);
      expect(
        (await agent.patch(`/api/books/${b1.body.book.id}`).send({ rating: 10 })).status
      ).toBe(400);
      expect(
        (
          await agent
            .patch(`/api/books/${b1.body.book.id}`)
            .send({ notes: 'x'.repeat(2001) })
        ).status
      ).toBe(400);

      const dupPatch = await agent
        .patch(`/api/books/${b2.body.book.id}`)
        .send({ google_id: 'gid-one' });
      expect(dupPatch.status).toBe(409);
    });
  });

  describe('Automatic & manual reading dates (started_at / finished_at)', () => {
    it('auto-sets started_at on Reading, clears finished_at, and auto-sets finished_at on Finished while keeping started_at', async () => {
      const today = new Date().toISOString().slice(0, 10);

      const created = await agent.post('/api/books').send({
        title: 'Date Tracking Book',
      });
      expect(created.status).toBe(201);
      expect(created.body.book.started_at).toBeNull();
      expect(created.body.book.finished_at).toBeNull();
      const id = created.body.book.id;

      // Want to read -> Reading: auto-sets started_at, finished_at stays null
      const readingRes = await agent
        .patch(`/api/books/${id}`)
        .send({ status: 'Reading' });
      expect(readingRes.status).toBe(200);
      expect(readingRes.body.book.started_at).toBe(today);
      expect(readingRes.body.book.finished_at).toBeNull();

      // Reading -> Finished: auto-sets finished_at, keeps started_at
      const finishedRes = await agent
        .patch(`/api/books/${id}`)
        .send({ status: 'Finished' });
      expect(finishedRes.status).toBe(200);
      expect(finishedRes.body.book.started_at).toBe(today);
      expect(finishedRes.body.book.finished_at).toBe(today);

      // Finished -> Reading: preserves existing started_at, clears finished_at
      const backToReading = await agent
        .patch(`/api/books/${id}`)
        .send({ status: 'Reading' });
      expect(backToReading.status).toBe(200);
      expect(backToReading.body.book.started_at).toBe(today);
      expect(backToReading.body.book.finished_at).toBeNull();

      // Reading -> Want to read: preserves existing dates unless explicitly changed
      const backToWant = await agent
        .patch(`/api/books/${id}`)
        .send({ status: 'Want to read' });
      expect(backToWant.status).toBe(200);
      expect(backToWant.body.book.started_at).toBe(today);
    });

    it('allows manual date updates, rejects invalid date formats with 400, and uses finished_at for stats', async () => {
      const created = await agent.post('/api/books').send({
        title: 'Manual Dates Book',
        status: 'Finished',
        started_at: '2024-03-01',
        finished_at: '2024-03-10',
      });
      expect(created.status).toBe(201);
      expect(created.body.book.started_at).toBe('2024-03-01');
      expect(created.body.book.finished_at).toBe('2024-03-10');

      const id = created.body.book.id;

      // Invalid date formats -> 400
      expect(
        (await agent.patch(`/api/books/${id}`).send({ started_at: 'not-a-date' })).status
      ).toBe(400);
      expect(
        (await agent.patch(`/api/books/${id}`).send({ finished_at: '2026-02-30' })).status
      ).toBe(400);

      // Stats should use finished_at year (2024 != current year)
      const statsPriorYear = await agent.get('/api/books/stats');
      expect(statsPriorYear.body.finishedThisYearCount).toBe(0);

      // Update finished_at to current year
      const currentYear = new Date().getFullYear();
      const updated = await agent.patch(`/api/books/${id}`).send({
        finished_at: `${currentYear}-01-15`,
      });
      expect(updated.status).toBe(200);
      expect(updated.body.book.finished_at).toBe(`${currentYear}-01-15`);

      const statsCurrentYear = await agent.get('/api/books/stats');
      expect(statsCurrentYear.body.finishedThisYearCount).toBe(1);
    });

    it('migrates legacy books tables without started_at and finished_at columns safely', () => {
      const legacyDb = new Database(':memory:');
      legacyDb.exec(`
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          full_name TEXT,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE books (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          google_id TEXT,
          title TEXT NOT NULL,
          author TEXT,
          description TEXT,
          cover_url TEXT,
          year INTEGER,
          status TEXT NOT NULL DEFAULT 'Want to read',
          rating INTEGER,
          notes TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);
      legacyDb
        .prepare('INSERT INTO users (id, full_name, email, password_hash) VALUES (?, ?, ?, ?)')
        .run(1, 'Legacy', 'legacy@example.com', 'hash');
      legacyDb
        .prepare('INSERT INTO books (user_id, title) VALUES (?, ?)')
        .run(1, 'Legacy Book');

      initSchema(legacyDb);

      const row = legacyDb
        .prepare('SELECT title, started_at, finished_at FROM books WHERE id = ?')
        .get(1) as { title: string; started_at: string | null; finished_at: string | null };
      expect(row).toEqual({
        title: 'Legacy Book',
        started_at: null,
        finished_at: null,
      });

      legacyDb.close();
    });
  });
});
