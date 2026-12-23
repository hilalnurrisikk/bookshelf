import crypto from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { createDatabase } from '../src/db';
import type { PasswordResetMailPayload } from '../src/services/mailer';

describe('Forgot Password & Reset Password API', () => {
  it('prevents user enumeration by returning the same 200 response for known and unknown emails', async () => {
    const db = createDatabase(':memory:');
    const sent: PasswordResetMailPayload[] = [];
    const app = createApp({
      db,
      sendResetEmail: (payload) => {
        sent.push(payload);
      },
    });

    await request(app).post('/api/auth/signup').send({
      full_name: 'Ada Lovelace',
      email: 'ada@example.com',
      password: 'oldpassword123',
    });

    const knownRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'ada@example.com' });
    const unknownRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'nobody@example.com' });

    expect(knownRes.status).toBe(200);
    expect(unknownRes.status).toBe(200);
    expect(knownRes.body).toEqual(unknownRes.body);
    expect(knownRes.body.message).toBe(
      "If an account exists for that email, we've sent a password reset link."
    );
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('ada@example.com');
    expect(sent[0].resetUrl).toContain('/reset-password?token=');

    db.close();
  });

  it('stores only SHA-256 hash of token in DB, invalidates prior unused tokens, and rejects expired or reused tokens', async () => {
    const db = createDatabase(':memory:');
    const sent: PasswordResetMailPayload[] = [];
    const app = createApp({
      db,
      sendResetEmail: (payload) => {
        sent.push(payload);
      },
    });

    const signupRes = await request(app).post('/api/auth/signup').send({
      full_name: 'Grace Hopper',
      email: 'grace@example.com',
      password: 'oldpassword123',
    });
    const oldSessionCookie = signupRes.headers['set-cookie'];

    // First forgot-password request
    await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'grace@example.com' });
    const firstToken = new URL(sent[0].resetUrl).searchParams.get('token')!;
    expect(firstToken.length).toBeGreaterThanOrEqual(20);

    // Raw token must NEVER be stored in SQLite
    const rowsAfterFirst = db
      .prepare('SELECT token_hash, used_at FROM password_reset_tokens')
      .all() as Array<{ token_hash: string; used_at: string | null }>;
    expect(rowsAfterFirst).toHaveLength(1);
    expect(rowsAfterFirst[0].token_hash).not.toBe(firstToken);
    expect(rowsAfterFirst[0].token_hash).toBe(
      crypto.createHash('sha256').update(firstToken, 'utf8').digest('hex')
    );

    // Second forgot-password request invalidates first token
    await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'grace@example.com' });
    const secondToken = new URL(sent[1].resetUrl).searchParams.get('token')!;
    expect(secondToken).not.toBe(firstToken);

    const useFirstRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: firstToken, newPassword: 'newpassword456' });
    expect(useFirstRes.status).toBe(400);

    // Short password rejected
    const shortPwRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: secondToken, newPassword: 'short' });
    expect(shortPwRes.status).toBe(400);

    // Successful reset with second token
    const resetRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: secondToken, newPassword: 'newpassword456' });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.ok).toBe(true);
    expect(resetRes.body.message).toBe(
      'Your password has been updated. You can log in now.'
    );

    // Reusing the same token must fail with 400
    const reuseRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: secondToken, newPassword: 'anotherpassword789' });
    expect(reuseRes.status).toBe(400);

    // Existing session cookie must be revoked (401)
    const oldMeRes = await request(app)
      .get('/api/auth/me')
      .set('Cookie', oldSessionCookie);
    expect(oldMeRes.status).toBe(401);

    // Old password no longer works
    const oldLoginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'grace@example.com', password: 'oldpassword123' });
    expect(oldLoginRes.status).toBe(401);

    // New password works
    const newLoginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'grace@example.com', password: 'newpassword456' });
    expect(newLoginRes.status).toBe(200);

    // Expired token is rejected with 400
    const expiredRaw = 'expired-test-token-value-12345';
    const expiredHash = crypto
      .createHash('sha256')
      .update(expiredRaw, 'utf8')
      .digest('hex');
    db.prepare(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES (?, ?, ?)`
    ).run(1, expiredHash, new Date(Date.now() - 60_000).toISOString());

    const expiredRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: expiredRaw, newPassword: 'validpassword999' });
    expect(expiredRes.status).toBe(400);

    // Default console logger fallback works without SMTP
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const defaultApp = createApp({ db });
    await request(defaultApp)
      .post('/api/auth/forgot-password')
      .send({ email: 'grace@example.com' });
    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('/reset-password?token=')
    );
    logSpy.mockRestore();

    db.close();
  });
});
