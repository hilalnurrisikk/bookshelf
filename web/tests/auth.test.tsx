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
  usePathname: () => '/',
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

  it('validates full name, email, and >= 8 char password on /signup before calling API', async () => {
    mockFetch.mockResolvedValueOnce(jsonResponse({ error: 'Authentication required' }, 401));
    const user = userEvent.setup();

    render(<SignupPage />);

    const fullNameInput = await screen.findByLabelText('Full name');
    const emailInput = screen.getByLabelText('Email');
    const passwordInput = screen.getByLabelText('Password');
    const submitBtn = screen.getByRole('button', { name: 'Sign up' });

    await user.type(emailInput, 'reader@example.com');
    await user.type(passwordInput, '12345678');
    await user.click(submitBtn);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Please enter your full name.'
    );
    expect(mockFetch).toHaveBeenCalledTimes(1); // Only initial /api/auth/me

    await user.type(fullNameInput, 'Ada Lovelace');
    await user.clear(emailInput);
    await user.type(emailInput, 'invalid-email');
    await user.click(submitBtn);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Please enter a valid email address.'
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);

    await user.clear(emailInput);
    await user.type(emailInput, 'reader@example.com');
    await user.clear(passwordInput);
    await user.type(passwordInput, 'short');
    await user.click(submitBtn);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Password must be at least 8 characters.'
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);

    await user.clear(passwordInput);
    await user.type(passwordInput, '12345678');
    await user.click(submitBtn);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Please agree to the Privacy Policy and Terms of Service.'
    );
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const privacyLink = screen.getByRole('link', { name: 'Privacy Policy' });
    expect(privacyLink).toHaveAttribute('href', '/privacy');
    expect(privacyLink).toHaveAttribute('target', '_blank');
    expect(privacyLink).toHaveAttribute('rel', 'noopener noreferrer');

    const termsLink = screen.getByRole('link', { name: 'Terms of Service' });
    expect(termsLink).toHaveAttribute('href', '/terms');
    expect(termsLink).toHaveAttribute('target', '_blank');
    expect(termsLink).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('submits /signup with full_name and credentials include, redirects on success, and shows API errors', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse({ error: 'Authentication required' }, 401))
      .mockResolvedValueOnce(
        jsonResponse({ error: 'An account with this email already exists' }, 409)
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { user: { id: 1, full_name: 'Ada Lovelace', email: 'reader@example.com' } },
          201
        )
      );

    const user = userEvent.setup();
    render(<SignupPage />);

    const fullNameInput = await screen.findByLabelText('Full name');
    const emailInput = screen.getByLabelText('Email');
    const passwordInput = screen.getByLabelText('Password');
    const submitBtn = screen.getByRole('button', { name: 'Sign up' });

    await user.type(fullNameInput, 'Ada Lovelace');
    await user.type(emailInput, 'reader@example.com');
    await user.type(passwordInput, 'password123');
    await user.click(
      screen.getByRole('checkbox', {
        name: /I agree to the Privacy Policy and Terms of Service/i,
      })
    );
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
        body: JSON.stringify({
          full_name: 'Ada Lovelace',
          email: 'reader@example.com',
          password: 'password123',
        }),
      })
    );
  });

  it('shows API error on invalid /login and redirects to / on valid login', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse({ error: 'Authentication required' }, 401))
      .mockResolvedValueOnce(jsonResponse({ error: 'Invalid email or password' }, 401))
      .mockResolvedValueOnce(
        jsonResponse(
          { user: { id: 1, full_name: 'Ada Lovelace', email: 'reader@example.com' } },
          200
        )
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
      jsonResponse(
        { user: { id: 1, full_name: 'Ada Lovelace', email: 'reader@example.com' } },
        200
      )
    );

    render(<LoginPage />);

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/');
    });
  });

  it('opens profile dropdown menu with full_name, email, closes on Escape/outside click, and logs out to /login', async () => {
    mockFetch
      .mockResolvedValueOnce(
        jsonResponse(
          { user: { id: 1, full_name: 'Ada Lovelace', email: 'reader@example.com' } },
          200
        )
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
        jsonResponse({ books: [], total: 0, page: 1, limit: 6, totalPages: 0 })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          year: 2026,
          target_books: 12,
          finished_count: 0,
          remaining: 12,
          expected_by_now: 0,
          on_track: true,
          status_message: 'You are on track for this year.',
        })
      )
      .mockResolvedValueOnce(jsonResponse({ ok: true }, 200));

    const user = userEvent.setup();
    const { unmount } = render(<DashboardPage />);

    expect(
      await screen.findByRole('heading', { name: 'Your bookshelf is empty' })
    ).toBeInTheDocument();

    // Closed by default
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.queryByText('Ada Lovelace')).not.toBeInTheDocument();

    const profileButton = screen.getByRole('button', { name: 'Profile menu' });
    await user.click(profileButton);

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.getByText('reader@example.com')).toBeInTheDocument();

    // Closes on Escape
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    // Re-open and close on outside click
    await user.click(profileButton);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await user.click(screen.getByRole('heading', { name: 'Your Bookshelf' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    // Re-open and Log out
    await user.click(profileButton);
    await user.click(screen.getByRole('menuitem', { name: 'Log out' }));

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

    unmount();

    // Legacy user without full_name shows email in profile menu
    mockFetch
      .mockResolvedValueOnce(
        jsonResponse(
          { user: { id: 2, full_name: null, email: 'legacy@example.com' } },
          200
        )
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
        jsonResponse({ books: [], total: 0, page: 1, limit: 6, totalPages: 0 })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          year: 2026,
          target_books: 12,
          finished_count: 0,
          remaining: 12,
          expected_by_now: 0,
          on_track: true,
          status_message: 'You are on track for this year.',
        })
      );

    render(<DashboardPage />);

    const legacyProfileBtn = await screen.findByRole('button', {
      name: 'Profile menu',
    });
    await user.click(legacyProfileBtn);
    expect(screen.getByText('legacy@example.com')).toBeInTheDocument();
  });

  it('opens Edit profile modal from dropdown, updates full_name immediately, and shows password errors', async () => {
    mockFetch
      .mockResolvedValueOnce(
        jsonResponse(
          { user: { id: 1, full_name: 'Ada Lovelace', email: 'reader@example.com' } },
          200
        )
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
        jsonResponse({ books: [], total: 0, page: 1, limit: 6, totalPages: 0 })
      )
      .mockResolvedValueOnce(
        jsonResponse({
          year: 2026,
          target_books: 12,
          finished_count: 0,
          remaining: 12,
          expected_by_now: 0,
          on_track: true,
          status_message: 'You are on track for this year.',
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({ error: 'Current password is incorrect' }, 400)
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            user: {
              id: 1,
              full_name: 'Ada Byron',
              email: 'reader@example.com',
            },
          },
          200
        )
      );

    const user = userEvent.setup();
    render(<DashboardPage />);

    const profileBtn = await screen.findByRole('button', { name: 'Profile menu' });
    await user.click(profileBtn);
    await user.click(screen.getByRole('menuitem', { name: 'Edit profile' }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    const fullNameInput = screen.getByLabelText('Full name');
    expect(fullNameInput).toHaveValue('Ada Lovelace');

    // Attempt password change with wrong current password -> API error
    await user.type(screen.getByLabelText('Current password'), 'wrongpass');
    await user.type(screen.getByLabelText('New password'), 'newpassword1');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Current password is incorrect'
    );

    // Clear password fields and update only full_name
    await user.clear(screen.getByLabelText('Current password'));
    await user.clear(screen.getByLabelText('New password'));
    await user.clear(fullNameInput);
    await user.type(fullNameInput, 'Ada Byron');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Profile updated.');
    expect(mockFetch).toHaveBeenLastCalledWith(
      '/api/auth/profile',
      expect.objectContaining({
        method: 'PATCH',
        credentials: 'include',
        body: JSON.stringify({ full_name: 'Ada Byron' }),
      })
    );

    // Close modal and confirm navbar dropdown reflects updated name immediately
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Profile menu' }));
    expect(screen.getByText('Ada Byron')).toBeInTheDocument();
  });
});
