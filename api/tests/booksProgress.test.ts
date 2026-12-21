import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import { createDatabase } from '../src/db';
import { createApp } from '../src/app';

describe('Reading Progress & Yearly Goals API', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let agent: ReturnType<typeof request.agent>;

  beforeEach(async () => {
    db = createDatabase(':memory:');
    app = createApp({ db });
    agent = request.agent(app);

    const signup = await agent.post('/api/auth/signup').send({
      full_name: 'Goal Reader',
      email: 'goal@example.com',
      password: 'password123',
    });
    expect(signup.status).toBe(201);
  });

  afterEach(() => {
    db.close();
  });

  it('rejects current_page > page_count and negative current_page with 400', async () => {
    const createTooHigh = await agent.post('/api/books').send({
      title: 'Over Page Book',
      page_count: 200,
      current_page: 250,
    });
    expect(createTooHigh.status).toBe(400);
    expect(createTooHigh.body.error).toContain('cannot exceed page_count');

    const createNegative = await agent.post('/api/books').send({
      title: 'Neg Page Book',
      current_page: -5,
    });
    expect(createNegative.status).toBe(400);

    const valid = await agent.post('/api/books').send({
      title: 'Valid Book',
      page_count: 280,
      current_page: 50,
    });
    expect(valid.status).toBe(201);

    const patchTooHigh = await agent
      .patch(`/api/books/${valid.body.book.id}`)
      .send({ current_page: 300 });
    expect(patchTooHigh.status).toBe(400);
    expect(patchTooHigh.body.error).toContain('cannot exceed page_count');
  });

  it('applies documented status transitions for Want to read -> Reading -> Finished -> Want to read', async () => {
    const today = new Date().toISOString().slice(0, 10);

    const created = await agent.post('/api/books').send({
      title: 'Dune',
      page_count: 412,
    });
    expect(created.status).toBe(201);
    expect(created.body.book).toMatchObject({
      status: 'Want to read',
      page_count: 412,
      current_page: 0,
      started_at: null,
      finished_at: null,
    });

    const id = created.body.book.id;

    // Want to read -> Reading: auto-sets started_at, keeps current_page, finished_at null
    const readingRes = await agent
      .patch(`/api/books/${id}`)
      .send({ status: 'Reading', current_page: 112 });
    expect(readingRes.status).toBe(200);
    expect(readingRes.body.book).toMatchObject({
      status: 'Reading',
      current_page: 112,
      started_at: today,
      finished_at: null,
    });

    // Reading -> Finished: sets current_page = page_count, auto-sets finished_at, preserves started_at
    const finishedRes = await agent
      .patch(`/api/books/${id}`)
      .send({ status: 'Finished' });
    expect(finishedRes.status).toBe(200);
    expect(finishedRes.body.book).toMatchObject({
      status: 'Finished',
      current_page: 412,
      started_at: today,
      finished_at: today,
    });

    // Finished -> Want to read: resets current_page = 0 and finished_at = null
    const resetRes = await agent
      .patch(`/api/books/${id}`)
      .send({ status: 'Want to read' });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.book).toMatchObject({
      status: 'Want to read',
      current_page: 0,
      finished_at: null,
    });
  });

  it('counts a book finished on 2025-12-31 in 2025 goal and NOT in 2026 goal', async () => {
    const res = await agent.post('/api/books').send({
      title: 'New Years Eve Book',
      status: 'Finished',
      started_at: '2025-12-20',
      finished_at: '2025-12-31',
    });
    expect(res.status).toBe(201);

    const goal2025 = await agent.get('/api/goals/2025');
    expect(goal2025.status).toBe(200);
    expect(goal2025.body.year).toBe(2025);
    expect(goal2025.body.finished_count).toBe(1);

    const goal2026 = await agent.get('/api/goals/2026');
    expect(goal2026.status).toBe(200);
    expect(goal2026.body.year).toBe(2026);
    expect(goal2026.body.finished_count).toBe(0);
  });

  it('creates and updates yearly reading goals and validates target_books', async () => {
    expect((await request(app).get('/api/goals/2026')).status).toBe(401);
    expect((await agent.put('/api/goals/2026').send({ target_books: 0 })).status).toBe(400);
    expect((await agent.put('/api/goals/2026').send({ target_books: 1001 })).status).toBe(400);

    const defaultGoal = await agent.get('/api/goals/2026');
    expect(defaultGoal.status).toBe(200);
    expect(defaultGoal.body.target_books).toBe(12);

    const updatedGoal = await agent
      .put('/api/goals/2026')
      .send({ target_books: 24 });
    expect(updatedGoal.status).toBe(200);
    expect(updatedGoal.body).toMatchObject({
      year: 2026,
      target_books: 24,
      finished_count: 0,
      remaining: 24,
    });
    expect(updatedGoal.body.status_message).toBeTypeOf('string');

    // Finish 2 books in 2026 and confirm SQL count updates
    await agent.post('/api/books').send({
      title: '2026 Book 1',
      status: 'Finished',
      finished_at: '2026-02-10',
    });
    await agent.post('/api/books').send({
      title: '2026 Book 2',
      status: 'Finished',
      finished_at: '2026-06-15',
    });

    const afterFinishing = await agent.get('/api/goals/2026');
    expect(afterFinishing.status).toBe(200);
    expect(afterFinishing.body.finished_count).toBe(2);
    expect(afterFinishing.body.remaining).toBe(22);
  });
});
