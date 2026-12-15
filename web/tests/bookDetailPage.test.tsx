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
let mockBookIdParam = '42';

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useParams: () => ({ id: mockBookIdParam }),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import BookDetailPage from '@/app/books/[id]/page';
import type { Book } from '@/lib/api';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeBook(overrides: Partial<Book> = {}): Book {
  return {
    id: 42,
    user_id: 1,
    google_id: 'gid-42',
    title: 'The Hobbit',
    author: 'J.R.R. Tolkien',
    description: 'There and back again.',
    cover_url: null,
    year: 1937,
    status: 'Want to read',
    rating: null,
    notes: null,
    created_at: '2026-01-01 00:00:00',
    updated_at: '2026-01-01 00:00:00',
    ...overrides,
  };
}

describe('Book Detail Page (/books/[id])', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockReplace.mockReset();
    mockPush.mockReset();
    mockBookIdParam = '42';
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
  });

  it('updates status immediately, saves rating and notes, and deletes with confirmation', async () => {
    let currentBook = makeBook();

    mockFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(jsonResponse({ user: { id: 1, email: 'reader@example.com' } }));
      }
      if (url === '/api/books/42' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(jsonResponse({ book: currentBook }));
      }
      if (url === '/api/books/42' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body));
        currentBook = { ...currentBook, ...body };
        return Promise.resolve(jsonResponse({ book: currentBook }));
      }
      if (url === '/api/books/42' && init?.method === 'DELETE') {
        return Promise.resolve(jsonResponse({ deleted: true, id: 42 }));
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<BookDetailPage />);

    expect(
      await screen.findByRole('heading', { name: 'The Hobbit' })
    ).toBeInTheDocument();

    // Immediate status update
    await user.click(screen.getByRole('button', { name: 'Reading' }));
    expect(await screen.findByText('Status updated.')).toBeInTheDocument();

    const statusPatch = mockFetch.mock.calls.find(
      ([url, init]) => url === '/api/books/42' && init?.method === 'PATCH'
    );
    expect(JSON.parse(String(statusPatch![1].body))).toEqual({ status: 'Reading' });

    // Rating (4 stars) + Notes + Save changes
    await user.click(screen.getByRole('button', { name: 'Rate 4 out of 5' }));
    await user.type(screen.getByLabelText('Notes'), 'Cozy adventure!');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Changes saved.')).toBeInTheDocument();
    const detailsPatch = mockFetch.mock.calls.filter(
      ([url, init]) => url === '/api/books/42' && init?.method === 'PATCH'
    )[1];
    expect(JSON.parse(String(detailsPatch[1].body))).toEqual({
      rating: 4,
      notes: 'Cozy adventure!',
    });

    // Confirmed delete
    await user.click(screen.getByRole('button', { name: 'Delete book' }));
    expect(screen.getByText('Delete this book?')).toBeInTheDocument();
    expect(
      mockFetch.mock.calls.some(([, init]) => init?.method === 'DELETE')
    ).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Confirm delete' }));

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/');
    });
  });

  it('shows a clear message when the book returns 404', async () => {
    mockBookIdParam = '999';
    mockFetch.mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(jsonResponse({ user: { id: 1, email: 'reader@example.com' } }));
      }
      if (url === '/api/books/999') {
        return Promise.resolve(jsonResponse({ error: 'Book not found' }, 404));
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(<BookDetailPage />);

    expect(
      await screen.findByRole('heading', { name: 'Book not found' })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to dashboard' })).toHaveAttribute(
      'href',
      '/'
    );
  });
});
