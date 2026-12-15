import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import { createDatabase } from '../src/db';
import { createApp } from '../src/app';
import { AUTH_COOKIE_NAME } from '../src/middleware/auth';

describe('Auth API (/api/auth)', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    db = createDatabase(':memory:');
    app = createApp({ db });
  });

  afterEach(() => {
    db.close();
  });

  describe('POST /api/auth/signup', () => {
    it('registers a user, hashes password with bcrypt, sets httpOnly cookie, and returns id + email', async () => {
      const res = await request(app).post('/api/auth/signup').send({
        email: '  Reader@Example.com ',
        password: 'supersecretpassword',
      });

      expect(res.status).toBe(201);
      expect(res.body.user).toEqual({
        id: 1,
        email: 'reader@example.com',
      });
      expect(res.body.user.password_hash).toBeUndefined();
      expect(res.body.user.password).toBeUndefined();

      const cookies = res.headers['set-cookie'] as unknown as string[] | undefined;
      expect(cookies).toBeDefined();
      expect(cookies!.some((c) => c.startsWith(`${AUTH_COOKIE_NAME}=`) && c.includes('HttpOnly'))).toBe(
        true
      );

      const row = db
        .prepare('SELECT email, password_hash FROM users WHERE id = ?')
        .get(1) as { email: string; password_hash: string };
      expect(row.email).toBe('reader@example.com');
      expect(row.password_hash).not.toBe('supersecretpassword');
      expect(row.password_hash.startsWith('$2')).toBe(true);
    });

    it('rejects invalid email or password shorter than 8 characters with 400', async () => {
      const badEmail = await request(app).post('/api/auth/signup').send({
        email: 'not-an-email',
        password: 'validpassword',
      });
      expect(badEmail.status).toBe(400);

      const shortPassword = await request(app).post('/api/auth/signup').send({
        email: 'user@example.com',
        password: '1234567',
      });
      expect(shortPassword.status).toBe(400);
    });

    it('returns 409 when email is already registered (case-insensitive)', async () => {
      await request(app).post('/api/auth/signup').send({
        email: 'dup@example.com',
        password: 'password123',
      });

      const duplicate = await request(app).post('/api/auth/signup').send({
        email: 'DUP@example.com',
        password: 'password123',
      });
      expect(duplicate.status).toBe(409);
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      await request(app).post('/api/auth/signup').send({
        email: 'login@example.com',
        password: 'correctpassword',
      });
    });

    it('logs in with valid credentials and sets httpOnly cookie', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'LOGIN@example.com',
        password: 'correctpassword',
      });

      expect(res.status).toBe(200);
      expect(res.body.user).toEqual({
        id: 1,
        email: 'login@example.com',
      });
      expect(res.body.user.password_hash).toBeUndefined();

      const cookies = res.headers['set-cookie'] as unknown as string[] | undefined;
      expect(cookies).toBeDefined();
      expect(cookies!.some((c) => c.startsWith(`${AUTH_COOKIE_NAME}=`) && c.includes('HttpOnly'))).toBe(
        true
      );
    });

    it('returns 401 with the same generic error for wrong password or unknown email', async () => {
      const wrongPassword = await request(app).post('/api/auth/login').send({
        email: 'login@example.com',
        password: 'wrongpassword',
      });
      const unknownEmail = await request(app).post('/api/auth/login').send({
        email: 'nobody@example.com',
        password: 'correctpassword',
      });

      expect(wrongPassword.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(wrongPassword.body).toEqual(unknownEmail.body);
      expect(wrongPassword.body.error).toBe('Invalid email or password');
    });
  });

  describe('GET /api/auth/me & POST /api/auth/logout & protected routes', () => {
    it('returns current user on /me when authenticated, and 401 after logout or without cookie', async () => {
      const unauthMe = await request(app).get('/api/auth/me');
      expect(unauthMe.status).toBe(401);

      const unauthBooks = await request(app).get('/api/books');
      expect(unauthBooks.status).toBe(401);

      const invalidCookieBooks = await request(app)
        .get('/api/books')
        .set('Cookie', `${AUTH_COOKIE_NAME}=invalid.jwt.token`);
      expect(invalidCookieBooks.status).toBe(401);

      const agent = request.agent(app);
      await agent.post('/api/auth/signup').send({
        email: 'me@example.com',
        password: 'password123',
      });

      const meRes = await agent.get('/api/auth/me');
      expect(meRes.status).toBe(200);
      expect(meRes.body.user).toEqual({
        id: 1,
        email: 'me@example.com',
      });

      const logoutRes = await agent.post('/api/auth/logout');
      expect(logoutRes.status).toBe(200);

      const meAfterLogout = await agent.get('/api/auth/me');
      expect(meAfterLogout.status).toBe(401);

      const booksAfterLogout = await agent.get('/api/books');
      expect(booksAfterLogout.status).toBe(401);
    });
  });
});
