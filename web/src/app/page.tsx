'use client';

import { useEffect, useState, type FormEvent } from 'react';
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
  goalsApi,
  type Book,
  type BooksStatsResponse,
  type PublicUser,
  type ReadingGoalResponse,
} from '@/lib/api';

function DashboardContent({ user }: { user: PublicUser }) {
  const currentYear = new Date().getFullYear();
  const [stats, setStats] = useState<BooksStatsResponse | null>(null);
  const [goal, setGoal] = useState<ReadingGoalResponse | null>(null);
  const [previewBooks, setPreviewBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState('12');
  const [savingGoal, setSavingGoal] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      setLoading(true);
      setError(null);
      try {
        const [statsRes, listRes, goalRes] = await Promise.all([
          booksApi.stats(),
          booksApi.list({ limit: 6 }),
          goalsApi.get(currentYear).catch(() => null),
        ]);
        if (!active) return;
        setStats(statsRes);
        setPreviewBooks(listRes.books);
        setGoal(goalRes);
        if (goalRes) {
          setGoalInput(String(goalRes.target_books));
        }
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
  }, [currentYear]);

  async function handleSaveGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = Number(goalInput.trim());
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 1000) {
      return;
    }
    setSavingGoal(true);
    try {
      const updated = await goalsApi.update(currentYear, parsed);
      setGoal(updated);
      setEditingGoal(false);
    } finally {
      setSavingGoal(false);
    }
  }

  return (
    <PageShell user={user}>
      <div className="space-y-10">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl dark:text-slate-100">
            Your Bookshelf
          </h1>
          <div className="mt-2.5 h-1 w-14 rounded-full bg-[#4E54C8] dark:bg-indigo-400" />
        </div>

        {loading && (
          <div className="grid gap-5 sm:grid-cols-3">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-28 animate-pulse rounded-3xl bg-[#E5E8FA]/50 dark:bg-slate-800"
              />
            ))}
          </div>
        )}

        {!loading && error && (
          <div
            role="alert"
            className="rounded-3xl bg-[#FDEAE4] p-6 text-sm font-medium text-ink-900 dark:bg-rose-950/60 dark:text-rose-200"
          >
            {error}
          </div>
        )}

        {!loading && !error && stats && stats.totalCount === 0 && (
          <section className="rounded-3xl border border-periwinkle-100 bg-[#E5E8FA]/40 p-10 text-center sm:p-14 dark:border-slate-800 dark:bg-slate-800/60">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-white text-[#4E54C8] shadow-xs dark:bg-slate-900 dark:text-indigo-300">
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
            <h2 className="mt-5 text-2xl font-semibold text-ink-900 sm:text-3xl dark:text-slate-100">
              Your bookshelf is empty
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-600 dark:text-slate-400">
              Add your first book to track what you are reading, save ratings, and keep notes all in one cozy place.
            </p>
            <div className="mt-7">
              <Link
                href="/books/new"
                className="inline-flex items-center rounded-full bg-[#4E54C8] px-6 py-3 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] dark:bg-indigo-500 dark:hover:bg-indigo-400"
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
              <div className="rounded-3xl bg-[#E5E8FA] p-6 dark:border dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-900/70 dark:text-white/60">
                  Total books
                </p>
                <p className="mt-2 text-3xl font-semibold text-ink-900 dark:text-white">
                  {stats.totalCount}
                </p>
              </div>
              <div className="rounded-3xl bg-[#F7B5A5] p-6 dark:border dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-900/75 dark:text-white/60">
                  Reading now
                </p>
                <p className="mt-2 text-3xl font-semibold text-ink-900 dark:text-white">
                  {stats.readingCount}
                </p>
              </div>
              <div className="rounded-3xl bg-[#FDEAE4] p-6 dark:border dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-ink-900/70 dark:text-white/60">
                    {currentYear} reading goal
                  </p>
                  {!editingGoal && (
                    <button
                      type="button"
                      aria-label="Edit reading goal"
                      onClick={() => {
                        setGoalInput(String(goal?.target_books ?? 12));
                        setEditingGoal(true);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-white/80 text-[#4E54C8] transition hover:bg-white dark:border dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-white/80 dark:hover:bg-white/[0.15]"
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      >
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                      </svg>
                    </button>
                  )}
                </div>

                {editingGoal ? (
                  <form
                    onSubmit={handleSaveGoal}
                    className="mt-2.5 flex items-center gap-2"
                  >
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      aria-label="Yearly book target"
                      value={goalInput}
                      onChange={(e) => setGoalInput(e.target.value)}
                      className="w-20 rounded-full border border-white bg-white px-3 py-1 text-sm font-semibold text-ink-900 focus:border-[#4E54C8] focus:outline-none dark:border-white/[0.15] dark:bg-white/[0.08] dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={savingGoal}
                      className="rounded-full bg-[#4E54C8] px-3 py-1 text-xs font-medium text-white hover:bg-[#3F44B0] disabled:opacity-60 dark:bg-gradient-to-r dark:from-indigo-100 dark:to-purple-100 dark:text-[#0F1020]"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingGoal(false)}
                      className="rounded-full bg-white/80 px-2.5 py-1 text-xs font-medium text-ink-600 dark:bg-white/[0.08] dark:text-white/70"
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  (() => {
                    const finished =
                      goal?.finished_count ?? stats.finishedThisYearCount;
                    const target = goal?.target_books ?? 12;
                    const remaining =
                      goal?.remaining ?? Math.max(0, target - finished);
                    const pct = Math.min(
                      100,
                      Math.round((finished / Math.max(1, target)) * 100)
                    );
                    const statusText =
                      goal?.status_message ?? 'You are on track for this year.';

                    return (
                      <>
                        <p className="mt-2 text-2xl font-semibold text-ink-900 dark:text-white">
                          {finished} of {target} books
                        </p>
                        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/80 dark:bg-white/10">
                          <div
                            className="h-full rounded-full bg-[#4E54C8] transition-all dark:bg-gradient-to-r dark:from-indigo-400 dark:via-purple-400 dark:to-pink-400"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <p className="mt-2 text-xs text-ink-900/75 dark:text-white/60">
                          {remaining > 0
                            ? `${remaining} to go. ${statusText}`
                            : statusText}
                        </p>
                      </>
                    );
                  })()
                )}
              </div>
            </section>

            {/* Currently reading cover row */}
            <section aria-labelledby="currently-reading-heading">
              <h2
                id="currently-reading-heading"
                className="text-lg font-semibold text-ink-900 dark:text-white"
              >
                Currently reading
              </h2>
              <div className="mt-4 flex gap-5 overflow-x-auto pb-2">
                {stats.readingBooks.map((book) => {
                  const pct =
                    book.page_count && book.page_count > 0
                      ? Math.min(
                          100,
                          Math.round((book.current_page / book.page_count) * 100)
                        )
                      : 0;
                  return (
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
                      <p className="mt-2.5 line-clamp-1 text-sm font-semibold text-ink-900 group-hover:text-[#4E54C8] dark:text-white dark:group-hover:text-indigo-200">
                        {book.title}
                      </p>
                      <p className="line-clamp-1 text-xs text-ink-600 dark:text-white/60">
                        {book.author ?? 'Unknown author'}
                      </p>
                      {book.page_count !== null && book.page_count > 0 && (
                        <div className="mt-2">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E5E8FA] dark:bg-white/10">
                            <div
                              className="h-full rounded-full bg-[#4E54C8] dark:bg-gradient-to-r dark:from-indigo-400 dark:via-purple-400 dark:to-pink-400"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <p className="mt-1 text-[11px] font-medium text-ink-600 dark:text-white/60">
                            Page {book.current_page} of {book.page_count}
                          </p>
                        </div>
                      )}
                    </Link>
                  );
                })}

                <Link
                  href="/books/new"
                  className="flex aspect-[2/3] w-36 shrink-0 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#98A2EA] bg-[#E5E8FA]/50 p-4 text-center text-sm font-medium text-[#4E54C8] transition hover:border-[#4E54C8] hover:bg-[#E5E8FA] dark:border dark:border-dashed dark:border-white/15 dark:bg-white/[0.03] dark:text-white/75 dark:backdrop-blur-md dark:hover:border-white/25 dark:hover:bg-white/[0.06]"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-lg font-semibold shadow-xs dark:border dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-white">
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
                className="text-lg font-semibold text-ink-900 dark:text-white"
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
                  className="text-lg font-semibold text-ink-900 dark:text-white"
                >
                  All books
                </h2>
                <Link
                  href="/books"
                  className="rounded-full bg-[#E5E8FA] px-4 py-1.5 text-sm font-medium text-[#4E54C8] transition hover:bg-[#D5DAF8] dark:border dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-white/85 dark:hover:bg-white/[0.12]"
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
