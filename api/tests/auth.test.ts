import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import Database from 'better-sqlite3';
import { createDatabase, initSchema } from '../src/db';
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
    it('registers a user with trimmed full_name, hashes password with bcrypt, sets httpOnly cookie, and returns id + full_name + email', async () => {
      const res = await request(app).post('/api/auth/signup').send({
        full_name: '  Ada Lovelace  ',
        email: '  Reader@Example.com ',
        password: 'supersecretpassword',
      });

      expect(res.status).toBe(201);
      expect(res.body.user).toEqual({
        id: 1,
        full_name: 'Ada Lovelace',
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
        .prepare('SELECT full_name, email, password_hash FROM users WHERE id = ?')
        .get(1) as { full_name: string; email: string; password_hash: string };
      expect(row.full_name).toBe('Ada Lovelace');
      expect(row.email).toBe('reader@example.com');
      expect(row.password_hash).not.toBe('supersecretpassword');
      expect(row.password_hash.startsWith('$2')).toBe(true);
    });

    it('rejects missing/blank full_name, invalid email, or password shorter than 8 characters with 400', async () => {
      const missingName = await request(app).post('/api/auth/signup').send({
        email: 'user@example.com',
        password: 'validpassword',
      });
      expect(missingName.status).toBe(400);

      const blankName = await request(app).post('/api/auth/signup').send({
        full_name: '   ',
        email: 'user@example.com',
        password: 'validpassword',
      });
      expect(blankName.status).toBe(400);

      const badEmail = await request(app).post('/api/auth/signup').send({
        full_name: 'Jane Doe',
        email: 'not-an-email',
        password: 'validpassword',
      });
      expect(badEmail.status).toBe(400);

      const shortPassword = await request(app).post('/api/auth/signup').send({
        full_name: 'Jane Doe',
        email: 'user@example.com',
        password: '1234567',
      });
      expect(shortPassword.status).toBe(400);
    });

    it('returns 409 when email is already registered (case-insensitive)', async () => {
      await request(app).post('/api/auth/signup').send({
        full_name: 'First User',
        email: 'dup@example.com',
        password: 'password123',
      });

      const duplicate = await request(app).post('/api/auth/signup').send({
        full_name: 'Second User',
        email: 'DUP@example.com',
        password: 'password123',
      });
      expect(duplicate.status).toBe(409);
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      await request(app).post('/api/auth/signup').send({
        full_name: 'Login User',
        email: 'login@example.com',
        password: 'correctpassword',
      });
    });

    it('logs in with valid credentials, returns full_name, and sets httpOnly cookie', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'LOGIN@example.com',
        password: 'correctpassword',
      });

      expect(res.status).toBe(200);
      expect(res.body.user).toEqual({
        id: 1,
        full_name: 'Login User',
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
    it('returns current user with full_name on /me when authenticated, and 401 after logout or without cookie', async () => {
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
        full_name: 'Me User',
        email: 'me@example.com',
        password: 'password123',
      });

      const meRes = await agent.get('/api/auth/me');
      expect(meRes.status).toBe(200);
      expect(meRes.body.user).toEqual({
        id: 1,
        full_name: 'Me User',
        email: 'me@example.com',
        has_password: true,
        chatgpt_linked: false,
        chatgpt_email: null,
      });

      const logoutRes = await agent.post('/api/auth/logout');
      expect(logoutRes.status).toBe(200);

      const meAfterLogout = await agent.get('/api/auth/me');
      expect(meAfterLogout.status).toBe(401);

      const booksAfterLogout = await agent.get('/api/books');
      expect(booksAfterLogout.status).toBe(401);
    });
  });

  describe('PATCH /api/auth/profile', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app)
        .patch('/api/auth/profile')
        .send({ full_name: 'New Name' });
      expect(res.status).toBe(401);
    });

    it('updates full_name (trimmed) and rejects empty full_name with 400', async () => {
      const agent = request.agent(app);
      await agent.post('/api/auth/signup').send({
        full_name: 'Old Name',
        email: 'profile@example.com',
        password: 'password123',
      });

      const blankRes = await agent
        .patch('/api/auth/profile')
        .send({ full_name: '   ' });
      expect(blankRes.status).toBe(400);

      const okRes = await agent
        .patch('/api/auth/profile')
        .send({ full_name: '  Updated Name  ' });
      expect(okRes.status).toBe(200);
      expect(okRes.body.user).toEqual({
        id: 1,
        full_name: 'Updated Name',
        email: 'profile@example.com',
      });

      const meRes = await agent.get('/api/auth/me');
      expect(meRes.body.user.full_name).toBe('Updated Name');
    });

    it('validates current_password and new_password length, and updates password securely', async () => {
      const agent = request.agent(app);
      await agent.post('/api/auth/signup').send({
        full_name: 'Pass User',
        email: 'pass@example.com',
        password: 'oldpassword1',
      });

      const missingCurrent = await agent
        .patch('/api/auth/profile')
        .send({ new_password: 'newpassword1' });
      expect(missingCurrent.status).toBe(400);

      const shortNew = await agent.patch('/api/auth/profile').send({
        current_password: 'oldpassword1',
        new_password: 'short',
      });
      expect(shortNew.status).toBe(400);

      const wrongCurrent = await agent.patch('/api/auth/profile').send({
        current_password: 'wrongpassword',
        new_password: 'newpassword1',
      });
      expect(wrongCurrent.status).toBe(400);
      expect(wrongCurrent.body.error).toBe('Current password is incorrect');

      const success = await agent.patch('/api/auth/profile').send({
        full_name: 'Pass User Updated',
        current_password: 'oldpassword1',
        new_password: 'newpassword1',
      });
      expect(success.status).toBe(200);
      expect(success.body.user).toEqual({
        id: 1,
        full_name: 'Pass User Updated',
        email: 'pass@example.com',
      });

      // Old password must no longer work; new password must succeed
      const oldLogin = await request(app).post('/api/auth/login').send({
        email: 'pass@example.com',
        password: 'oldpassword1',
      });
      expect(oldLogin.status).toBe(401);

      const newLogin = await request(app).post('/api/auth/login').send({
        email: 'pass@example.com',
        password: 'newpassword1',
      });
      expect(newLogin.status).toBe(200);
    });
  });

  describe('Database migration for legacy users without full_name column', () => {
    it('adds full_name column safely without breaking existing user records', () => {
      const legacyDb = new Database(':memory:');
      legacyDb.exec(`
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);
      legacyDb
        .prepare('INSERT INTO users (email, password_hash) VALUES (?, ?)')
        .run('legacy@example.com', 'hashed');

      initSchema(legacyDb);

      const legacyUser = legacyDb
        .prepare('SELECT id, full_name, email FROM users WHERE email = ?')
        .get('legacy@example.com') as { id: number; full_name: string | null; email: string };
      expect(legacyUser).toEqual({
        id: 1,
        full_name: null,
        email: 'legacy@example.com',
      });

      legacyDb.close();
    });
  });
});
