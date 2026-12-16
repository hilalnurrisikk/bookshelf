import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import { createDatabase } from '../src/db';
import { createApp } from '../src/app';
import type { FetchLike } from '../src/services/googleBooks';

describe('Book Search API (/api/books/search via Open Library)', () => {
  let db: Database.Database;
  let mockFetch: ReturnType<typeof vi.fn<FetchLike>>;
  let app: ReturnType<typeof createApp>;
  let agent: ReturnType<typeof request.agent>;

  beforeEach(async () => {
    db = createDatabase(':memory:');
    mockFetch = vi.fn<FetchLike>();
    app = createApp({ db, fetchFn: mockFetch });
    agent = request.agent(app);

    const signupRes = await agent.post('/api/auth/signup').send({
      full_name: 'Search User',
      email: 'searcher@example.com',
      password: 'password123',
    });
    expect(signupRes.status).toBe(201);
  });

  afterEach(() => {
    db.close();
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/books/search?q=dune');
    expect(res.status).toBe(401);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('returns 400 when q query parameter is missing or blank', async () => {
    const missing = await agent.get('/api/books/search');
    expect(missing.status).toBe(400);

    const blank = await agent.get('/api/books/search?q=%20%20%20');
    expect(blank.status).toBe(400);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('transforms Open Library results, skips untitled items, and handles missing fields', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          numFound: 3,
          docs: [
            {
              key: '/works/OL893415W',
              title: 'Dune',
              author_name: ['Frank Herbert', 'Brian Herbert'],
              first_sentence: ['A beginning is the time for taking the most delicate care.'],
              first_publish_year: 1965,
              cover_i: 1234567,
            },
            {
              key: '/works/OL000000W',
              author_name: ['Mystery Author'],
            },
            {
              key: '/works/OL999999W',
              title: 'Minimal Book',
              first_publish_year: 'unknown',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await agent.get('/api/books/search?q=dune');

    expect(res.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const calledUrl = new URL(String(mockFetch.mock.calls[0][0]));
    expect(calledUrl.origin + calledUrl.pathname).toBe(
      'https://openlibrary.org/search.json'
    );
    expect(calledUrl.searchParams.get('q')).toBe('dune');
    expect(calledUrl.searchParams.get('limit')).toBe('10');

    expect(res.body.books).toEqual([
      {
        google_id: '/works/OL893415W',
        title: 'Dune',
        author: 'Frank Herbert, Brian Herbert',
        description: 'A beginning is the time for taking the most delicate care.',
        cover_url: 'https://covers.openlibrary.org/b/id/1234567-M.jpg',
        year: 1965,
        alreadyOnShelf: false,
      },
      {
        google_id: '/works/OL999999W',
        title: 'Minimal Book',
        author: null,
        description: null,
        cover_url: null,
        year: null,
        alreadyOnShelf: false,
      },
    ]);
  });

  it('returns an empty list when Open Library returns no docs array', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ numFound: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const res = await agent.get('/api/books/search?q=foundation');

    expect(res.status).toBe(200);
    expect(res.body.books).toEqual([]);
  });

  it('marks alreadyOnShelf only for books belonging to the authenticated user', async () => {
    const otherAgent = request.agent(app);
    await otherAgent.post('/api/auth/signup').send({
      full_name: 'Other User',
      email: 'other@example.com',
      password: 'password123',
    });
    await otherAgent.post('/api/books').send({
      google_id: '/works/OL2W',
      title: 'Other Users Book',
    });

    await agent.post('/api/books').send({
      google_id: '/works/OL1W',
      title: 'My Saved Book',
    });

    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          docs: [
            { key: '/works/OL1W', title: 'My Saved Book' },
            { key: '/works/OL2W', title: 'Other Users Book' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await agent.get('/api/books/search?q=book');

    expect(res.status).toBe(200);
    expect(res.body.books).toEqual([
      {
        google_id: '/works/OL1W',
        title: 'My Saved Book',
        author: null,
        description: null,
        cover_url: null,
        year: null,
        alreadyOnShelf: true,
      },
      {
        google_id: '/works/OL2W',
        title: 'Other Users Book',
        author: null,
        description: null,
        cover_url: null,
        year: null,
        alreadyOnShelf: false,
      },
    ]);
  });

  it('returns 502 with a friendly error when Open Library returns an error or times out', async () => {
    mockFetch.mockResolvedValueOnce(new Response('Upstream Error', { status: 503 }));

    const upstreamFail = await agent.get('/api/books/search?q=dune');
    expect(upstreamFail.status).toBe(502);
    expect(upstreamFail.body.error).toBeTypeOf('string');
    expect(upstreamFail.body.error.length).toBeGreaterThan(0);

    const abortErr = new Error('The operation was aborted');
    abortErr.name = 'AbortError';
    mockFetch.mockRejectedValueOnce(abortErr);

    const timeoutFail = await agent.get('/api/books/search?q=dune');
    expect(timeoutFail.status).toBe(502);
    expect(timeoutFail.body.error).toBeTypeOf('string');
    expect(timeoutFail.body.error.length).toBeGreaterThan(0);
  });
});
