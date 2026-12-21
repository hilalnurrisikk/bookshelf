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
  usePathname: () => '/',
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import DashboardPage from '@/app/page';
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

describe('Dashboard Page (/)', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockReplace.mockReset();
    mockPush.mockReset();
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
  });

  it('shows empty state when totalCount is 0 and links to /books/new', async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(jsonResponse({ user: { id: 1, email: 'reader@example.com' } }));
      }
      if (url === '/api/books/stats') {
        return Promise.resolve(
          jsonResponse({
            totalCount: 0,
            readingCount: 0,
            finishedThisYearCount: 0,
            readingBooks: [],
            recentBooks: [],
          })
        );
      }
      if (url.startsWith('/api/books?')) {
        return Promise.resolve(
          jsonResponse({ books: [], total: 0, page: 1, limit: 4, totalPages: 0 })
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(<DashboardPage />);

    expect(
      await screen.findByRole('heading', { name: 'Your bookshelf is empty' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: '+ Add your first book' })
    ).toHaveAttribute('href', '/books/new');
  });

  it('renders stats, currently reading, recently added, all books preview, and header search', async () => {
    const readingBook = makeBook(101, {
      title: 'Dune',
      author: 'Frank Herbert',
      status: 'Reading',
      cover_url: 'https://example.com/dune.jpg',
      page_count: 280,
      current_page: 112,
    });
    const recentBooks = [1, 2, 3, 4, 5, 6].map((i) =>
      makeBook(i, { title: `Recent ${i}`, status: i === 1 ? 'Finished' : 'Want to read' })
    );
    const previewBooks = [1, 2, 3, 4].map((i) => makeBook(i, { title: `Preview ${i}` }));

    mockFetch.mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(jsonResponse({ user: { id: 1, email: 'reader@example.com' } }));
      }
      if (url === '/api/books/stats') {
        return Promise.resolve(
          jsonResponse({
            totalCount: 12,
            readingCount: 1,
            finishedThisYearCount: 4,
            readingBooks: [readingBook],
            recentBooks,
          })
        );
      }
      if (url === '/api/books?limit=6') {
        return Promise.resolve(
          jsonResponse({ books: previewBooks, total: 12, page: 1, limit: 6, totalPages: 2 })
        );
      }
      if (url.startsWith('/api/goals/')) {
        return Promise.resolve(
          jsonResponse({
            year: 2026,
            target_books: 12,
            finished_count: 4,
            remaining: 8,
            expected_by_now: 3,
            on_track: true,
            status_message: 'You are on track for this year.',
          })
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<DashboardPage />);

    expect(await screen.findByText('Total books')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('Reading now')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText(/reading goal/i)).toBeInTheDocument();
    expect(screen.getByText('4 of 12 books')).toBeInTheDocument();
    expect(
      screen.getByText('8 to go. You are on track for this year.')
    ).toBeInTheDocument();
    expect(screen.getByText('Page 112 of 280')).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Currently reading' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /\+ Add a book/i })).toHaveAttribute(
      'href',
      '/books/new'
    );
    expect(screen.getByRole('link', { name: /Dune/i })).toHaveAttribute(
      'href',
      '/books/101'
    );

    expect(screen.getByRole('heading', { name: 'Recently added' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Recent 6/i })).toHaveAttribute(
      'href',
      '/books/6'
    );

    expect(screen.getByRole('heading', { name: 'All books' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Show more →' })).toHaveAttribute(
      'href',
      '/books'
    );

    const searchInput = screen.getByLabelText('Search books by title');
    await user.type(searchInput, 'foundation{Enter}');

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/books?search=foundation');
    });
  });
});
