import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import { createDatabase } from '../src/db';
import { createApp } from '../src/app';
import type { FetchLike } from '../src/services/googleBooks';

describe('Google Books Search API (/api/books/search)', () => {
  let db: Database.Database;
  let mockFetch: ReturnType<typeof vi.fn<FetchLike>>;
  let app: ReturnType<typeof createApp>;
  let agent: ReturnType<typeof request.agent>;

  beforeEach(async () => {
    delete process.env.GOOGLE_BOOKS_API_KEY;
    db = createDatabase(':memory:');
    mockFetch = vi.fn<FetchLike>();
    app = createApp({ db, fetchFn: mockFetch });
    agent = request.agent(app);

    const signupRes = await agent.post('/api/auth/signup').send({
      email: 'searcher@example.com',
      password: 'password123',
    });
    expect(signupRes.status).toBe(201);
  });

  afterEach(() => {
    delete process.env.GOOGLE_BOOKS_API_KEY;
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

  it('transforms Google Books results, skips untitled items, and handles missing fields', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [
            {
              id: 'gid-1',
              volumeInfo: {
                title: 'Dune',
                authors: ['Frank Herbert', 'Brian Herbert'],
                description: 'Desert planet epic',
                publishedDate: '1965-08-01',
                imageLinks: {
                  thumbnail: 'http://books.google.com/cover1.jpg',
                },
              },
            },
            {
              id: 'gid-no-title',
              volumeInfo: {
                authors: ['Mystery Author'],
              },
            },
            {
              id: 'gid-minimal',
              volumeInfo: {
                title: 'Minimal Book',
                publishedDate: 'unknown',
              },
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
      'https://www.googleapis.com/books/v1/volumes'
    );
    expect(calledUrl.searchParams.get('q')).toBe('dune');
    expect(calledUrl.searchParams.get('maxResults')).toBe('10');
    expect(calledUrl.searchParams.has('key')).toBe(false);

    expect(res.body.books).toEqual([
      {
        google_id: 'gid-1',
        title: 'Dune',
        author: 'Frank Herbert, Brian Herbert',
        description: 'Desert planet epic',
        cover_url: 'https://books.google.com/cover1.jpg',
        year: 1965,
        alreadyOnShelf: false,
      },
      {
        google_id: 'gid-minimal',
        title: 'Minimal Book',
        author: null,
        description: null,
        cover_url: null,
        year: null,
        alreadyOnShelf: false,
      },
    ]);
  });

  it('includes GOOGLE_BOOKS_API_KEY in query when configured', async () => {
    process.env.GOOGLE_BOOKS_API_KEY = 'test-api-key';
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ totalItems: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const res = await agent.get('/api/books/search?q=foundation');

    expect(res.status).toBe(200);
    expect(res.body.books).toEqual([]);
    const calledUrl = new URL(String(mockFetch.mock.calls[0][0]));
    expect(calledUrl.searchParams.get('key')).toBe('test-api-key');
  });

  it('marks alreadyOnShelf only for books belonging to the authenticated user', async () => {
    const otherAgent = request.agent(app);
    await otherAgent.post('/api/auth/signup').send({
      email: 'other@example.com',
      password: 'password123',
    });
    await otherAgent.post('/api/books').send({
      google_id: 'gid-other-user',
      title: 'Other Users Book',
    });

    await agent.post('/api/books').send({
      google_id: 'gid-mine',
      title: 'My Saved Book',
    });

    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [
            { id: 'gid-mine', volumeInfo: { title: 'My Saved Book' } },
            { id: 'gid-other-user', volumeInfo: { title: 'Other Users Book' } },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await agent.get('/api/books/search?q=book');

    expect(res.status).toBe(200);
    expect(res.body.books).toEqual([
      {
        google_id: 'gid-mine',
        title: 'My Saved Book',
        author: null,
        description: null,
        cover_url: null,
        year: null,
        alreadyOnShelf: true,
      },
      {
        google_id: 'gid-other-user',
        title: 'Other Users Book',
        author: null,
        description: null,
        cover_url: null,
        year: null,
        alreadyOnShelf: false,
      },
    ]);
  });

  it('returns 502 with a friendly error when Google Books returns an error or times out', async () => {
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
