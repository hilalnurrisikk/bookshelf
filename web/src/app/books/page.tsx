'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { BookCard } from '@/components/BookCard';
import { PageShell } from '@/components/PageShell';
import {
  ApiError,
  booksApi,
  collectionsApi,
  type Book,
  type BookStatus,
  type CollectionSummary,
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
  const [collectionFilter, setCollectionFilter] = useState<number | null>(null);
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [searchInput, setSearchInput] = useState(urlSearch);
  const [page, setPage] = useState(1);

  const [books, setBooks] = useState<Book[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [statusCounts, setStatusCounts] = useState<
    Partial<Record<FilterStatus, number>>
  >({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSearchInput(urlSearch);
    setPage(1);
  }, [urlSearch]);

  useEffect(() => {
    let active = true;
    collectionsApi
      .list()
      .then((res) => {
        if (active) setCollections(res.collections);
      })
      .catch(() => {
        // Collections filter row stays hidden if unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadStatusCounts() {
      const search = searchInput.trim() || undefined;
      const entries = await Promise.all(
        STATUS_FILTERS.map(async (status) => {
          try {
            const res = await booksApi.list({
              status: status === 'All' ? undefined : status,
              collection_id: collectionFilter ?? undefined,
              search,
              page: 1,
              limit: 1,
            });
            return [status, res.total] as const;
          } catch {
            return null;
          }
        })
      );

      if (!active) return;
      const next: Partial<Record<FilterStatus, number>> = {};
      for (const entry of entries) {
        if (entry) {
          next[entry[0]] = entry[1];
        }
      }
      if (Object.keys(next).length > 0) {
        setStatusCounts((prev) => ({ ...prev, ...next }));
      }
    }

    void loadStatusCounts();

    return () => {
      active = false;
    };
  }, [searchInput, collectionFilter]);

  useEffect(() => {
    let active = true;

    async function fetchBooks() {
      setLoading(true);
      setError(null);
      try {
        const res = await booksApi.list({
          status: statusFilter === 'All' ? undefined : statusFilter,
          collection_id: collectionFilter ?? undefined,
          search: searchInput.trim() || undefined,
          page,
          limit: PAGE_LIMIT,
        });
        if (!active) return;
        setBooks(res.books);
        setTotal(res.total);
        setTotalPages(res.totalPages);
        setStatusCounts((prev) => ({ ...prev, [statusFilter]: res.total }));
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
  }, [statusFilter, collectionFilter, searchInput, page]);

  function handleStatusChange(nextStatus: FilterStatus) {
    setStatusFilter(nextStatus);
    setPage(1);
  }

  function handleCollectionChange(nextCollectionId: number | null) {
    setCollectionFilter(nextCollectionId);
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
    <PageShell user={user} initialSearch={searchInput}>
      <div>
        <Link
          href="/"
          className="inline-flex items-center text-sm font-medium text-[#4E54C8] hover:text-[#3F44B0] dark:text-[#9995F5] dark:hover:text-[#D6B8F4]"
        >
          ← Back to dashboard
        </Link>

        <div className="mt-3">
          <h1 className="text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl dark:text-[#F5F3FF]">
            All books
          </h1>
          <div className="mt-2.5 h-1 w-14 rounded-full bg-[#4E54C8] dark:bg-[#9995F5]" />
        </div>

        {/* Filter pills + Title filter */}
        <section className="mt-7 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Filter by status"
          >
            {STATUS_FILTERS.map((status) => {
              const active = statusFilter === status;
              const count = statusCounts[status];
              return (
                <button
                  key={status}
                  type="button"
                  aria-label={status}
                  aria-pressed={active}
                  onClick={() => handleStatusChange(status)}
                  className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${
                    active
                      ? 'bg-[#4E54C8] text-white shadow-xs dark:bg-[#9995F5] dark:text-[#17172A]'
                      : 'bg-[#E5E8FA]/70 text-ink-900 hover:bg-[#E5E8FA] dark:bg-[#292840] dark:text-[#F5F3FF] dark:hover:bg-[#34324E]'
                  }`}
                >
                  <span>{status}</span>
                  {count !== undefined && (
                    <span
                      aria-hidden="true"
                      className={`rounded-full px-2 py-0.5 text-xs ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-white text-ink-600 dark:bg-[#201F37] dark:text-[#C6C2D9]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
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
              className="w-full rounded-full border border-periwinkle-200 bg-[#E5E8FA]/35 px-4 py-2 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-[#4E54C8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/20 dark:border-[#41405C] dark:bg-[#292840] dark:text-[#F5F3FF] dark:placeholder:text-[#A5A1BE] dark:focus:border-[#9995F5]"
            />
          </div>
        </section>

        {/* Collection filter row */}
        {collections.length > 0 && (
          <section className="mt-3 flex flex-wrap items-center gap-2" aria-label="Filter by collection">
            <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-ink-600 dark:text-[#A5A1BE]">
              Collection:
            </span>
            <button
              type="button"
              aria-pressed={collectionFilter === null}
              onClick={() => handleCollectionChange(null)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                collectionFilter === null
                  ? 'bg-[#4E54C8] text-white shadow-xs dark:bg-[#9995F5] dark:text-[#17172A]'
                  : 'bg-[#FDEAE4] text-ink-900 hover:bg-[#F7B5A5]/70 dark:bg-[#292840] dark:text-[#F5F3FF] dark:hover:bg-[#34324E]'
              }`}
            >
              All collections
            </button>
            {collections.map((col) => {
              const active = collectionFilter === col.id;
              return (
                <button
                  key={col.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleCollectionChange(col.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-[#4E54C8] text-white shadow-xs dark:bg-[#9995F5] dark:text-[#17172A]'
                      : 'bg-[#FDEAE4] text-ink-900 hover:bg-[#F7B5A5]/70 dark:bg-[#292840] dark:text-[#F5F3FF] dark:hover:bg-[#34324E]'
                  }`}
                >
                  {col.name}
                </button>
              );
            })}
          </section>
        )}

        {loading && (
          <div className="mt-8 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="aspect-[2/3] animate-pulse rounded-2xl bg-[#E5E8FA]/50 dark:bg-[#292840]"
              />
            ))}
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="mt-8 rounded-3xl bg-[#FDEAE4] p-6 text-sm font-medium text-ink-900 dark:bg-[#302B43] dark:text-[#F3B2A6]"
          >
            {error}
          </div>
        )}

        {!loading && !error && books.length === 0 && (
          <div className="mt-8 rounded-3xl bg-[#E5E8FA]/40 p-10 text-center dark:bg-[#292840]">
            <p className="text-base font-semibold text-ink-900 dark:text-[#F5F3FF]">
              No books found
            </p>
            <p className="mt-1 text-sm text-ink-600 dark:text-[#A5A1BE]">
              Try changing your status filter or search query, or add a new book.
            </p>
          </div>
        )}

        {!loading && !error && books.length > 0 && (
          <>
            <div className="mt-8 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
              {books.map((book) => (
                <BookCard key={book.id} book={book} />
              ))}
            </div>

            <nav
              aria-label="Pagination"
              className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-periwinkle-100 pt-6 dark:border-[#41405C]"
            >
              <p className="text-sm text-ink-600 dark:text-[#A5A1BE]">
                Showing {rangeStart}-{rangeEnd} of {total} books
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-full bg-[#E5E8FA] px-4 py-1.5 text-sm font-medium text-[#4E54C8] transition hover:bg-[#D5DAF8] disabled:opacity-40 dark:bg-[#292840] dark:text-[#9995F5] dark:hover:bg-[#34324E]"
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
                        ? 'bg-[#4E54C8] text-white dark:bg-[#9995F5] dark:text-[#17172A]'
                        : 'bg-[#E5E8FA]/60 text-ink-600 hover:bg-[#E5E8FA] dark:bg-[#292840] dark:text-[#C6C2D9] dark:hover:bg-[#34324E]'
                    }`}
                  >
                    {num}
                  </button>
                ))}

                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-full bg-[#E5E8FA] px-4 py-1.5 text-sm font-medium text-[#4E54C8] transition hover:bg-[#D5DAF8] disabled:opacity-40 dark:bg-[#292840] dark:text-[#9995F5] dark:hover:bg-[#34324E]"
                >
                  Next
                </button>
              </div>
            </nav>
          </>
        )}
      </div>
    </PageShell>
  );
}

export default function BooksPage() {
  return (
    <AuthGuard mode="protected">
      {(user) => (
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-[#DCE1FA] dark:bg-[#17172A]" />
          }
        >
          <BooksCatalogContent user={user} />
        </Suspense>
      )}
    </AuthGuard>
  );
}
