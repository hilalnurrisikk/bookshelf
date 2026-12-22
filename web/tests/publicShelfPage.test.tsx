import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

let mockToken = 'valid_share_token_12345';

vi.mock('next/navigation', () => ({
  useParams: () => ({ token: mockToken }),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import PublicShelfPage from '@/app/s/[token]/page';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Public Shelf Page (/s/[token])', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockToken = 'valid_share_token_12345';
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
  });

  it('renders public shelf without auth and filters books by status', async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === '/api/public/shelves/valid_share_token_12345') {
        return Promise.resolve(
          jsonResponse({
            counts: {
              total: 2,
              want_to_read: 0,
              reading: 1,
              finished: 1,
            },
            books: [
              {
                title: 'Dune',
                author: 'Frank Herbert',
                cover_url: null,
                status: 'Reading',
              },
              {
                title: 'The Hobbit',
                author: 'J.R.R. Tolkien',
                cover_url: null,
                status: 'Finished',
              },
            ],
          })
        );
      }
      if (url === '/api/public/shelves/valid_share_token_12345?status=Reading') {
        return Promise.resolve(
          jsonResponse({
            counts: {
              total: 2,
              want_to_read: 0,
              reading: 1,
              finished: 1,
            },
            books: [
              {
                title: 'Dune',
                author: 'Frank Herbert',
                cover_url: null,
                status: 'Reading',
              },
            ],
          })
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<PublicShelfPage />);

    expect(
      await screen.findByRole('heading', { name: 'Shared bookshelf' })
    ).toBeInTheDocument();
    expect(screen.getByText('Shared shelf · read-only')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Make your own shelf' })
    ).toHaveAttribute('href', '/signup');
    expect(
      screen.getByRole('heading', { name: 'Dune' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'The Hobbit' })
    ).toBeInTheDocument();

    // Filter by Reading
    await user.click(screen.getByRole('button', { name: /Reading/i }));

    expect(
      await screen.findByRole('heading', { name: 'Dune' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'The Hobbit' })
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(
        /Private notes and account details are never shown/i
      )
    ).toBeInTheDocument();
  });

  it('shows a clean Shelf not found screen when the token is invalid or disabled', async () => {
    mockToken = 'disabled_or_missing_token';
    mockFetch.mockResolvedValue(jsonResponse({ error: 'Shelf not found' }, 404));

    render(<PublicShelfPage />);

    expect(
      await screen.findByRole('heading', { name: 'Shelf not found' })
    ).toBeInTheDocument();
    expect(
      screen.getByText('Bu raf paylaşıma kapalı veya bağlantı geçersiz.')
    ).toBeInTheDocument();
  });
});
