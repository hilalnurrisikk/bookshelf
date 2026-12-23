import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import ForgotPasswordPage from '@/app/forgot-password/page';
import ResetPasswordPage from '@/app/reset-password/page';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Forgot & Reset Password Pages', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    window.history.replaceState({}, '', '/');
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
  });

  it('submits email on /forgot-password and shows generic confirmation + login link', async () => {
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        message:
          "If an account exists for that email, we've sent a password reset link.",
      })
    );

    const user = userEvent.setup();
    render(<ForgotPasswordPage />);

    await user.type(screen.getByLabelText('Email'), 'ada@example.com');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(
      await screen.findByText(
        "If an account exists for that email, we've sent a password reset link."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Back to log in' })
    ).toHaveAttribute('href', '/login');
  });

  it('shows error on /reset-password when token is missing', async () => {
    window.history.replaceState({}, '', '/reset-password');
    render(<ResetPasswordPage />);

    expect(
      await screen.findByText(/This password reset link is invalid or missing/i)
    ).toBeInTheDocument();
  });

  it('validates matching passwords and resets password with valid token', async () => {
    window.history.replaceState({}, '', '/reset-password?token=valid_tok_123');
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        ok: true,
        message: 'Your password has been updated. You can log in now.',
      })
    );

    const user = userEvent.setup();
    render(<ResetPasswordPage />);

    await user.type(screen.getByLabelText('New password'), 'newpassword123');
    await user.type(
      screen.getByLabelText('Confirm password'),
      'mismatchpassword'
    );
    await user.click(screen.getByRole('button', { name: 'Update password' }));
    expect(
      await screen.findByText('Passwords do not match.')
    ).toBeInTheDocument();

    const confirmInput = screen.getByLabelText('Confirm password');
    await user.clear(confirmInput);
    await user.type(confirmInput, 'newpassword123');
    await user.click(screen.getByRole('button', { name: 'Update password' }));

    expect(
      await screen.findByText(
        'Your password has been updated. You can log in now.'
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to log in' })).toHaveAttribute(
      'href',
      '/login'
    );
  });
});
