'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ApiError, authApi } from '@/lib/api';

const MIN_PASSWORD_LENGTH = 8;

export default function ResetPasswordPage() {
  const [token, setToken] = useState<string | null>(null);
  const [checkedToken, setCheckedToken] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get('token')?.trim() || '';
    if (urlToken) {
      setToken(urlToken);
      setCheckedToken(true);
      return;
    }

    // Supabase Auth recovery redirects via /auth/callback?next=/reset-password with an active session cookie
    let active = true;
    authApi
      .me()
      .then(() => {
        if (!active) return;
        setToken('supabase-recovery-session');
        setCheckedToken(true);
      })
      .catch(() => {
        if (!active) return;
        setToken(null);
        setCheckedToken(true);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (!token) {
      setError('This password reset link is invalid or missing.');
      return;
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`New password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authApi.resetPassword(token, newPassword);
      setSuccessMessage(
        res.message || 'Your password has been updated. You can log in now.'
      );
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'This password reset link is invalid or has expired.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-gradient-to-br from-periwinkle-50 via-white to-peach-50 px-4 py-10 dark:from-[#0F1020] dark:via-[#0F1020] dark:to-[#0F1020]">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 hidden dark:block"
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(139,92,246,0.14),transparent_52%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_left,rgba(99,102,241,0.10),transparent_55%)]" />
      </div>
      <section className="relative z-10 w-full max-w-md rounded-3xl border border-periwinkle-100 bg-white p-8 shadow-sm sm:p-10 dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-periwinkle-50 text-periwinkle-500 dark:bg-indigo-950/80 dark:text-indigo-300">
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
          <span className="text-lg font-semibold text-ink-900 dark:text-slate-100">Bookshelf</span>
        </div>

        <h1 className="mt-6 text-2xl font-semibold tracking-tight text-ink-900 dark:text-slate-100">
          Reset password
        </h1>

        {checkedToken && !token ? (
          <div className="mt-5 space-y-4">
            <p
              role="alert"
              className="rounded-2xl bg-[#FDEAE4] px-4 py-3 text-sm font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
            >
              This password reset link is invalid or missing.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/forgot-password"
                className="rounded-full bg-[#4E54C8] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] dark:bg-indigo-500"
              >
                Request a new link
              </Link>
              <Link
                href="/login"
                className="rounded-full bg-[#E5E8FA] px-5 py-2.5 text-sm font-medium text-[#4E54C8] transition hover:bg-[#DCE1FA] dark:bg-slate-800 dark:text-indigo-300 dark:hover:bg-slate-700"
              >
                Back to log in
              </Link>
            </div>
          </div>
        ) : successMessage ? (
          <div className="mt-5 space-y-5">
            <p
              role="status"
              className="rounded-2xl bg-[#DDF3EC] px-4 py-3 text-sm font-medium text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
            >
              {successMessage}
            </p>
            <Link
              href="/login"
              className="inline-flex w-full items-center justify-center rounded-full bg-[#4E54C8] px-6 py-3 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] dark:bg-indigo-500"
            >
              Go to log in
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
            <div>
              <label
                htmlFor="reset-new-password"
                className="block text-sm font-medium text-ink-900 dark:text-slate-200"
              >
                New password
              </label>
              <input
                id="reset-new-password"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-periwinkle-50/40 px-4 py-3 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-periwinkle-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-periwinkle-200 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-white dark:placeholder:text-white/40 dark:focus:border-indigo-300/60"
              />
            </div>

            <div>
              <label
                htmlFor="reset-confirm-password"
                className="block text-sm font-medium text-ink-900 dark:text-slate-200"
              >
                Confirm password
              </label>
              <input
                id="reset-confirm-password"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your new password"
                className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-periwinkle-50/40 px-4 py-3 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-periwinkle-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-periwinkle-200 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-white dark:placeholder:text-white/40 dark:focus:border-indigo-300/60"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-full bg-[#4E54C8] px-6 py-3 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] disabled:opacity-60 dark:bg-gradient-to-r dark:from-indigo-100 dark:to-purple-100 dark:text-[#0F1020] dark:hover:opacity-90"
            >
              {submitting ? 'Updating...' : 'Update password'}
            </button>

            {error && (
              <p
                role="alert"
                className="rounded-2xl bg-[#FDEAE4] px-4 py-3 text-sm font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
              >
                {error}
              </p>
            )}
          </form>
        )}
      </section>
    </main>
  );
}
