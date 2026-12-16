'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AuthGuard } from '@/components/AuthGuard';
import {
  BookCard,
  BookCover,
  HorizontalBookCard,
} from '@/components/BookCard';
import { PageShell } from '@/components/PageShell';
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
          booksApi.list({ limit: 6 }),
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
    <PageShell user={user}>
      <div className="space-y-10">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl">
            Your Bookshelf
          </h1>
          <div className="mt-2.5 h-1 w-14 rounded-full bg-[#4E54C8]" />
        </div>

        {loading && (
          <div className="grid gap-5 sm:grid-cols-3">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-28 animate-pulse rounded-3xl bg-[#E5E8FA]/50"
              />
            ))}
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="rounded-3xl bg-[#FDEAE4] p-6 text-sm font-medium text-ink-900"
          >
            {error}
          </div>
        )}

        {!loading && !error && stats && stats.totalCount === 0 && (
          <section className="rounded-3xl border border-periwinkle-100 bg-[#E5E8FA]/40 p-10 text-center sm:p-14">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-white text-[#4E54C8] shadow-xs">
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
            <h2 className="mt-5 text-2xl font-semibold text-ink-900 sm:text-3xl">
              Your bookshelf is empty
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-600">
              Add your first book to track what you are reading, save ratings, and keep notes all in one cozy place.
            </p>
            <div className="mt-7">
              <Link
                href="/books/new"
                className="inline-flex items-center rounded-full bg-[#4E54C8] px-6 py-3 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0]"
              >
                + Add your first book
              </Link>
            </div>
          </section>
        )}

        {!loading && !error && stats && stats.totalCount > 0 && (
          <>
            {/* 3 Stat cards */}
            <section
              aria-label="Reading statistics"
              className="grid gap-5 sm:grid-cols-3"
            >
              <div className="rounded-3xl bg-[#E5E8FA] p-6">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-900/70">
                  Total books
                </p>
                <p className="mt-2 text-3xl font-semibold text-ink-900">
                  {stats.totalCount}
                </p>
              </div>
              <div className="rounded-3xl bg-[#F7B5A5] p-6">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-900/75">
                  Reading now
                </p>
                <p className="mt-2 text-3xl font-semibold text-ink-900">
                  {stats.readingCount}
                </p>
              </div>
              <div className="rounded-3xl bg-[#FDEAE4] p-6">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-900/70">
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
              <div className="mt-4 flex gap-5 overflow-x-auto pb-2">
                {stats.readingBooks.map((book) => (
                  <Link
                    key={book.id}
                    href={`/books/${book.id}`}
                    className="group w-36 shrink-0 transition hover:-translate-y-1"
                  >
                    <BookCover
                      coverUrl={book.cover_url}
                      title={book.title}
                      className="aspect-[2/3] w-full rounded-2xl shadow-md transition group-hover:shadow-lg"
                    />
                    <p className="mt-2.5 line-clamp-1 text-sm font-semibold text-ink-900 group-hover:text-[#4E54C8]">
                      {book.title}
                    </p>
                    <p className="line-clamp-1 text-xs text-ink-600">
                      {book.author ?? 'Unknown author'}
                    </p>
                  </Link>
                ))}

                <Link
                  href="/books/new"
                  className="flex aspect-[2/3] w-36 shrink-0 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#98A2EA] bg-[#E5E8FA]/50 p-4 text-center text-sm font-medium text-[#4E54C8] transition hover:border-[#4E54C8] hover:bg-[#E5E8FA]"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-lg font-semibold shadow-xs">
                    +
                  </span>
                  <span className="mt-3">+ Add a book</span>
                </Link>
              </div>
            </section>

            {/* Recently added (3-column horizontal compact cards) */}
            <section aria-labelledby="recently-added-heading">
              <h2
                id="recently-added-heading"
                className="text-lg font-semibold text-ink-900"
              >
                Recently added
              </h2>
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                {stats.recentBooks.slice(0, 6).map((book, idx) => (
                  <HorizontalBookCard
                    key={book.id}
                    book={book}
                    tone={idx % 2 === 0 ? 'periwinkle' : 'peach'}
                  />
                ))}
              </div>
            </section>

            {/* All books 1-row 6-column cover preview */}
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
                  className="rounded-full bg-[#E5E8FA] px-4 py-1.5 text-sm font-medium text-[#4E54C8] transition hover:bg-[#D5DAF8]"
                >
                  Show more →
                </Link>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-6">
                {previewBooks.slice(0, 6).map((book) => (
                  <BookCard key={book.id} book={book} />
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </PageShell>
  );
}

export default function DashboardPage() {
  return (
    <AuthGuard mode="protected">
      {(user) => <DashboardContent user={user} />}
    </AuthGuard>
  );
}
