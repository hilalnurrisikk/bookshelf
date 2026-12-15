'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AppHeader } from '@/components/AppHeader';
import { AuthGuard } from '@/components/AuthGuard';
import { BookCard } from '@/components/BookCard';
import {
  ApiError,
  booksApi,
  type Book,
  type BookStatus,
  type PublicUser,
} from '@/lib/api';

type FilterStatus = 'All' | BookStatus;

const STATUS_FILTERS: readonly FilterStatus[] = [
  'All',
  'Want to read',
  'Reading',
  'Finished',
];

const PAGE_LIMIT = 8;

function BooksCatalogContent({ user }: { user: PublicUser }) {
  const searchParams = useSearchParams();
  const urlSearch = searchParams.get('search') ?? '';

  const [statusFilter, setStatusFilter] = useState<FilterStatus>('All');
  const [searchInput, setSearchInput] = useState(urlSearch);
  const [page, setPage] = useState(1);

  const [books, setBooks] = useState<Book[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSearchInput(urlSearch);
    setPage(1);
  }, [urlSearch]);

  useEffect(() => {
    let active = true;

    async function fetchBooks() {
      setLoading(true);
      setError(null);
      try {
        const res = await booksApi.list({
          status: statusFilter === 'All' ? undefined : statusFilter,
          search: searchInput.trim() || undefined,
          page,
          limit: PAGE_LIMIT,
        });
        if (!active) return;
        setBooks(res.books);
        setTotal(res.total);
        setTotalPages(res.totalPages);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : 'Unable to load books.'
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void fetchBooks();

    return () => {
      active = false;
    };
  }, [statusFilter, searchInput, page]);

  function handleStatusChange(nextStatus: FilterStatus) {
    setStatusFilter(nextStatus);
    setPage(1);
  }

  function handleSearchChange(value: string) {
    setSearchInput(value);
    setPage(1);
  }

  const rangeStart = total === 0 ? 0 : (page - 1) * PAGE_LIMIT + 1;
  const rangeEnd = Math.min(page * PAGE_LIMIT, total);
  const pageNumbers = Array.from({ length: totalPages }, (_, idx) => idx + 1);

  return (
    <div className="min-h-screen bg-gradient-to-br from-periwinkle-50/70 via-white to-peach-50/70">
      <AppHeader user={user} initialSearch={searchInput} />

      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link
              href="/"
              className="inline-flex items-center text-sm font-medium text-periwinkle-500 hover:text-periwinkle-600"
            >
              ← Back to dashboard
            </Link>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink-900 sm:text-3xl">
              All books
            </h1>
          </div>
        </div>

        {/* Filter & Search bar */}
        <section className="mt-6 flex flex-col gap-4 rounded-3xl border border-periwinkle-100 bg-white p-5 shadow-xs md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
            {STATUS_FILTERS.map((status) => {
              const active = statusFilter === status;
              return (
                <button
                  key={status}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleStatusChange(status)}
                  className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                    active
                      ? 'bg-periwinkle-500 text-white shadow-xs'
                      : 'border border-periwinkle-200 bg-periwinkle-50/60 text-ink-600 hover:bg-periwinkle-100'
                  }`}
                >
                  {status}
                </button>
              );
            })}
          </div>

          <div className="w-full md:w-72">
            <input
              type="search"
              aria-label="Filter books by title"
              value={searchInput}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Filter by title..."
              className="w-full rounded-full border border-periwinkle-200 bg-periwinkle-50/40 px-4 py-2 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-periwinkle-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-periwinkle-200"
            />
          </div>
        </section>

        {loading && (
          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-72 animate-pulse rounded-3xl border border-periwinkle-100 bg-white/80"
              />
            ))}
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="mt-8 rounded-3xl border border-peach-200 bg-peach-50 p-6 text-sm font-medium text-ink-900"
          >
            {error}
          </div>
        )}

        {!loading && !error && books.length === 0 && (
          <div className="mt-8 rounded-3xl border border-periwinkle-100 bg-white p-10 text-center shadow-xs">
            <p className="text-base font-semibold text-ink-900">No books found</p>
            <p className="mt-1 text-sm text-ink-600">
              Try changing your status filter or search query, or add a new book.
            </p>
          </div>
        )}

        {!loading && !error && books.length > 0 && (
          <>
            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {books.map((book) => (
                <BookCard key={book.id} book={book} />
              ))}
            </div>

            <nav
              aria-label="Pagination"
              className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-periwinkle-100 bg-white px-6 py-4 shadow-xs"
            >
              <p className="text-sm text-ink-600">
                Showing {rangeStart}-{rangeEnd} of {total} books
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-full border border-periwinkle-200 bg-periwinkle-50 px-4 py-1.5 text-sm font-medium text-periwinkle-500 transition hover:bg-periwinkle-100 disabled:opacity-40"
                >
                  Previous
                </button>

                {pageNumbers.map((num) => (
                  <button
                    key={num}
                    type="button"
                    aria-current={num === page ? 'page' : undefined}
                    onClick={() => setPage(num)}
                    className={`h-9 min-w-9 rounded-full px-3 text-sm font-medium transition ${
                      num === page
                        ? 'bg-periwinkle-500 text-white'
                        : 'border border-periwinkle-200 bg-white text-ink-600 hover:bg-periwinkle-50'
                    }`}
                  >
                    {num}
                  </button>
                ))}

                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-full border border-periwinkle-200 bg-periwinkle-50 px-4 py-1.5 text-sm font-medium text-periwinkle-500 transition hover:bg-periwinkle-100 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </nav>
          </>
        )}
      </main>
    </div>
  );
}

export default function BooksPage() {
  return (
    <AuthGuard mode="protected">
      {(user) => (
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-periwinkle-50/40" />
          }
        >
          <BooksCatalogContent user={user} />
        </Suspense>
      )}
    </AuthGuard>
  );
}
