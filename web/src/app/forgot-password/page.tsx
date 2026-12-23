'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ApiError, authApi } from '@/lib/api';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setStatusMessage(null);

    const trimmed = email.trim();
    if (!EMAIL_REGEX.test(trimmed)) {
      setError('Lütfen geçerli bir e-posta adresi girin.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authApi.forgotPassword(trimmed);
      setStatusMessage(res.message);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Bir hata oluştu. Lütfen tekrar deneyin.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-periwinkle-50 via-white to-peach-50 px-4 py-10">
      <section className="w-full max-w-md rounded-3xl border border-periwinkle-100 bg-white p-8 shadow-sm sm:p-10">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-periwinkle-50 text-periwinkle-500">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
          </span>
          <span className="text-lg font-semibold text-ink-900">Bookshelf</span>
        </div>

        <h1 className="mt-6 text-2xl font-semibold tracking-tight text-ink-900">
          Şifremi unuttum
        </h1>
        <p className="mt-2 text-sm text-ink-600">
          Hesabınıza kayıtlı e-posta adresinizi girin, şifre sıfırlama bağlantısı
          gönderelim.
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="forgot-email"
              className="block text-sm font-medium text-ink-900"
            >
              E-posta
            </label>
            <input
              id="forgot-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-periwinkle-50/40 px-4 py-3 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-periwinkle-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-periwinkle-200"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full bg-[#4E54C8] px-6 py-3 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] disabled:opacity-60"
          >
            {submitting ? 'Gönderiliyor...' : 'Sıfırlama bağlantısı gönder'}
          </button>

          {statusMessage && (
            <p
              role="status"
              className="rounded-2xl bg-[#E5E8FA]/70 px-4 py-3 text-sm font-medium text-[#4E54C8]"
            >
              {statusMessage}
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-2xl bg-[#FDEAE4] px-4 py-3 text-sm font-medium text-rose-700"
            >
              {error}
            </p>
          )}
        </form>

        <p className="mt-6 text-center text-sm text-ink-600">
          <Link
            href="/login"
            className="font-semibold text-periwinkle-500 hover:text-periwinkle-600"
          >
            Girişe dön
          </Link>
        </p>
      </section>
    </main>
  );
}
