import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type Database from 'better-sqlite3';
import { createDatabase } from '../src/db';
import { createApp } from '../src/app';

describe('Collections & Tags API', () => {
  let db: Database.Database;
  let app: ReturnType<typeof createApp>;
  let agent: ReturnType<typeof request.agent>;

  beforeEach(async () => {
    db = createDatabase(':memory:');
    app = createApp({ db });
    agent = request.agent(app);

    const signup = await agent.post('/api/auth/signup').send({
      full_name: 'Collector One',
      email: 'collector1@example.com',
      password: 'password123',
    });
    expect(signup.status).toBe(201);
  });

  afterEach(() => {
    db.close();
  });

  it('creates, lists with book_count + cover_urls, renames, and deletes collections while keeping books intact', async () => {
    expect((await agent.post('/api/collections').send({ name: '   ' })).status).toBe(400);

    const colRes = await agent
      .post('/api/collections')
      .send({ name: '  Favourites  ' });
    expect(colRes.status).toBe(201);
    expect(colRes.body.collection).toMatchObject({
      name: 'Favourites',
      book_count: 0,
      cover_urls: [],
    });
    const colId = colRes.body.collection.id as number;

    // Case-insensitive duplicate rejected with 409
    expect(
      (await agent.post('/api/collections').send({ name: 'favourites' })).status
    ).toBe(409);

    // Add 4 books with covers and assign them to the collection
    const bookIds: number[] = [];
    for (let i = 1; i <= 4; i++) {
      const b = await agent.post('/api/books').send({
        title: `Fav Book ${i}`,
        cover_url: `https://example.com/c${i}.jpg`,
      });
      bookIds.push(b.body.book.id);
      const putRes = await agent
        .put(`/api/books/${b.body.book.id}/collections`)
        .send({ collection_ids: [colId] });
      expect(putRes.status).toBe(200);
    }

    const listRes = await agent.get('/api/collections');
    expect(listRes.status).toBe(200);
    expect(listRes.body.collections).toHaveLength(1);
    expect(listRes.body.collections[0].book_count).toBe(4);
    expect(listRes.body.collections[0].cover_urls).toHaveLength(3);

    // Rename collection
    const renameRes = await agent
      .patch(`/api/collections/${colId}`)
      .send({ name: 'Top Picks' });
    expect(renameRes.status).toBe(200);
    expect(renameRes.body.collection.name).toBe('Top Picks');

    // Delete collection -> books must remain in books table!
    const delRes = await agent.delete(`/api/collections/${colId}`);
    expect(delRes.status).toBe(200);

    const remainingBooks = await agent.get('/api/books');
    expect(remainingBooks.body.total).toBe(4);
    expect(
      db.prepare('SELECT COUNT(*) AS cnt FROM book_collections').get()
    ).toEqual({ cnt: 0 });
  });

  it('cascades book_collections and book_tags when a book is deleted', async () => {
    const col = await agent.post('/api/collections').send({ name: 'Sci-Fi' });
    const book = await agent.post('/api/books').send({ title: 'Dune' });
    const colId = col.body.collection.id;
    const bookId = book.body.book.id;

    await agent
      .put(`/api/books/${bookId}/collections`)
      .send({ collection_ids: [colId] });
    const tagRes = await agent
      .post(`/api/books/${bookId}/tags`)
      .send({ name: '  Classic  ' });
    expect(tagRes.status).toBe(201);
    expect(tagRes.body.tag.name).toBe('classic');

    expect(
      db.prepare('SELECT COUNT(*) AS cnt FROM book_collections').get()
    ).toEqual({ cnt: 1 });
    expect(db.prepare('SELECT COUNT(*) AS cnt FROM book_tags').get()).toEqual({
      cnt: 1,
    });

    await agent.delete(`/api/books/${bookId}`);

    expect(
      db.prepare('SELECT COUNT(*) AS cnt FROM book_collections').get()
    ).toEqual({ cnt: 0 });
    expect(db.prepare('SELECT COUNT(*) AS cnt FROM book_tags').get()).toEqual({
      cnt: 0,
    });

    const tagsAfter = await agent.get('/api/tags');
    expect(tagsAfter.body.tags).toEqual([]);
  });

  it('supports combined status + collection_id filtering, tag filtering, pagination, and returns collections/tags on books', async () => {
    const col = await agent.post('/api/collections').send({ name: 'Summer 2026' });
    const colId = col.body.collection.id;

    for (let i = 1; i <= 5; i++) {
      const b = await agent.post('/api/books').send({
        title: `Summer Book ${i}`,
        status: i <= 3 ? 'Finished' : 'Reading',
      });
      await agent
        .put(`/api/books/${b.body.book.id}/collections`)
        .send({ collection_ids: [colId] });
      if (i <= 2) {
        await agent.post(`/api/books/${b.body.book.id}/tags`).send({ name: 'Gothic' });
      }
    }

    // Add a Finished book NOT in the collection
    await agent.post('/api/books').send({
      title: 'Outside Book',
      status: 'Finished',
    });

    const filtered = await agent.get(
      `/api/books?status=Finished&collection_id=${colId}&page=1&limit=2`
    );
    expect(filtered.status).toBe(200);
    expect(filtered.body.total).toBe(3);
    expect(filtered.body.totalPages).toBe(2);
    expect(filtered.body.books).toHaveLength(2);
    expect(filtered.body.books[0].collections).toEqual([
      { id: colId, name: 'Summer 2026' },
    ]);

    const tagsList = await agent.get('/api/tags');
    expect(tagsList.status).toBe(200);
    expect(tagsList.body.tags).toHaveLength(1);
    expect(tagsList.body.tags[0]).toMatchObject({
      name: 'gothic',
      book_count: 2,
    });

    const byTag = await agent.get('/api/books?tag=gothic');
    expect(byTag.status).toBe(200);
    expect(byTag.body.total).toBe(2);
    expect(byTag.body.books[0].tags).toEqual([
      { id: tagsList.body.tags[0].id, name: 'gothic' },
    ]);

    // Remove tag from one book -> book_count drops to 1
    const firstBookId = byTag.body.books[0].id;
    const tagId = tagsList.body.tags[0].id;
    const removeTag = await agent.delete(`/api/books/${firstBookId}/tags/${tagId}`);
    expect(removeTag.status).toBe(200);

    const tagsAfterRemove = await agent.get('/api/tags');
    expect(tagsAfterRemove.body.tags[0].book_count).toBe(1);
  });

  it('prevents another user from viewing, modifying, deleting, or assigning another users collection or tags (404)', async () => {
    const colA = await agent.post('/api/collections').send({ name: 'Private Shelf' });
    const bookA = await agent.post('/api/books').send({ title: 'User A Book' });
    const colAId = colA.body.collection.id;
    const bookAId = bookA.body.book.id;

    const agentB = request.agent(app);
    await agentB.post('/api/auth/signup').send({
      full_name: 'Collector Two',
      email: 'collector2@example.com',
      password: 'password123',
    });
    const bookB = await agentB.post('/api/books').send({ title: 'User B Book' });
    const bookBId = bookB.body.book.id;

    // User B does not see User A's collection
    const listB = await agentB.get('/api/collections');
    expect(listB.body.collections).toEqual([]);

    // User B cannot rename or delete User A's collection
    expect(
      (await agentB.patch(`/api/collections/${colAId}`).send({ name: 'Hacked' })).status
    ).toBe(404);
    expect((await agentB.delete(`/api/collections/${colAId}`)).status).toBe(404);

    // User B cannot assign User A's collection to User B's book
    expect(
      (
        await agentB
          .put(`/api/books/${bookBId}/collections`)
          .send({ collection_ids: [colAId] })
      ).status
    ).toBe(404);

    // User B cannot tag User A's book
    expect(
      (await agentB.post(`/api/books/${bookAId}/tags`).send({ name: 'hacked' })).status
    ).toBe(404);
  });
});
