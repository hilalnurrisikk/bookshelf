import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockReplace = vi.fn();
const mockPush = vi.fn();
const mockRouter = {
  replace: mockReplace,
  push: mockPush,
};

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  usePathname: () => '/books/new',
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import NewBookPage from '@/app/books/new/page';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Add Book Page (/books/new)', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockReplace.mockReset();
    mockPush.mockReset();
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('debounces Google Books search by 400ms and shows On your shelf / Add to shelf', async () => {
    vi.useFakeTimers();

    mockFetch.mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(jsonResponse({ user: { id: 1, email: 'reader@example.com' } }));
      }
      if (url === '/api/books/search?q=dune') {
        return Promise.resolve(
          jsonResponse({
            books: [
              {
                google_id: 'gid-existing',
                title: 'Dune',
                author: 'Frank Herbert',
                description: 'Desert epic',
                cover_url: null,
                year: 1965,
                alreadyOnShelf: true,
              },
              {
                google_id: 'gid-new',
                title: 'Dune Messiah',
                author: 'Frank Herbert',
                description: 'Sequel',
                cover_url: 'https://example.com/messiah.jpg',
                year: 1969,
                alreadyOnShelf: false,
              },
            ],
          })
        );
      }
      if (url === '/api/books') {
        return Promise.resolve(
          jsonResponse({ book: { id: 55, title: 'Dune Messiah' } }, 201)
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(<NewBookPage />);

    // Flush initial AuthGuard /api/auth/me promise
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const input = screen.getByLabelText('Find a book');
    fireEvent.change(input, { target: { value: 'dune' } });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(350);
    });
    expect(mockFetch).not.toHaveBeenCalledWith(
      '/api/books/search?q=dune',
      expect.anything()
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
    });

    expect(mockFetch).toHaveBeenCalledWith(
      '/api/books/search?q=dune',
      expect.objectContaining({ method: 'GET', credentials: 'include' })
    );
    expect(screen.getByRole('button', { name: 'On your shelf' })).toBeDisabled();

    const addBtn = screen.getByRole('button', { name: 'Add to shelf' });
    expect(addBtn).toBeEnabled();

    await act(async () => {
      fireEvent.click(addBtn);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockFetch).toHaveBeenCalledWith(
      '/api/books',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
      })
    );
    expect(mockPush).toHaveBeenCalledWith('/books/55');
  });

  it('validates and submits manual book entry on Add by hand tab', async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(jsonResponse({ user: { id: 1, email: 'reader@example.com' } }));
      }
      if (url === '/api/books') {
        return Promise.resolve(
          jsonResponse({ book: { id: 77, title: 'Solaris' } }, 201)
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<NewBookPage />);

    const manualTab = await screen.findByRole('tab', { name: 'Add by hand' });
    await user.click(manualTab);

    await user.click(screen.getByRole('button', { name: 'Add book' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Title is required.');

    await user.type(screen.getByLabelText(/^Title/i), 'Solaris');
    await user.type(screen.getByLabelText('Author'), 'Stanislaw Lem');
    await user.type(screen.getByLabelText('Year'), '1961');
    await user.click(screen.getByRole('button', { name: 'Add book' }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/books/77');
    });

    const postCall = mockFetch.mock.calls.find(([url]) => url === '/api/books');
    expect(postCall).toBeDefined();
    expect(JSON.parse(String(postCall![1].body))).toMatchObject({
      title: 'Solaris',
      author: 'Stanislaw Lem',
      year: 1961,
      status: 'Want to read',
    });
  });

  it('opens BookPreviewModal on result click, loads Open Library summary, adds to shelf, and updates list state', async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(
          jsonResponse({
            user: { id: 1, full_name: 'Ada Lovelace', email: 'reader@example.com' },
          })
        );
      }
      if (url === '/api/books/search?q=dune') {
        return Promise.resolve(
          jsonResponse({
            books: [
              {
                google_id: '/works/OL893415W',
                title: 'Dune',
                author: 'Frank Herbert',
                description: null,
                cover_url: 'https://covers.openlibrary.org/b/id/123-M.jpg',
                year: 1965,
                alreadyOnShelf: false,
              },
            ],
          })
        );
      }
      if (url === '/api/books/search/details?key=%2Fworks%2FOL893415W') {
        return Promise.resolve(
          jsonResponse({ description: 'Set on the desert planet Arrakis.' })
        );
      }
      if (url === '/api/books') {
        return Promise.resolve(
          jsonResponse({ book: { id: 88, title: 'Dune' } }, 201)
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<NewBookPage />);

    const searchInput = await screen.findByLabelText('Find a book');
    await user.type(searchInput, 'dune');

    const titleHeading = await screen.findByRole('heading', { name: 'Dune' });
    await user.click(titleHeading);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(
      await screen.findByText('Set on the desert planet Arrakis.')
    ).toBeInTheDocument();

    // Click Add to shelf inside modal
    const modalButtons = screen.getAllByRole('button', { name: 'Add to shelf' });
    await user.click(modalButtons[modalButtons.length - 1]);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const postCall = mockFetch.mock.calls.find(([url]) => url === '/api/books');
    expect(postCall).toBeDefined();
    expect(JSON.parse(String(postCall![1].body))).toMatchObject({
      google_id: '/works/OL893415W',
      title: 'Dune',
      description: 'Set on the desert planet Arrakis.',
      status: 'Want to read',
    });

    expect(screen.getByRole('button', { name: 'On your shelf' })).toBeDisabled();
  });
});
