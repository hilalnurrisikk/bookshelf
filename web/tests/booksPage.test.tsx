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
let mockSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  usePathname: () => '/books',
  useSearchParams: () => mockSearchParams,
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import BooksPage from '@/app/books/page';
import type { Book } from '@/lib/api';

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
    status: 'Want to read',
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

describe('All Books Page (/books)', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockReplace.mockReset();
    mockPush.mockReset();
    mockSearchParams = new URLSearchParams();
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
  });

  it('paginates books 8 per page and resets to page 1 when status filter changes', async () => {
    const requestedUrls: string[] = [];

    mockFetch.mockImplementation((url: string) => {
      requestedUrls.push(url);
      if (url === '/api/auth/me') {
        return Promise.resolve(jsonResponse({ user: { id: 1, email: 'reader@example.com' } }));
      }
      if (url === '/api/books?page=1&limit=8') {
        return Promise.resolve(
          jsonResponse({
            books: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => makeBook(i)),
            total: 10,
            page: 1,
            limit: 8,
            totalPages: 2,
          })
        );
      }
      if (url === '/api/books?page=2&limit=8') {
        return Promise.resolve(
          jsonResponse({
            books: [9, 10].map((i) => makeBook(i)),
            total: 10,
            page: 2,
            limit: 8,
            totalPages: 2,
          })
        );
      }
      if (url === '/api/books?status=Reading&page=1&limit=8') {
        return Promise.resolve(
          jsonResponse({
            books: [makeBook(99, { title: 'Reading Match', status: 'Reading' })],
            total: 1,
            page: 1,
            limit: 8,
            totalPages: 1,
          })
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<BooksPage />);

    expect(
      await screen.findByRole('link', { name: '← Back to dashboard' })
    ).toHaveAttribute('href', '/');
    expect(await screen.findByText('Showing 1-8 of 10 books')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByText('Showing 9-10 of 10 books')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();

    // Switching status filter while on page 2 must reset to page 1
    await user.click(screen.getByRole('button', { name: 'Reading' }));

    expect(
      await screen.findByRole('heading', { name: 'Reading Match' })
    ).toBeInTheDocument();
    expect(screen.getByText('Showing 1-1 of 1 books')).toBeInTheDocument();

    await waitFor(() => {
      expect(requestedUrls).toContain('/api/books?status=Reading&page=1&limit=8');
    });
  });

  it('applies search query from URL and resets page on title filter input', async () => {
    mockSearchParams = new URLSearchParams('search=dune');
    const requestedUrls: string[] = [];

    mockFetch.mockImplementation((url: string) => {
      requestedUrls.push(url);
      if (url === '/api/auth/me') {
        return Promise.resolve(jsonResponse({ user: { id: 1, email: 'reader@example.com' } }));
      }
      if (url.startsWith('/api/books?')) {
        return Promise.resolve(
          jsonResponse({
            books: [makeBook(1, { title: 'Dune' })],
            total: 1,
            page: 1,
            limit: 8,
            totalPages: 1,
          })
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<BooksPage />);

    expect(await screen.findByRole('link', { name: /Dune/i })).toBeInTheDocument();
    expect(requestedUrls).toContain('/api/books?search=dune&page=1&limit=8');

    const titleFilter = screen.getByLabelText('Filter books by title');
    await user.clear(titleFilter);
    await user.type(titleFilter, 'solaris');

    await waitFor(() => {
      expect(requestedUrls).toContain('/api/books?search=solaris&page=1&limit=8');
    });
  });
});
