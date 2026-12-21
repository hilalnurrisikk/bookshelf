import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockReplace = vi.fn();
const mockPush = vi.fn();
const mockRouter = {
  replace: mockReplace,
  push: mockPush,
};

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  usePathname: () => '/collections',
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import CollectionsPage from '@/app/collections/page';
import type { Book, CollectionSummary, TagSummary } from '@/lib/api';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeBook(id: number, overrides: Partial<Book> = {}): Book {
  return {
    id,
    user_id: 1,
    google_id: null,
    title: `Book ${id}`,
    author: `Author ${id}`,
    description: null,
    cover_url: null,
    year: 2024,
    status: 'Finished',
    rating: null,
    notes: null,
    started_at: null,
    finished_at: null,
    page_count: null,
    current_page: 0,
    created_at: '2026-01-01 00:00:00',
    updated_at: '2026-01-01 00:00:00',
    ...overrides,
  };
}

describe('Collections Page (/collections)', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockReplace.mockReset();
    mockPush.mockReset();
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
  });

  it('lists collections and tags, creates/renames/deletes collections, and filters books by tag', async () => {
    const initialCollections: CollectionSummary[] = [
      {
        id: 1,
        user_id: 1,
        name: 'Favourites',
        created_at: '2026-01-01 00:00:00',
        book_count: 1,
        cover_urls: ['https://example.com/c1.jpg'],
      },
    ];
    const initialTags: TagSummary[] = [{ id: 5, name: 'classic', book_count: 2 }];

    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(
          jsonResponse({
            user: { id: 1, full_name: 'Ada Lovelace', email: 'reader@example.com' },
          })
        );
      }
      if (url === '/api/collections' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(jsonResponse({ collections: initialCollections }));
      }
      if (url === '/api/collections' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        return Promise.resolve(
          jsonResponse(
            {
              collection: {
                id: 2,
                user_id: 1,
                name: body.name,
                created_at: '2026-02-01 00:00:00',
                book_count: 0,
                cover_urls: [],
              },
            },
            201
          )
        );
      }
      if (url === '/api/collections/2' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body));
        return Promise.resolve(
          jsonResponse({
            collection: {
              id: 2,
              user_id: 1,
              name: body.name,
              created_at: '2026-02-01 00:00:00',
              book_count: 0,
              cover_urls: [],
            },
          })
        );
      }
      if (url === '/api/collections/2' && init?.method === 'DELETE') {
        return Promise.resolve(jsonResponse({ deleted: true, id: 2 }));
      }
      if (url === '/api/tags') {
        return Promise.resolve(jsonResponse({ tags: initialTags }));
      }
      if (url.startsWith('/api/books?collection_id=1')) {
        return Promise.resolve(
          jsonResponse({
            books: [makeBook(10, { title: 'Dune' })],
            total: 1,
            page: 1,
            limit: 100,
            totalPages: 1,
          })
        );
      }
      if (url.startsWith('/api/books?collection_id=2')) {
        return Promise.resolve(
          jsonResponse({ books: [], total: 0, page: 1, limit: 100, totalPages: 0 })
        );
      }
      if (url.startsWith('/api/books?tag_id=5')) {
        return Promise.resolve(
          jsonResponse({
            books: [makeBook(20, { title: 'Frankenstein' })],
            total: 1,
            page: 1,
            limit: 100,
            totalPages: 1,
          })
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<CollectionsPage />);

    expect(
      await screen.findByRole('heading', { name: 'Your collections' })
    ).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Dune' })).toBeInTheDocument();

    // Create a new collection
    await user.click(screen.getByRole('button', { name: '+ New collection' }));
    await user.type(screen.getByLabelText('New collection name'), 'Summer 2026');
    await user.click(screen.getByRole('button', { name: 'Create' }));

    expect(
      (await screen.findAllByRole('heading', { name: 'Summer 2026' })).length
    ).toBeGreaterThan(0);

    // Rename it
    await user.click(screen.getByRole('button', { name: 'Rename' }));
    const renameInput = screen.getByLabelText('Rename collection');
    await user.clear(renameInput);
    await user.type(renameInput, 'Autumn Reads');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      (await screen.findAllByRole('heading', { name: 'Autumn Reads' })).length
    ).toBeGreaterThan(0);

    // Delete it with confirmation
    await user.click(screen.getByRole('button', { name: 'Delete collection' }));
    await user.click(screen.getByRole('button', { name: 'Confirm delete' }));

    await waitFor(() => {
      expect(
        screen.queryByRole('heading', { name: 'Autumn Reads' })
      ).not.toBeInTheDocument();
    });

    // Click tag pill and view tagged books
    await user.click(screen.getByRole('button', { name: /classic/i }));
    expect(
      await screen.findByRole('heading', { name: 'Frankenstein' })
    ).toBeInTheDocument();
  });
});
