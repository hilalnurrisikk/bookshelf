import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import { createDatabase } from '../src/db';
import { createApp } from '../src/app';

describe('Stats API (GET /api/stats)', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let agent: ReturnType<typeof request.agent>;
  let userId: number;

  beforeEach(async () => {
    db = createDatabase(':memory:');
    app = createApp({ db });
    agent = request.agent(app);

    const signup = await agent.post('/api/auth/signup').send({
      full_name: 'Stats Reader',
      email: 'stats@example.com',
      password: 'password123',
    });
    expect(signup.status).toBe(201);
    userId = signup.body.user.id;
  });

  afterEach(() => {
    db.close();
  });

  it('rejects unauthenticated requests with 401 and invalid years with 400', async () => {
    expect((await request(app).get('/api/stats?year=2026')).status).toBe(401);
    expect((await agent.get('/api/stats?year=abc')).status).toBe(400);
    expect((await agent.get('/api/stats?year=1800')).status).toBe(400);
  });

  it('returns clean empty/zero stats for an account with no books', async () => {
    const res = await agent.get('/api/stats?year=2026');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      year: 2026,
      total_books: 0,
      books_finished: 0,
      books_added: 0,
      pages_read: 0,
      average_rating: null,
      by_status: {
        finished: 0,
        reading: 0,
        want_to_read: 0,
      },
      top_authors: [],
    });
    expect(res.body.monthly).toHaveLength(12);
    expect(
      res.body.monthly.every(
        (m: { finished: number; added: number }) => m.finished === 0 && m.added === 0
      )
    ).toBe(true);
    expect(res.body.available_years).toContain(2026);
    expect(res.body.available_years).toContain(2025);
  });

  it('computes exact aggregates, 12-month series, status breakdown, top authors, and isolates other users', async () => {
    // Another user's book that must NEVER leak into userId's stats
    const otherAgent = request.agent(app);
    await otherAgent.post('/api/auth/signup').send({
      full_name: 'Other Reader',
      email: 'other-stats@example.com',
      password: 'password123',
    });
    await otherAgent.post('/api/books').send({
      title: 'Other Book',
      author: 'Other Author',
      status: 'Finished',
      page_count: 999,
      rating: 1,
      finished_at: '2026-01-10',
    });

    const insertBook = db.prepare(
      `INSERT INTO books (
        user_id, title, author, status, page_count, rating, finished_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    // 2026 finished books (2 in Jan, 1 in Mar)
    insertBook.run(
      userId,
      'Dune',
      'Frank Herbert',
      'Finished',
      400,
      5,
      '2026-01-15',
      '2026-01-02 10:00:00',
      '2026-01-15 10:00:00'
    );
    insertBook.run(
      userId,
      'Dune Messiah',
      'Frank Herbert',
      'Finished',
      300,
      4,
      '2026-01-28',
      '2026-01-16 10:00:00',
      '2026-01-28 10:00:00'
    );
    insertBook.run(
      userId,
      'Left Hand of Darkness',
      'Ursula K. Le Guin',
      'Finished',
      300,
      5,
      '2026-03-10',
      '2026-02-05 10:00:00',
      '2026-03-10 10:00:00'
    );

    // 2025 finished book (must count in 2025, NOT in 2026)
    insertBook.run(
      userId,
      'Earthsea',
      'Ursula K. Le Guin',
      'Finished',
      200,
      4,
      '2025-12-31',
      '2025-11-01 10:00:00',
      '2025-12-31 10:00:00'
    );

    // Currently reading (added in 2026 Apr) & Want to read (added in 2026 Apr)
    insertBook.run(
      userId,
      'Children of Dune',
      'Frank Herbert',
      'Reading',
      450,
      null,
      null,
      '2026-04-01 10:00:00',
      '2026-04-01 10:00:00'
    );
    insertBook.run(
      userId,
      'Solaris',
      'Stanislaw Lem',
      'Want to read',
      220,
      null,
      null,
      '2026-04-12 10:00:00',
      '2026-04-12 10:00:00'
    );

    const res2026 = await agent.get('/api/stats?year=2026');
    expect(res2026.status).toBe(200);
    expect(res2026.body.year).toBe(2026);
    expect(res2026.body.total_books).toBe(6);
    expect(res2026.body.books_finished).toBe(3);
    expect(res2026.body.books_added).toBe(5);
    expect(res2026.body.pages_read).toBe(1000);
    expect(res2026.body.average_rating).toBe(4.5); // (5+4+5+4)/4 = 4.5

    // Verify 12-month series including empty months as 0
    expect(res2026.body.monthly).toHaveLength(12);
    expect(res2026.body.monthly[0]).toMatchObject({ month: 1, finished: 2, added: 2 });
    expect(res2026.body.monthly[1]).toMatchObject({ month: 2, finished: 0, added: 1 });
    expect(res2026.body.monthly[2]).toMatchObject({ month: 3, finished: 1, added: 0 });
    expect(res2026.body.monthly[3]).toMatchObject({ month: 4, finished: 0, added: 2 });
    expect(res2026.body.monthly[11]).toMatchObject({ month: 12, finished: 0, added: 0 });

    expect(res2026.body.by_status).toEqual({
      finished: 4,
      reading: 1,
      want_to_read: 1,
    });

    expect(res2026.body.top_authors).toEqual([
      { author: 'Frank Herbert', count: 3 },
      { author: 'Ursula K. Le Guin', count: 2 },
      { author: 'Stanislaw Lem', count: 1 },
    ]);

    // Check 2025 stats as well
    const res2025 = await agent.get('/api/stats?year=2025');
    expect(res2025.status).toBe(200);
    expect(res2025.body.books_finished).toBe(1);
    expect(res2025.body.books_added).toBe(1);
    expect(res2025.body.pages_read).toBe(200);
    expect(res2025.body.monthly[11]).toMatchObject({ month: 12, finished: 1 });
  });
});
