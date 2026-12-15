'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppHeader } from '@/components/AppHeader';
import { AuthGuard } from '@/components/AuthGuard';
import { BookCard, BookCover } from '@/components/BookCard';
import {
  ApiError,
  booksApi,
  type Book,
  type BooksStatsResponse,
  type PublicUser,
} from '@/lib/api';

function DashboardContent({ user }: { user: PublicUser }) {
  const [stats, setStats] = useState<BooksStatsResponse | null>(null);
  const [previewBooks, setPreviewBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      setLoading(true);
      setError(null);
      try {
        const [statsRes, listRes] = await Promise.all([
          booksApi.stats(),
          booksApi.list({ limit: 4 }),
        ]);
        if (!active) return;
        setStats(statsRes);
        setPreviewBooks(listRes.books);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load your bookshelf right now.'
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadDashboard();

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-br from-periwinkle-50/70 via-white to-peach-50/70">
      <AppHeader user={user} />

      <main className="mx-auto max-w-6xl space-y-10 px-6 py-10">
        {loading && (
          <div className="grid gap-5 sm:grid-cols-3">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-28 animate-pulse rounded-3xl border border-periwinkle-100 bg-white/80"
              />
            ))}
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="rounded-3xl border border-peach-200 bg-peach-50 p-6 text-sm font-medium text-ink-900"
          >
            {error}
          </div>
        )}

        {!loading && !error && stats && stats.totalCount === 0 && (
          <section className="rounded-3xl border border-periwinkle-100 bg-white p-10 text-center shadow-xs sm:p-14">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-periwinkle-50 to-peach-100 text-periwinkle-500">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                className="h-8 w-8"
                aria-hidden="true"
              >
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
              </svg>
            </div>
            <h1 className="mt-5 text-2xl font-semibold text-ink-900 sm:text-3xl">
              Your bookshelf is empty
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-600">
              Add your first book to track what you are reading, save ratings, and keep notes all in one cozy place.
            </p>
            <div className="mt-7">
              <Link
                href="/books/new"
                className="inline-flex items-center rounded-full bg-periwinkle-500 px-6 py-3 text-sm font-medium text-white shadow-xs transition hover:bg-periwinkle-600"
              >
                + Add your first book
              </Link>
            </div>
          </section>
        )}

        {!loading && !error && stats && stats.totalCount > 0 && (
          <>
            {/* Stat cards */}
            <section aria-label="Reading statistics" className="grid gap-5 sm:grid-cols-3">
              <div className="rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-600">
                  Total books
                </p>
                <p className="mt-2 text-3xl font-semibold text-ink-900">
                  {stats.totalCount}
                </p>
              </div>
              <div className="rounded-3xl border border-peach-100 bg-peach-50/70 p-6 shadow-xs">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-600">
                  Reading now
                </p>
                <p className="mt-2 text-3xl font-semibold text-ink-900">
                  {stats.readingCount}
                </p>
              </div>
              <div className="rounded-3xl border border-periwinkle-100 bg-periwinkle-50/70 p-6 shadow-xs">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-600">
                  Finished this year
                </p>
                <p className="mt-2 text-3xl font-semibold text-ink-900">
                  {stats.finishedThisYearCount}
                </p>
              </div>
            </section>

            {/* Currently reading cover row */}
            <section aria-labelledby="currently-reading-heading">
              <h2
                id="currently-reading-heading"
                className="text-lg font-semibold text-ink-900"
              >
                Currently reading
              </h2>
              <div className="mt-4 flex gap-4 overflow-x-auto pb-2">
                {stats.readingBooks.map((book) => (
                  <Link
                    key={book.id}
                    href={`/books/${book.id}`}
                    className="group w-40 shrink-0 rounded-3xl border border-periwinkle-100 bg-white p-3 shadow-xs transition hover:-translate-y-0.5 hover:shadow-md"
                  >
                    <BookCover
                      coverUrl={book.cover_url}
                      title={book.title}
                      className="h-44 w-full"
                    />
                    <p className="mt-3 line-clamp-1 text-sm font-semibold text-ink-900 group-hover:text-periwinkle-500">
                      {book.title}
                    </p>
                    <p className="line-clamp-1 text-xs text-ink-600">
                      {book.author ?? 'Unknown author'}
                    </p>
                  </Link>
                ))}

                <Link
                  href="/books/new"
                  className="flex h-64 w-40 shrink-0 flex-col items-center justify-center rounded-3xl border-2 border-dashed border-periwinkle-200 bg-periwinkle-50/50 p-4 text-center text-sm font-medium text-periwinkle-500 transition hover:border-periwinkle-500 hover:bg-periwinkle-50"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-lg font-semibold shadow-xs">
                    +
                  </span>
                  <span className="mt-3">+ Add a book</span>
                </Link>
              </div>
            </section>

            {/* Recently added (up to 6) */}
            <section aria-labelledby="recently-added-heading">
              <h2
                id="recently-added-heading"
                className="text-lg font-semibold text-ink-900"
              >
                Recently added
              </h2>
              <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {stats.recentBooks.slice(0, 6).map((book) => (
                  <BookCard key={book.id} book={book} />
                ))}
              </div>
            </section>

            {/* All books preview row */}
            <section aria-labelledby="all-books-heading">
              <div className="flex items-center justify-between">
                <h2
                  id="all-books-heading"
                  className="text-lg font-semibold text-ink-900"
                >
                  All books
                </h2>
                <Link
                  href="/books"
                  className="rounded-full bg-periwinkle-50 px-4 py-1.5 text-sm font-medium text-periwinkle-500 transition hover:bg-periwinkle-100"
                >
                  Show more →
                </Link>
              </div>
              <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {previewBooks.map((book) => (
                  <BookCard key={book.id} book={book} />
                ))}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AuthGuard mode="protected">
      {(user) => <DashboardContent user={user} />}
    </AuthGuard>
  );
}
