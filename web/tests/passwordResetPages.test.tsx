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
          'Eğer bu e-posta adresine kayıtlı bir hesap varsa, şifre sıfırlama bağlantısı gönderildi.',
      })
    );

    const user = userEvent.setup();
    render(<ForgotPasswordPage />);

    await user.type(screen.getByLabelText('E-posta'), 'ada@example.com');
    await user.click(
      screen.getByRole('button', { name: 'Sıfırlama bağlantısı gönder' })
    );

    expect(
      await screen.findByText(/şifre sıfırlama bağlantısı gönderildi/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Girişe dön' })).toHaveAttribute(
      'href',
      '/login'
    );
  });

  it('shows error on /reset-password when token is missing', async () => {
    window.history.replaceState({}, '', '/reset-password');
    render(<ResetPasswordPage />);

    expect(
      await screen.findByText(/Geçersiz veya eksik şifre sıfırlama bağlantısı/i)
    ).toBeInTheDocument();
  });

  it('validates matching passwords and resets password with valid token', async () => {
    window.history.replaceState({}, '', '/reset-password?token=valid_tok_123');
    mockFetch.mockResolvedValueOnce(
      jsonResponse({
        ok: true,
        message: 'Şifreniz güncellendi, giriş yapabilirsiniz.',
      })
    );

    const user = userEvent.setup();
    render(<ResetPasswordPage />);

    await user.type(screen.getByLabelText('Yeni şifre'), 'newpassword123');
    await user.type(
      screen.getByLabelText('Yeni şifre (tekrar)'),
      'mismatchpassword'
    );
    await user.click(screen.getByRole('button', { name: 'Şifremi güncelle' }));
    expect(
      await screen.findByText('Şifreler birbiriyle eşleşmiyor.')
    ).toBeInTheDocument();

    const confirmInput = screen.getByLabelText('Yeni şifre (tekrar)');
    await user.clear(confirmInput);
    await user.type(confirmInput, 'newpassword123');
    await user.click(screen.getByRole('button', { name: 'Şifremi güncelle' }));

    expect(
      await screen.findByText('Şifreniz güncellendi, giriş yapabilirsiniz.')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Giriş yap' })).toHaveAttribute(
      'href',
      '/login'
    );
  });
});
