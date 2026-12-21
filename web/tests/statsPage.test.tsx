import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockReplace = vi.fn();
const mockPush = vi.fn();
const mockRouter = {
  replace: mockReplace,
  push: mockPush,
};

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  usePathname: () => '/stats',
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import StatsPage from '@/app/stats/page';
import type { MonthlyStat } from '@/lib/api';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeMonthly(overrides: Record<number, { finished?: number; added?: number }> = {}): MonthlyStat[] {
  const labels = [
    ['Jan', 'J'],
    ['Feb', 'F'],
    ['Mar', 'M'],
    ['Apr', 'A'],
    ['May', 'M'],
    ['Jun', 'J'],
    ['Jul', 'J'],
    ['Aug', 'A'],
    ['Sep', 'S'],
    ['Oct', 'O'],
    ['Nov', 'N'],
    ['Dec', 'D'],
  ] as const;

  return labels.map(([label, short], idx) => {
    const month = idx + 1;
    return {
      month,
      label,
      short,
      finished: overrides[month]?.finished ?? 0,
      added: overrides[month]?.added ?? 0,
    };
  });
}

describe('Stats Page (/stats)', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockReplace.mockReset();
    mockPush.mockReset();
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
  });

  it('shows a clean empty state with /books/new link when account has no books', async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(
          jsonResponse({
            user: { id: 1, full_name: 'Ada Lovelace', email: 'reader@example.com' },
          })
        );
      }
      if (url.startsWith('/api/stats')) {
        return Promise.resolve(
          jsonResponse({
            year: 2026,
            total_books: 0,
            books_finished: 0,
            books_added: 0,
            pages_read: 0,
            average_rating: null,
            monthly: makeMonthly(),
            by_status: { finished: 0, reading: 0, want_to_read: 0 },
            top_authors: [],
            available_years: [2026, 2025],
          })
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    render(<StatsPage />);

    expect(
      await screen.findByRole('heading', { name: 'No reading stats yet' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: '+ Add your first book' })
    ).toHaveAttribute('href', '/books/new');
  });

  it('renders 4 summary cards, switches year and chart series, and shows status + top authors', async () => {
    mockFetch.mockImplementation((url: string) => {
      if (url === '/api/auth/me') {
        return Promise.resolve(
          jsonResponse({
            user: { id: 1, full_name: 'Ada Lovelace', email: 'reader@example.com' },
          })
        );
      }
      if (url === '/api/stats?year=2026') {
        return Promise.resolve(
          jsonResponse({
            year: 2026,
            total_books: 8,
            books_finished: 3,
            books_added: 5,
            pages_read: 1240,
            average_rating: 4.5,
            monthly: makeMonthly({
              1: { finished: 2, added: 3 },
              3: { finished: 1, added: 2 },
            }),
            by_status: { finished: 4, reading: 2, want_to_read: 2 },
            top_authors: [
              { author: 'Frank Herbert', count: 3 },
              { author: 'Ursula K. Le Guin', count: 2 },
            ],
            available_years: [2026, 2025],
          })
        );
      }
      if (url === '/api/stats?year=2025') {
        return Promise.resolve(
          jsonResponse({
            year: 2025,
            total_books: 8,
            books_finished: 1,
            books_added: 2,
            pages_read: 320,
            average_rating: 4.5,
            monthly: makeMonthly({ 12: { finished: 1, added: 2 } }),
            by_status: { finished: 4, reading: 2, want_to_read: 2 },
            top_authors: [{ author: 'Frank Herbert', count: 3 }],
            available_years: [2026, 2025],
          })
        );
      }
      return Promise.reject(new Error(`Unexpected URL: ${url}`));
    });

    const user = userEvent.setup();
    render(<StatsPage />);

    expect(
      await screen.findByRole('heading', { name: 'Books finished per month, 2026' })
    ).toBeInTheDocument();
    expect(screen.getByText('1,240')).toBeInTheDocument();
    expect(screen.getByText('4.5 ★')).toBeInTheDocument();
    expect(screen.getByText('Frank Herbert')).toBeInTheDocument();
    expect(screen.getByText('Your shelf by status')).toBeInTheDocument();

    // Switch chart series to Added
    await user.click(screen.getByRole('button', { name: 'Added' }));
    expect(
      screen.getByRole('heading', { name: 'Books added per month, 2026' })
    ).toBeInTheDocument();

    // Switch year to 2025
    await user.click(screen.getByRole('button', { name: '2025' }));
    expect(
      await screen.findByRole('heading', { name: 'Books added per month, 2025' })
    ).toBeInTheDocument();
    expect(screen.getByText('320')).toBeInTheDocument();
  });
});
