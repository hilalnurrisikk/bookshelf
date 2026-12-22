import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/db';

async function signupAndGetCookie(
  app: ReturnType<typeof createApp>,
  fullName: string,
  email: string,
  password = 'password123'
): Promise<string[]> {
  const res = await request(app)
    .post('/api/auth/signup')
    .send({ full_name: fullName, email, password });

  expect(res.status).toBe(201);
  const cookies = res.headers['set-cookie'];
  expect(cookies).toBeDefined();
  return Array.isArray(cookies) ? cookies : [cookies];
}

describe('Public Share Link API', () => {
  it('requires authentication for /api/share management endpoints', async () => {
    const db = createDatabase(':memory:');
    const app = createApp({ db });

    expect((await request(app).get('/api/share')).status).toBe(401);
    expect(
      (await request(app).put('/api/share').send({ enabled: true })).status
    ).toBe(401);
    expect((await request(app).post('/api/share/regenerate')).status).toBe(401);

    db.close();
  });

  it('serves a public read-only shelf without cookies and strips all private fields', async () => {
    const db = createDatabase(':memory:');
    const app = createApp({ db });
    const email = 'hilal.private@example.com';
    const secretNote = 'SUPER_SECRET_PERSONAL_NOTE_XYZ';
    const cookie = await signupAndGetCookie(app, 'Hilal Nur', email);

    await request(app)
      .post('/api/books')
      .set('Cookie', cookie)
      .send({
        title: 'Dune',
        author: 'Frank Herbert',
        cover_url: 'https://covers.openlibrary.org/b/id/1-M.jpg',
        status: 'Reading',
        rating: 5,
        notes: secretNote,
        page_count: 412,
        current_page: 120,
        started_at: '2026-01-10',
      });

    await request(app)
      .post('/api/books')
      .set('Cookie', cookie)
      .send({
        title: 'The Hobbit',
        author: 'J.R.R. Tolkien',
        status: 'Finished',
        rating: 4,
        notes: 'Another private note',
        finished_at: '2026-02-01',
      });

    await request(app)
      .post('/api/books')
      .set('Cookie', cookie)
      .send({
        title: 'Project Hail Mary',
        author: 'Andy Weir',
        status: 'Want to read',
      });

    // Initially disabled
    const initialShare = await request(app)
      .get('/api/share')
      .set('Cookie', cookie);
    expect(initialShare.status).toBe(200);
    expect(initialShare.body).toEqual({ enabled: false, token: null });

    // Enable sharing
    const enabledRes = await request(app)
      .put('/api/share')
      .set('Cookie', cookie)
      .send({ enabled: true });

    expect(enabledRes.status).toBe(200);
    expect(enabledRes.body.enabled).toBe(true);
    const token: string = enabledRes.body.token;
    expect(typeof token).toBe('string');
    expect(token.length).toBeGreaterThanOrEqual(16);
    expect(/^\d+$/.test(token)).toBe(false);

    // Fetch public shelf WITHOUT any cookie
    const publicRes = await request(app).get(`/api/public/shelf/${token}`);
    expect(publicRes.status).toBe(200);
    expect(publicRes.body.owner_name).toBe('Hilal Nur');
    expect(publicRes.body.counts).toEqual({
      total: 3,
      want_to_read: 1,
      reading: 1,
      finished: 1,
    });
    expect(publicRes.body.books).toHaveLength(3);

    // Verify no private fields or values leak anywhere in the response
    const serialized = JSON.stringify(publicRes.body);
    expect(serialized).not.toContain(email);
    expect(serialized).not.toContain(secretNote);
    expect(publicRes.body).not.toHaveProperty('email');
    expect(publicRes.body).not.toHaveProperty('user_id');
    expect(publicRes.body).not.toHaveProperty('password_hash');

    for (const book of publicRes.body.books as Array<Record<string, unknown>>) {
      expect(Object.keys(book).sort()).toEqual([
        'author',
        'cover_url',
        'status',
        'title',
      ]);
      expect(book).not.toHaveProperty('notes');
      expect(book).not.toHaveProperty('email');
      expect(book).not.toHaveProperty('user_id');
      expect(book).not.toHaveProperty('id');
      expect(book).not.toHaveProperty('rating');
      expect(book).not.toHaveProperty('started_at');
      expect(book).not.toHaveProperty('finished_at');
      expect(book).not.toHaveProperty('current_page');
    }

    // Status filter works
    const readingOnly = await request(app).get(
      `/api/public/shelf/${token}?status=reading`
    );
    expect(readingOnly.status).toBe(200);
    expect(readingOnly.body.counts.total).toBe(3);
    expect(readingOnly.body.books).toHaveLength(1);
    expect(readingOnly.body.books[0].title).toBe('Dune');

    const wantOnly = await request(app).get(
      `/api/public/shelf/${token}?status=want_to_read`
    );
    expect(wantOnly.status).toBe(200);
    expect(wantOnly.body.books).toHaveLength(1);
    expect(wantOnly.body.books[0].title).toBe('Project Hail Mary');

    const invalidStatus = await request(app).get(
      `/api/public/shelf/${token}?status=archived`
    );
    expect(invalidStatus.status).toBe(400);

    db.close();
  });

  it('immediately returns 404 when share is disabled or token is regenerated', async () => {
    const db = createDatabase(':memory:');
    const app = createApp({ db });
    const cookie = await signupAndGetCookie(app, 'Reader One', 'r1@example.com');

    const enableRes = await request(app)
      .put('/api/share')
      .set('Cookie', cookie)
      .send({ enabled: true });
    const firstToken: string = enableRes.body.token;

    expect((await request(app).get(`/api/public/shelf/${firstToken}`)).status).toBe(
      200
    );

    // Disable sharing -> old token returns 404 immediately
    const disableRes = await request(app)
      .put('/api/share')
      .set('Cookie', cookie)
      .send({ enabled: false });
    expect(disableRes.status).toBe(200);
    expect(disableRes.body.enabled).toBe(false);

    expect((await request(app).get(`/api/public/shelf/${firstToken}`)).status).toBe(
      404
    );

    // Regenerate -> new token works and old token stays 404
    const regenRes = await request(app)
      .post('/api/share/regenerate')
      .set('Cookie', cookie);
    expect(regenRes.status).toBe(200);
    expect(regenRes.body.enabled).toBe(true);
    const secondToken: string = regenRes.body.token;
    expect(secondToken).not.toBe(firstToken);

    expect((await request(app).get(`/api/public/shelf/${firstToken}`)).status).toBe(
      404
    );
    expect(
      (await request(app).get(`/api/public/shelf/${secondToken}`)).status
    ).toBe(200);

    db.close();
  });

  it('supports /api/settings/public-shelf and /api/public/shelves/:token without leaking owner name, email, or notes', async () => {
    const db = createDatabase(':memory:');
    const app = createApp({ db });
    const fullName = 'Secret Owner Name';
    const email = 'secret.owner@example.com';
    const secretNote = 'PRIVATE_NOTE_DO_NOT_LEAK';
    const cookie = await signupAndGetCookie(app, fullName, email);

    await request(app)
      .post('/api/books')
      .set('Cookie', cookie)
      .send({
        title: 'Jane Eyre',
        author: 'Charlotte Bronte',
        cover_url: 'https://covers.openlibrary.org/b/id/2-M.jpg',
        status: 'Finished',
        rating: 5,
        notes: secretNote,
      });

    // GET /api/settings/public-shelf -> initially disabled
    const initRes = await request(app)
      .get('/api/settings/public-shelf')
      .set('Cookie', cookie);
    expect(initRes.status).toBe(200);
    expect(initRes.body).toEqual({ enabled: false, token: null });

    // PATCH /api/settings/public-shelf -> enable & auto-generate token
    const patchOn = await request(app)
      .patch('/api/settings/public-shelf')
      .set('Cookie', cookie)
      .send({ enabled: true });
    expect(patchOn.status).toBe(200);
    expect(patchOn.body.enabled).toBe(true);
    const token1: string = patchOn.body.token;
    expect(token1.length).toBeGreaterThanOrEqual(12);

    // GET /api/public/shelves/:token (no auth cookie)
    const pubRes = await request(app).get(`/api/public/shelves/${token1}`);
    expect(pubRes.status).toBe(200);
    expect(Object.keys(pubRes.body).sort()).toEqual(['books', 'counts']);
    expect(pubRes.body.books).toEqual([
      {
        title: 'Jane Eyre',
        author: 'Charlotte Bronte',
        cover_url: 'https://covers.openlibrary.org/b/id/2-M.jpg',
        status: 'Finished',
      },
    ]);

    const bodyStr = JSON.stringify(pubRes.body);
    expect(bodyStr).not.toContain(fullName);
    expect(bodyStr).not.toContain(email);
    expect(bodyStr).not.toContain(secretNote);

    // POST /api/settings/public-shelf/regenerate -> invalidates old token
    const regen = await request(app)
      .post('/api/settings/public-shelf/regenerate')
      .set('Cookie', cookie);
    expect(regen.status).toBe(200);
    const token2: string = regen.body.token;
    expect(token2).not.toBe(token1);

    expect((await request(app).get(`/api/public/shelves/${token1}`)).status).toBe(
      404
    );
    expect((await request(app).get(`/api/public/shelves/${token2}`)).status).toBe(
      200
    );

    // PATCH enabled: false -> 404
    await request(app)
      .patch('/api/settings/public-shelf')
      .set('Cookie', cookie)
      .send({ enabled: false });
    expect((await request(app).get(`/api/public/shelves/${token2}`)).status).toBe(
      404
    );

    db.close();
  });
});
