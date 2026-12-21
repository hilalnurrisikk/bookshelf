import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import { createDatabase } from '../src/db';
import { createApp } from '../src/app';

const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
]);
const VALID_JPEG_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);

describe('Custom Cover Upload & CSV Import/Export API', () => {
  let db: Database.Database;
  let uploadDir: string;
  let app: ReturnType<typeof createApp>;
  let agent: ReturnType<typeof request.agent>;

  beforeEach(async () => {
    db = createDatabase(':memory:');
    uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bookshelf-uploads-'));
    app = createApp({ db, uploadDir });
    agent = request.agent(app);

    const signup = await agent.post('/api/auth/signup').send({
      full_name: 'Upload Tester',
      email: 'upload@example.com',
      password: 'password123',
    });
    expect(signup.status).toBe(201);
  });

  afterEach(() => {
    db.close();
    fs.rmSync(uploadDir, { recursive: true, force: true });
  });

  it('rejects a text file renamed to .png (400) and files larger than 2 MB (400)', async () => {
    const bookRes = await agent.post('/api/books').send({ title: 'Cover Test' });
    const bookId = bookRes.body.book.id;

    const fakePng = await agent
      .post(`/api/books/${bookId}/cover`)
      .attach('cover', Buffer.from('this is plain text, not a png!'), {
        filename: 'evil.png',
        contentType: 'image/png',
      });
    expect(fakePng.status).toBe(400);
    expect(fakePng.body.error).toContain('JPEG, PNG, and WebP');

    const oversized = Buffer.concat([
      VALID_PNG_BYTES,
      Buffer.alloc(2 * 1024 * 1024 + 100),
    ]);
    const tooBig = await agent
      .post(`/api/books/${bookId}/cover`)
      .attach('cover', oversized, {
        filename: 'huge.png',
        contentType: 'image/png',
      });
    expect(tooBig.status).toBe(400);
    expect(tooBig.body.error).toContain('2 MB');
  });

  it('saves valid cover with UUID filename, serves it, removes old file on replace, and removes file on book delete', async () => {
    const bookRes = await agent.post('/api/books').send({ title: 'Real Cover' });
    const bookId = bookRes.body.book.id;

    // Upload first cover (PNG)
    const firstUpload = await agent
      .post(`/api/books/${bookId}/cover`)
      .attach('cover', VALID_PNG_BYTES, {
        filename: 'my-secret-original-name.png',
        contentType: 'image/png',
      });
    expect(firstUpload.status).toBe(200);
    const firstUrl = firstUpload.body.book.cover_url as string;
    expect(firstUrl).toMatch(/^\/api\/uploads\/[0-9a-f-]{36}\.png$/);
    expect(firstUrl).not.toContain('my-secret-original-name');

    const firstFile = path.join(uploadDir, path.basename(firstUrl));
    expect(fs.existsSync(firstFile)).toBe(true);

    // Serve uploaded cover
    const served = await request(app).get(firstUrl);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toContain('image/png');
    expect(served.headers['x-content-type-options']).toBe('nosniff');

    // Replace with second cover (JPEG) -> first file must be unlinked
    const secondUpload = await agent
      .post(`/api/books/${bookId}/cover`)
      .attach('cover', VALID_JPEG_BYTES, {
        filename: 'second.jpg',
        contentType: 'image/jpeg',
      });
    expect(secondUpload.status).toBe(200);
    const secondUrl = secondUpload.body.book.cover_url as string;
    expect(secondUrl).toMatch(/^\/api\/uploads\/[0-9a-f-]{36}\.jpg$/);

    const secondFile = path.join(uploadDir, path.basename(secondUrl));
    expect(fs.existsSync(firstFile)).toBe(false);
    expect(fs.existsSync(secondFile)).toBe(true);

    // Delete book -> second file must be unlinked
    const delRes = await agent.delete(`/api/books/${bookId}`);
    expect(delRes.status).toBe(200);
    expect(fs.existsSync(secondFile)).toBe(false);
  });

  it('exports CSV and re-imports the same CSV as 0 added and all duplicates', async () => {
    await agent.post('/api/books').send({
      title: 'Dune',
      author: 'Frank Herbert',
      year: 1965,
      status: 'Finished',
      rating: 5,
      page_count: 412,
      finished_at: '2026-01-20',
      notes: 'Desert epic, with commas and "quotes"',
    });
    await agent.post('/api/books').send({
      title: 'Solaris',
      author: 'Stanislaw Lem',
      year: 1961,
      status: 'Reading',
      page_count: 224,
      current_page: 80,
    });

    const exportRes = await agent.get('/api/books/export');
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers['content-type']).toContain('text/csv');
    expect(exportRes.headers['content-disposition']).toContain(
      'bookshelf-export.csv'
    );
    expect(exportRes.text).toContain('Dune');
    expect(exportRes.text).toContain('Solaris');

    // Re-import exported CSV -> 0 added, 2 duplicates, 0 failed
    const reimportRes = await agent
      .post('/api/books/import')
      .attach('file', Buffer.from(exportRes.text, 'utf8'), {
        filename: 'bookshelf-export.csv',
        contentType: 'text/csv',
      });

    expect(reimportRes.status).toBe(200);
    expect(reimportRes.body).toEqual({
      added: 0,
      duplicates: 2,
      failed: [],
    });
  });

  it('imports Goodreads CSV with quoted commas, newlines, empty fields, and reports malformed rows partially', async () => {
    const csvContent = [
      'Title,Author,Exclusive Shelf,My Rating,Number of Pages,Date Read,My Review,Year Published',
      '"The Left Hand of Darkness, Anniversary Ed.","Ursula K. Le Guin",read,5,304,2026/02/14,"Line one\nLine two, brilliant!",1969',
      'Neuromancer,William Gibson,to-read,0,, , ,1984',
      ',Missing Title Author,read,4,200,2026/01/01,Broken row,2020',
      'Bad Rating Book,Some Author,read,9,180,2026/01/02,Too high rating,2021',
    ].join('\n');

    const res = await agent
      .post('/api/books/import')
      .attach('file', Buffer.from(csvContent, 'utf8'), {
        filename: 'goodreads_library_export.csv',
        contentType: 'text/csv',
      });

    expect(res.status).toBe(200);
    expect(res.body.added).toBe(2);
    expect(res.body.duplicates).toBe(0);
    expect(res.body.failed).toEqual([
      { row: 4, reason: 'Title is required' },
      { row: 5, reason: 'Invalid rating "9"' },
    ]);

    const listRes = await agent.get('/api/books?limit=10');
    expect(listRes.body.total).toBe(2);
    const leftHand = listRes.body.books.find(
      (b: { title: string }) => b.title.startsWith('The Left Hand')
    );
    expect(leftHand).toMatchObject({
      title: 'The Left Hand of Darkness, Anniversary Ed.',
      author: 'Ursula K. Le Guin',
      status: 'Finished',
      rating: 5,
      page_count: 304,
      current_page: 304,
      finished_at: '2026-02-14',
      notes: 'Line one\nLine two, brilliant!',
      year: 1969,
    });
  });
});
