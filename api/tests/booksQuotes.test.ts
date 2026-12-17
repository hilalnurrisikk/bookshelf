import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import { createDatabase } from '../src/db';
import { createApp } from '../src/app';

describe('Book Quotes API (/api/books/:id/quotes)', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let agent: ReturnType<typeof request.agent>;
  let bookId: number;

  beforeEach(async () => {
    db = createDatabase(':memory:');
    app = createApp({ db });
    agent = request.agent(app);

    const signupRes = await agent.post('/api/auth/signup').send({
      full_name: 'Quote Reader',
      email: 'quotes@example.com',
      password: 'password123',
    });
    expect(signupRes.status).toBe(201);

    const bookRes = await agent.post('/api/books').send({
      title: 'Dune',
      author: 'Frank Herbert',
    });
    expect(bookRes.status).toBe(201);
    bookId = bookRes.body.book.id;
  });

  afterEach(() => {
    db.close();
  });

  it('rejects unauthenticated requests with 401', async () => {
    expect((await request(app).get(`/api/books/${bookId}/quotes`)).status).toBe(401);
    expect(
      (await request(app).post(`/api/books/${bookId}/quotes`).send({ content: 'Hi' })).status
    ).toBe(401);
    expect((await request(app).delete(`/api/books/${bookId}/quotes/1`)).status).toBe(401);
  });

  it('adds, lists newest-first, and deletes quotes for an owned book', async () => {
    const initial = await agent.get(`/api/books/${bookId}/quotes`);
    expect(initial.status).toBe(200);
    expect(initial.body.quotes).toEqual([]);

    const q1 = await agent.post(`/api/books/${bookId}/quotes`).send({
      content: '  Fear is the mind-killer.  ',
      page_number: 42,
    });
    expect(q1.status).toBe(201);
    expect(q1.body.quote).toMatchObject({
      book_id: bookId,
      content: 'Fear is the mind-killer.',
      page_number: 42,
    });

    const q2 = await agent.post(`/api/books/${bookId}/quotes`).send({
      content: 'The sleeper must awaken.',
    });
    expect(q2.status).toBe(201);
    expect(q2.body.quote).toMatchObject({
      book_id: bookId,
      content: 'The sleeper must awaken.',
      page_number: null,
    });

    const listed = await agent.get(`/api/books/${bookId}/quotes`);
    expect(listed.status).toBe(200);
    expect(listed.body.quotes).toHaveLength(2);
    expect(listed.body.quotes[0].content).toBe('The sleeper must awaken.');
    expect(listed.body.quotes[1].content).toBe('Fear is the mind-killer.');

    const deleted = await agent.delete(
      `/api/books/${bookId}/quotes/${q1.body.quote.id}`
    );
    expect(deleted.status).toBe(200);
    expect(deleted.body).toEqual({ deleted: true, id: q1.body.quote.id });

    const afterDelete = await agent.get(`/api/books/${bookId}/quotes`);
    expect(afterDelete.body.quotes).toHaveLength(1);
    expect(afterDelete.body.quotes[0].id).toBe(q2.body.quote.id);
  });

  it('returns 400 for empty content, content over 1000 chars, or invalid page_number', async () => {
    expect(
      (await agent.post(`/api/books/${bookId}/quotes`).send({ content: '   ' })).status
    ).toBe(400);

    expect(
      (await agent.post(`/api/books/${bookId}/quotes`).send({ content: 'a'.repeat(1001) })).status
    ).toBe(400);

    expect(
      (
        await agent
          .post(`/api/books/${bookId}/quotes`)
          .send({ content: 'Valid', page_number: 0 })
      ).status
    ).toBe(400);

    expect(
      (
        await agent
          .post(`/api/books/${bookId}/quotes`)
          .send({ content: 'Valid', page_number: 'abc' })
      ).status
    ).toBe(400);
  });

  it('returns 404 when accessing, creating, or deleting quotes on another users book', async () => {
    const q = await agent.post(`/api/books/${bookId}/quotes`).send({
      content: 'Private quote',
      page_number: 10,
    });
    const quoteId = q.body.quote.id;

    const otherAgent = request.agent(app);
    await otherAgent.post('/api/auth/signup').send({
      full_name: 'Other User',
      email: 'other-quotes@example.com',
      password: 'password123',
    });

    expect((await otherAgent.get(`/api/books/${bookId}/quotes`)).status).toBe(404);
    expect(
      (
        await otherAgent
          .post(`/api/books/${bookId}/quotes`)
          .send({ content: 'Unauthorized quote' })
      ).status
    ).toBe(404);
    expect(
      (await otherAgent.delete(`/api/books/${bookId}/quotes/${quoteId}`)).status
    ).toBe(404);

    // Non-existent book also returns 404
    expect((await agent.get('/api/books/99999/quotes')).status).toBe(404);
  });
});
