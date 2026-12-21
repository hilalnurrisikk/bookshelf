import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import { createDatabase } from '../src/db';
import { createApp } from '../src/app';

describe('Profile Settings, Token Revocation & Account Deletion API', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    db = createDatabase(':memory:');
    app = createApp({ db });
  });

  afterEach(() => {
    db.close();
  });

  it('rejects email change on wrong password and returns neutral message when email is taken', async () => {
    const agentA = request.agent(app);
    await agentA.post('/api/auth/signup').send({
      full_name: 'Alice',
      email: 'alice@example.com',
      password: 'password123',
    });

    const agentB = request.agent(app);
    await agentB.post('/api/auth/signup').send({
      full_name: 'Bob',
      email: 'bob@example.com',
      password: 'password123',
    });

    const wrongPass = await agentA.patch('/api/auth/email').send({
      email: 'alice-new@example.com',
      current_password: 'wrongpassword',
    });
    expect(wrongPass.status).toBe(401);

    const takenEmail = await agentA.patch('/api/auth/email').send({
      email: 'bob@example.com',
      current_password: 'password123',
    });
    expect(takenEmail.status).toBe(400);
    expect(takenEmail.body.error).toBe('Could not update email with that address.');
    expect(takenEmail.body.error.toLowerCase()).not.toContain('already');

    const okChange = await agentA.patch('/api/auth/email').send({
      email: 'alice-new@example.com',
      current_password: 'password123',
    });
    expect(okChange.status).toBe(200);
    expect(okChange.body.user.email).toBe('alice-new@example.com');
  });

  it('invalidates old cookies after password change while keeping the current session active', async () => {
    const signupRes = await request(app).post('/api/auth/signup').send({
      full_name: 'Session User',
      email: 'session@example.com',
      password: 'oldpassword1',
    });
    expect(signupRes.status).toBe(201);
    const oldCookies = signupRes.headers['set-cookie'] as unknown as string[];

    // Wrong current password rejected
    const wrongPass = await request(app)
      .patch('/api/auth/password')
      .set('Cookie', oldCookies)
      .send({
        current_password: 'wrongpassword',
        new_password: 'newpassword1',
      });
    expect(wrongPass.status).toBe(401);

    // Short new password rejected
    const shortPass = await request(app)
      .patch('/api/auth/password')
      .set('Cookie', oldCookies)
      .send({
        current_password: 'oldpassword1',
        new_password: '123',
      });
    expect(shortPass.status).toBe(400);

    // Valid password change returns a fresh cookie and bumps token_version
    const changeRes = await request(app)
      .patch('/api/auth/password')
      .set('Cookie', oldCookies)
      .send({
        current_password: 'oldpassword1',
        new_password: 'newpassword1',
      });
    expect(changeRes.status).toBe(200);
    const newCookies = changeRes.headers['set-cookie'] as unknown as string[];
    expect(newCookies).toBeDefined();

    // Old cookie is immediately revoked (401)
    const oldMe = await request(app).get('/api/auth/me').set('Cookie', oldCookies);
    expect(oldMe.status).toBe(401);

    const oldBooks = await request(app).get('/api/books').set('Cookie', oldCookies);
    expect(oldBooks.status).toBe(401);

    // New cookie stays logged in (200)
    const newMe = await request(app).get('/api/auth/me').set('Cookie', newCookies);
    expect(newMe.status).toBe(200);
    expect(newMe.body.user.email).toBe('session@example.com');
  });

  it('rolls back account deletion completely on transaction failure, and deletes all data + revokes cookie on success', async () => {
    const signupRes = await request(app).post('/api/auth/signup').send({
      full_name: 'Delete Me',
      email: 'delete@example.com',
      password: 'password123',
    });
    const cookies = signupRes.headers['set-cookie'] as unknown as string[];

    const bookRes = await request(app)
      .post('/api/books')
      .set('Cookie', cookies)
      .send({ title: 'My Book' });
    const bookId = bookRes.body.book.id;

    const colRes = await request(app)
      .post('/api/collections')
      .set('Cookie', cookies)
      .send({ name: 'Favs' });
    await request(app)
      .put(`/api/books/${bookId}/collections`)
      .set('Cookie', cookies)
      .send({ collection_ids: [colRes.body.collection.id] });
    await request(app)
      .post(`/api/books/${bookId}/tags`)
      .set('Cookie', cookies)
      .send({ name: 'classic' });
    await request(app)
      .post(`/api/books/${bookId}/quotes`)
      .set('Cookie', cookies)
      .send({ content: 'Great quote' });
    await request(app)
      .put('/api/goals/2026')
      .set('Cookie', cookies)
      .send({ target_books: 20 });

    // Validation checks
    const badConfirm = await request(app)
      .delete('/api/auth/account')
      .set('Cookie', cookies)
      .send({ confirmation: 'NOPE', current_password: 'password123' });
    expect(badConfirm.status).toBe(400);

    const badPass = await request(app)
      .delete('/api/auth/account')
      .set('Cookie', cookies)
      .send({ confirmation: 'DELETE', current_password: 'wrong' });
    expect(badPass.status).toBe(401);

    // Simulate mid-transaction failure via trigger -> verify full rollback
    db.exec(`
      CREATE TRIGGER fail_user_delete
      BEFORE DELETE ON users
      BEGIN
        SELECT RAISE(ABORT, 'simulated failure');
      END;
    `);

    const failedDelete = await request(app)
      .delete('/api/auth/account')
      .set('Cookie', cookies)
      .send({ confirmation: 'DELETE', current_password: 'password123' });
    expect(failedDelete.status).toBe(500);

    // All user data must still exist because transaction rolled back
    expect(db.prepare('SELECT COUNT(*) AS c FROM users').get()).toEqual({ c: 1 });
    expect(db.prepare('SELECT COUNT(*) AS c FROM books').get()).toEqual({ c: 1 });
    expect(db.prepare('SELECT COUNT(*) AS c FROM collections').get()).toEqual({ c: 1 });
    expect(db.prepare('SELECT COUNT(*) AS c FROM tags').get()).toEqual({ c: 1 });
    expect(db.prepare('SELECT COUNT(*) AS c FROM book_quotes').get()).toEqual({ c: 1 });
    expect(db.prepare('SELECT COUNT(*) AS c FROM reading_goals').get()).toEqual({ c: 1 });

    // Remove trigger and delete cleanly
    db.exec('DROP TRIGGER fail_user_delete;');

    const okDelete = await request(app)
      .delete('/api/auth/account')
      .set('Cookie', cookies)
      .send({ confirmation: 'DELETE', current_password: 'password123' });
    expect(okDelete.status).toBe(200);
    expect(okDelete.body).toEqual({ deleted: true });

    expect(db.prepare('SELECT COUNT(*) AS c FROM users').get()).toEqual({ c: 0 });
    expect(db.prepare('SELECT COUNT(*) AS c FROM books').get()).toEqual({ c: 0 });
    expect(db.prepare('SELECT COUNT(*) AS c FROM collections').get()).toEqual({ c: 0 });
    expect(db.prepare('SELECT COUNT(*) AS c FROM tags').get()).toEqual({ c: 0 });
    expect(db.prepare('SELECT COUNT(*) AS c FROM book_quotes').get()).toEqual({ c: 0 });
    expect(db.prepare('SELECT COUNT(*) AS c FROM reading_goals').get()).toEqual({ c: 0 });

    // Previously issued cookie must no longer work
    const afterDeleteMe = await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookies);
    expect(afterDeleteMe.status).toBe(401);
  });
});
