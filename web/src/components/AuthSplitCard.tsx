'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ThemeToggle } from '@/components/ThemeToggle';
import { ApiError, authApi } from '@/lib/api';

interface AuthSplitCardProps {
  mode: 'login' | 'signup';
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

function BookshelfIllustration() {
  return (
    <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-3xl bg-gradient-to-br from-periwinkle-50 via-periwinkle-100 to-peach-100 p-8 sm:p-10 dark:border dark:border-white/[0.08] dark:from-indigo-950/60 dark:via-[#171936]/80 dark:to-purple-950/50">
      <div className="relative z-10">
        <span className="inline-block rounded-full bg-white/80 px-3.5 py-1 text-xs font-medium text-periwinkle-500 dark:border dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-indigo-200">
          Personal Reading Space
        </span>
        <h2 className="mt-4 text-2xl leading-snug font-semibold text-ink-900 sm:text-3xl dark:text-white">
          Keep every book you read in one place.
        </h2>
        <p className="mt-2 max-w-sm text-sm leading-relaxed text-ink-600 dark:text-white/60">
          Track what you want to read, save your favorite notes, and celebrate every finished chapter.
        </p>
      </div>

      <div className="relative z-10 mt-8" aria-hidden="true">
        <svg viewBox="0 0 360 190" className="h-auto w-full drop-shadow-sm">
          {/* Top shelf */}
          <rect x="20" y="156" width="320" height="12" rx="6" fill="#5558B3" opacity="0.22" />
          {/* Books on shelf */}
          <rect x="38" y="54" width="34" height="102" rx="8" fill="#5558B3" />
          <rect x="45" y="70" width="20" height="6" rx="3" fill="#EEF0FF" opacity="0.85" />
          <rect x="45" y="82" width="14" height="4" rx="2" fill="#EEF0FF" opacity="0.6" />

          <rect x="78" y="72" width="30" height="84" rx="8" fill="#FAD4C0" />
          <rect x="84" y="88" width="18" height="5" rx="2.5" fill="#5558B3" opacity="0.65" />

          <rect x="114" y="42" width="38" height="114" rx="8" fill="#8E9EF5" />
          <rect x="122" y="60" width="22" height="6" rx="3" fill="#FFFFFF" opacity="0.9" />
          <circle cx="133" cy="130" r="6" fill="#FDECE4" />

          <rect x="158" y="64" width="28" height="92" rx="8" fill="#F6A07B" />
          <rect x="164" y="80" width="16" height="5" rx="2.5" fill="#FFFFFF" opacity="0.85" />

          <g transform="rotate(-10 218 115)">
            <rect x="198" y="58" width="32" height="98" rx="8" fill="#C7CEFF" />
            <rect x="205" y="76" width="18" height="5" rx="2.5" fill="#46499E" opacity="0.7" />
          </g>

          {/* Stacked books on right */}
          <rect x="242" y="128" width="84" height="28" rx="8" fill="#5558B3" />
          <rect x="252" y="102" width="70" height="24" rx="8" fill="#FAD4C0" />
          <rect x="260" y="78" width="56" height="22" rx="8" fill="#FFFFFF" />
          <circle cx="288" cy="54" r="14" fill="#F6A07B" opacity="0.85" />
        </svg>
      </div>
    </div>
  );
}

/**
 * Shared split-card authentication form for /login and /signup.
 */
export function AuthSplitCard({ mode }: AuthSplitCardProps) {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isSignup = mode === 'signup';

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const chatgptParam = params.get('chatgpt');
    const chatgptError = params.get('chatgpt_error');
    if (chatgptParam === 'not_configured') {
      setError('Sign in with ChatGPT is not configured on this server yet.');
    } else if (chatgptError === 'email_exists_link_in_settings') {
      setError(
        'An account with this email already exists. Please log in with your password and link ChatGPT in Settings.'
      );
    } else if (chatgptError === 'subscription_sharing_user_not_eligible') {
      setError('Your ChatGPT account is not eligible for plan sharing.');
    } else if (chatgptError === 'subscription_sharing_usage_limit_exceeded') {
      setError('Your ChatGPT usage limit has been reached. Please try again later.');
    } else if (chatgptError) {
      setError('Could not sign in with ChatGPT. Please try again.');
    }
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedFullName = fullName.trim();
    if (isSignup && trimmedFullName.length === 0) {
      setError('Please enter your full name.');
      return;
    }

    const trimmedEmail = email.trim();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (isSignup && password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }

    if (isSignup && !agreedToTerms) {
      setError('Please agree to the Privacy Policy and Terms of Service.');
      return;
    }

    if (!isSignup && password.length === 0) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      if (isSignup) {
        await authApi.signup(trimmedFullName, trimmedEmail, password);
      } else {
        await authApi.login(trimmedEmail, password);
      }
      router.replace('/');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to connect to the server. Please try again.');
      }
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
      <section className="relative z-10 grid w-full max-w-5xl overflow-hidden rounded-3xl border border-periwinkle-100 bg-white shadow-sm md:grid-cols-2 dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md">
        <div className="flex flex-col justify-center p-8 sm:p-12">
          <div className="flex items-center justify-between gap-2.5">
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
            <ThemeToggle />
          </div>

          <h1 className="mt-6 text-2xl font-semibold tracking-tight text-ink-900 sm:text-3xl dark:text-slate-100">
            {isSignup ? 'Create your account' : 'Welcome back'}
          </h1>
          <p className="mt-2 text-sm text-ink-600 dark:text-slate-400">
            {isSignup
              ? 'Sign up to start building your reading shelf.'
              : 'Log in to continue tracking your books.'}
          </p>

          <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
            {isSignup && (
              <div>
                <label
                  htmlFor="full_name"
                  className="block text-sm font-medium text-ink-900 dark:text-slate-200"
                >
                  Full name
                </label>
                <input
                  id="full_name"
                  name="full_name"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-periwinkle-50/40 px-4 py-3 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-periwinkle-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-periwinkle-200 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-white dark:placeholder:text-white/40 dark:focus:border-indigo-300/60 dark:focus:bg-white/[0.08]"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="email"
                className="block text-sm font-medium text-ink-900 dark:text-slate-200"
              >
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-periwinkle-50/40 px-4 py-3 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-periwinkle-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-periwinkle-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-indigo-400 dark:focus:bg-slate-800"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium text-ink-900 dark:text-slate-200"
              >
                Password
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-periwinkle-50/40 px-4 py-3 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-periwinkle-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-periwinkle-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-indigo-400 dark:focus:bg-slate-800"
              />
              {!isSignup && (
                <div className="mt-2 flex justify-end">
                  <Link
                    href="/forgot-password"
                    className="text-xs font-medium text-periwinkle-500 hover:text-periwinkle-600 hover:underline dark:text-indigo-400 dark:hover:text-indigo-300"
                  >
                    Forgot password?
                  </Link>
                </div>
              )}
            </div>

            {isSignup && (
              <div className="flex items-start gap-2.5">
                <input
                  id="legal-consent"
                  name="legal_consent"
                  type="checkbox"
                  required
                  checked={agreedToTerms}
                  onChange={(e) => setAgreedToTerms(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-periwinkle-200 accent-periwinkle-500 focus:ring-2 focus:ring-periwinkle-200 dark:border-white/20 dark:bg-white/[0.06] dark:accent-indigo-300 dark:focus:ring-indigo-400/30"
                />
                <label
                  htmlFor="legal-consent"
                  className="text-xs leading-relaxed text-ink-600 dark:text-white/65"
                >
                  I agree to the{' '}
                  <Link
                    href="/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-periwinkle-500 underline hover:text-periwinkle-600 dark:text-indigo-300 dark:hover:text-indigo-200"
                  >
                    Privacy Policy
                  </Link>{' '}
                  and{' '}
                  <Link
                    href="/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-periwinkle-500 underline hover:text-periwinkle-600 dark:text-indigo-300 dark:hover:text-indigo-200"
                  >
                    Terms of Service
                  </Link>
                </label>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-full bg-periwinkle-500 px-6 py-3 text-sm font-medium text-white shadow-xs transition hover:bg-periwinkle-600 disabled:opacity-60 dark:bg-gradient-to-r dark:from-indigo-100 dark:to-purple-100 dark:text-[#0F1020] dark:hover:opacity-90"
            >
              {submitting
                ? isSignup
                  ? 'Creating account...'
                  : 'Logging in...'
                : isSignup
                  ? 'Sign up'
                  : 'Log in'}
            </button>

            {error && (
              <p
                role="alert"
                className="rounded-2xl border border-peach-200 bg-peach-50 px-4 py-3 text-sm font-medium text-ink-900 dark:border-rose-800/60 dark:bg-rose-950/60 dark:text-rose-200"
              >
                {error}
              </p>
            )}
          </form>

          <div className="mt-6">
            <div className="relative flex items-center justify-center">
              <div className="w-full border-t border-periwinkle-100 dark:border-white/[0.10]" />
              <span className="bg-white px-3 text-xs font-medium text-ink-600 dark:bg-transparent dark:text-white/50">
                or
              </span>
              <div className="w-full border-t border-periwinkle-100 dark:border-white/[0.10]" />
            </div>

            <a
              href="/api/auth/chatgpt/start"
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border border-periwinkle-200 bg-white px-6 py-3 text-sm font-medium text-ink-900 shadow-xs transition hover:bg-[#E5E8FA]/45 dark:border-white/[0.14] dark:bg-white/[0.06] dark:text-white dark:hover:bg-white/[0.12]"
            >
              Continue with ChatGPT
            </a>
            <p className="mt-2.5 text-center text-xs leading-relaxed text-ink-600 dark:text-slate-400">
              ChatGPT shares only your name and email with Bookshelf. It does not
              share your chats.
            </p>
          </div>

          <p className="mt-6 text-center text-sm text-ink-600 dark:text-slate-400">
            {isSignup ? 'Already have an account? ' : "Don't have an account? "}
            <Link
              href={isSignup ? '/login' : '/signup'}
              className="font-semibold text-periwinkle-500 hover:text-periwinkle-600 dark:text-indigo-400 dark:hover:text-indigo-300"
            >
              {isSignup ? 'Log in' : 'Sign up'}
            </Link>
          </p>
        </div>

        <div className="p-3 sm:p-4">
          <BookshelfIllustration />
        </div>
      </section>
    </main>
  );
}
