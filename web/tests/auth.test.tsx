import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockReplace = vi.fn();
const mockRouter = {
  replace: mockReplace,
  push: vi.fn(),
};

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import LoginPage from '@/app/login/page';
import SignupPage from '@/app/signup/page';
import DashboardPage from '@/app/page';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Frontend Auth & Session Protection', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockReplace.mockReset();
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
  });

  it('validates email and >= 8 char password on /signup before calling API', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ error: 'Authentication required' }, 401));
    const user = userEvent.setup();

    render(<SignupPage />);

    const emailInput = await screen.findByLabelText('Email');
    const passwordInput = screen.getByLabelText('Password');
    const submitBtn = screen.getByRole('button', { name: 'Sign up' });

    await user.type(emailInput, 'invalid-email');
    await user.type(passwordInput, '12345678');
    await user.click(submitBtn);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Please enter a valid email address.'
    );
    expect(mockFetch).toHaveBeenCalledTimes(1); // Only initial /api/auth/me

    await user.clear(emailInput);
    await user.type(emailInput, 'reader@example.com');
    await user.clear(passwordInput);
    await user.type(passwordInput, 'short');
    await user.click(submitBtn);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Password must be at least 8 characters.'
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('submits /signup with credentials include, redirects on success, and shows API errors', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse({ error: 'Authentication required' }, 401))
      .mockResolvedValueOnce(
        jsonResponse({ error: 'An account with this email already exists' }, 409)
      )
      .mockResolvedValueOnce(
        jsonResponse({ user: { id: 1, email: 'reader@example.com' } }, 201)
      );

    const user = userEvent.setup();
    render(<SignupPage />);

    const emailInput = await screen.findByLabelText('Email');
    const passwordInput = screen.getByLabelText('Password');
    const submitBtn = screen.getByRole('button', { name: 'Sign up' });

    await user.type(emailInput, 'reader@example.com');
    await user.type(passwordInput, 'password123');
    await user.click(submitBtn);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'An account with this email already exists'
    );
    expect(mockReplace).not.toHaveBeenCalled();

    await user.click(submitBtn);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/');
    });
    expect(mockFetch).toHaveBeenLastCalledWith(
      '/api/auth/signup',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
      })
    );
  });

  it('shows API error on invalid /login and redirects to / on valid login', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse({ error: 'Authentication required' }, 401))
      .mockResolvedValueOnce(jsonResponse({ error: 'Invalid email or password' }, 401))
      .mockResolvedValueOnce(
        jsonResponse({ user: { id: 1, email: 'reader@example.com' } }, 200)
      );

    const user = userEvent.setup();
    render(<LoginPage />);

    expect(
      await screen.findByText('Keep every book you read in one place.')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute(
      'href',
      '/signup'
    );

    await user.type(screen.getByLabelText('Email'), 'reader@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrongpass');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid email or password'
    );

    await user.clear(screen.getByLabelText('Password'));
    await user.type(screen.getByLabelText('Password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/');
    });
  });

  it('redirects unauthenticated users from / to /login and authenticated users from /login to /', async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ error: 'Authentication required' }, 401)
    );

    render(<DashboardPage />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/login');
    });

    mockReplace.mockReset();
    mockFetch.mockResolvedValueOnce(
      jsonResponse({ user: { id: 1, email: 'reader@example.com' } }, 200)
    );

    render(<LoginPage />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/');
    });
  });

  it('renders protected Dashboard header and logs out to /login', async () => {
    mockFetch
      .mockResolvedValueOnce(
        jsonResponse({ user: { id: 1, email: 'reader@example.com' } }, 200)
      )
      .mockResolvedValueOnce(
        jsonResponse({
          totalCount: 0,
          readingCount: 0,
          finishedThisYearCount: 0,
          readingBooks: [],
          recentBooks: [],
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({ books: [], total: 0, page: 1, limit: 4, totalPages: 0 })
      )
      .mockResolvedValueOnce(jsonResponse({ ok: true }, 200));

    const user = userEvent.setup();
    render(<DashboardPage />);

    expect(
      await screen.findByRole('heading', { name: 'Your bookshelf is empty' })
    ).toBeInTheDocument();
    expect(screen.getAllByText('reader@example.com').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Log out' }));

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/login');
    });
    expect(mockFetch).toHaveBeenLastCalledWith(
      '/api/auth/logout',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
      })
    );
  });
});
