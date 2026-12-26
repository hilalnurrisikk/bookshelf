'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ThemeToggle } from '@/components/ThemeToggle';
import {
  ApiError,
  publicShelfApi,
  type BookStatus,
  type PublicShelfResponse,
} from '@/lib/api';

type StatusFilter = 'All' | BookStatus;

const STATUS_BADGE_STYLES: Record<BookStatus, string> = {
  'Want to read':
    'bg-[#E5E8FA] text-[#4E54C8] dark:bg-indigo-950/80 dark:text-indigo-300',
  Reading:
    'bg-[#F7B5A5]/55 text-ink-900 dark:bg-rose-950/70 dark:text-rose-200',
  Finished:
    'bg-[#DDF3EC] text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-300',
};

export default function PublicShelfPage() {
  const params = useParams<{ token: string }>();
  const token = typeof params?.token === 'string' ? params.token : '';

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [data, setData] = useState<PublicShelfResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    publicShelfApi
      .get(token, statusFilter === 'All' ? undefined : statusFilter)
      .then((res) => {
        if (!active) return;
        setData(res);
        setNotFound(false);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true);
          setData(null);
        } else {
          setError(
            err instanceof ApiError
              ? err.message
              : 'Could not load this shared shelf.'
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [token, statusFilter]);

  const filterOptions: Array<{
    key: StatusFilter;
    label: string;
    count: number;
  }> = [
    { key: 'All', label: 'All', count: data?.counts.total ?? 0 },
    {
      key: 'Want to read',
      label: 'Want to read',
      count: data?.counts.want_to_read ?? 0,
    },
    { key: 'Reading', label: 'Reading', count: data?.counts.reading ?? 0 },
    { key: 'Finished', label: 'Finished', count: data?.counts.finished ?? 0 },
  ];

  return (
    <div className="relative min-h-screen bg-[#DCE1FA] px-3 py-5 transition-colors sm:px-6 sm:py-8 lg:px-10 dark:bg-[#0F1020]">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 hidden dark:block"
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(139,92,246,0.13),transparent_52%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_left,rgba(99,102,241,0.10),transparent_55%)]" />
      </div>
      <div className="relative z-10 mx-auto max-w-6xl rounded-[32px] bg-white shadow-sm dark:border dark:border-white/[0.08] dark:bg-white/[0.03] dark:backdrop-blur-md">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[32px] dark:hidden"
        >
          <div className="absolute -top-28 -right-24 h-72 w-72 rounded-full bg-[#F8B8A8]/80" />
        </div>

        <div className="relative z-10">
          {/* Minimal Public Top Bar */}
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-periwinkle-100 px-6 py-5 sm:px-10 dark:rounded-t-[32px] dark:border-white/[0.08] dark:bg-[#0F1020]/70 dark:backdrop-blur-md">
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex h-9 w-9 items-center justify-center rounded-2xl bg-[#4E54C8] text-white shadow-xs dark:bg-indigo-500"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
                </svg>
              </span>
              <span className="text-lg font-semibold tracking-tight text-ink-900 dark:text-slate-100">
                Bookshelf
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <ThemeToggle />
              <Link
                href="/signup"
                className="rounded-full bg-[#4E54C8] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] dark:bg-gradient-to-r dark:from-indigo-100 dark:to-purple-100 dark:text-[#0F1020] dark:hover:opacity-90"
              >
                Make your own shelf
              </Link>
            </div>
          </header>

          <main className="px-6 py-8 sm:px-10 sm:py-10">
            {loading && !data ? (
              <div className="py-16 text-center text-sm text-ink-600 dark:text-slate-400">
                Loading shared shelf...
              </div>
            ) : notFound ? (
              <div className="mx-auto max-w-md rounded-3xl bg-[#E5E8FA]/45 p-8 text-center dark:bg-slate-800/70">
                <h1 className="text-2xl font-semibold text-ink-900 dark:text-slate-100">
                  Shelf not found
                </h1>
                <p className="mt-2 text-sm text-ink-600 dark:text-slate-400">
                  Bu raf paylaşıma kapalı veya bağlantı geçersiz.
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <Link
                    href="/signup"
                    className="rounded-full bg-[#4E54C8] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] dark:bg-indigo-500"
                  >
                    Make your own shelf
                  </Link>
                  <Link
                    href="/login"
                    className="rounded-full bg-white px-5 py-2.5 text-sm font-medium text-ink-900 shadow-xs transition hover:bg-white/90 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    Log in
                  </Link>
                </div>
              </div>
            ) : error ? (
              <div
                role="alert"
                className="mx-auto max-w-md rounded-3xl bg-[#FDEAE4] p-6 text-center text-sm font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
              >
                {error}
              </div>
            ) : data ? (
              <div className="space-y-8">
                {/* Header */}
                <div>
                  <span className="inline-flex items-center rounded-full bg-[#E5E8FA] px-3.5 py-1 text-xs font-medium text-[#4E54C8] dark:bg-indigo-950/80 dark:text-indigo-300">
                    Shared shelf · read-only
                  </span>
                  <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl dark:text-slate-100">
                    Shared bookshelf
                  </h1>
                  <div className="mt-2.5 h-1 w-14 rounded-full bg-[#4E54C8] dark:bg-indigo-400" />
                </div>

                {/* Status Filter Pills */}
                <div
                  role="group"
                  aria-label="Filter books by status"
                  className="flex flex-wrap items-center gap-2.5"
                >
                  {filterOptions.map((option) => {
                    const active = statusFilter === option.key;
                    return (
                      <button
                        key={option.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setStatusFilter(option.key)}
                        className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${
                          active
                            ? 'bg-[#4E54C8] text-white shadow-xs dark:bg-indigo-500'
                            : 'bg-[#E5E8FA]/60 text-ink-900 hover:bg-[#E5E8FA] dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        <span>{option.label}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-white text-ink-600 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {option.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Books Grid */}
                {data.books.length === 0 ? (
                  <div className="rounded-3xl bg-[#E5E8FA]/35 p-10 text-center text-sm text-ink-600 dark:bg-slate-800/60 dark:text-slate-400">
                    No books in this view yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
                    {data.books.map((book, index) => (
                      <article
                        key={`${book.title}-${book.author ?? ''}-${index}`}
                        className="flex flex-col"
                      >
                        <div className="aspect-[2/3] w-full overflow-hidden rounded-2xl bg-[#E5E8FA] shadow-sm dark:bg-white/[0.06] dark:ring-1 dark:ring-white/10 dark:shadow-lg dark:shadow-black/30">
                          {book.cover_url ? (
                            <img
                              src={book.cover_url}
                              alt={book.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
                              <span className="line-clamp-3 text-sm font-semibold text-[#4E54C8] dark:text-indigo-300">
                                {book.title}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="mt-3 space-y-1">
                          <h2 className="line-clamp-2 text-sm font-semibold text-ink-900 dark:text-slate-100">
                            {book.title}
                          </h2>
                          {book.author && (
                            <p className="line-clamp-1 text-xs text-ink-600 dark:text-slate-400">
                              {book.author}
                            </p>
                          )}
                          <div className="pt-1">
                            <span
                              className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_STYLES[book.status]}`}
                            >
                              {book.status}
                            </span>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}

                {/* Privacy Footer */}
                <footer className="border-t border-periwinkle-100 pt-6 text-center text-xs text-ink-600 dark:border-slate-800 dark:text-slate-400">
                  This page shows covers, titles, authors and status only. Private
                  notes and account details are never shown.
                </footer>
              </div>
            ) : null}
          </main>
        </div>
      </div>
    </div>
  );
}
