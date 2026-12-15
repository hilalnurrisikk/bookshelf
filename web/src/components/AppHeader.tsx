'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { authApi, type PublicUser } from '@/lib/api';

interface AppHeaderProps {
  user: PublicUser;
  initialSearch?: string;
}

/**
 * Top navigation header with brand link, title search bar, Add book CTA, and Log out.
 */
export function AppHeader({ user, initialSearch = '' }: AppHeaderProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [loggingOut, setLoggingOut] = useState(false);

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed.length > 0) {
      router.push(`/books?search=${encodeURIComponent(trimmed)}`);
    } else {
      router.push('/books');
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await authApi.logout();
    } finally {
      router.replace('/login');
    }
  }

  return (
    <header className="border-b border-periwinkle-100 bg-white/90 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
        <Link href="/" className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-periwinkle-50 text-periwinkle-500 shadow-xs">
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
          <span className="text-xl font-semibold tracking-tight text-ink-900">
            Bookshelf
          </span>
        </Link>

        <form
          onSubmit={handleSearchSubmit}
          role="search"
          className="order-3 flex w-full items-center md:order-2 md:w-auto md:flex-1 md:max-w-sm"
        >
          <div className="relative w-full">
            <input
              type="search"
              aria-label="Search books by title"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search your books..."
              className="w-full rounded-full border border-periwinkle-200 bg-periwinkle-50/50 py-2 pr-4 pl-10 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-periwinkle-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-periwinkle-200"
            />
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-600"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          </div>
        </form>

        <div className="order-2 flex items-center gap-2.5 md:order-3">
          <Link
            href="/books/new"
            className="rounded-full bg-periwinkle-500 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-periwinkle-600"
          >
            Add book
          </Link>
          <span className="hidden rounded-full bg-peach-50 px-3 py-1.5 text-xs font-medium text-ink-600 lg:inline-block">
            {user.email}
          </span>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="rounded-full border border-periwinkle-200 bg-periwinkle-50 px-4 py-2 text-sm font-medium text-periwinkle-500 transition hover:bg-periwinkle-100 disabled:opacity-60"
          >
            {loggingOut ? 'Logging out...' : 'Log out'}
          </button>
        </div>
      </div>
    </header>
  );
}
