'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { BookCover } from '@/components/BookCard';
import { BookQuotesPanel } from '@/components/BookQuotesPanel';
import { PageShell } from '@/components/PageShell';
import {
  ApiError,
  booksApi,
  type Book,
  type BookQuote,
  type BookStatus,
  type PublicUser,
} from '@/lib/api';

const BOOK_STATUSES: readonly BookStatus[] = [
  'Want to read',
  'Reading',
  'Finished',
];
const MAX_NOTES_LENGTH = 2000;
const MS_PER_DAY = 86_400_000;

function parseDateUtcMs(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

function formatReadingDuration(
  startedAt: string,
  finishedAt: string
): string | null {
  if (!startedAt || !finishedAt) return null;
  const startMs = parseDateUtcMs(startedAt);
  const endMs = parseDateUtcMs(finishedAt);
  if (startMs === null || endMs === null || endMs < startMs) return null;

  const diffDays = Math.round((endMs - startMs) / MS_PER_DAY);
  if (diffDays <= 1) {
    return 'Finished in 1 day';
  }
  return `Finished in ${diffDays} days`;
}

function BookDetailContent({ user }: { user: PublicUser }) {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const bookId = Number(params.id);
  const validId = Number.isInteger(bookId) && bookId > 0;

  const [book, setBook] = useState<Book | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [rating, setRating] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [startedAt, setStartedAt] = useState('');
  const [finishedAt, setFinishedAt] = useState('');
  const [quotes, setQuotes] = useState<BookQuote[]>([]);
  const [activeNotesTab, setActiveNotesTab] = useState<'notes' | 'quotes'>('notes');
  const [savingStatus, setSavingStatus] = useState(false);
  const [savingDetails, setSavingDetails] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!validId) {
      setLoading(false);
      setNotFound(true);
      return;
    }

    let active = true;

    async function fetchBook() {
      setLoading(true);
      setNotFound(false);
      setLoadError(null);
      try {
        const [res, quotesRes] = await Promise.all([
          booksApi.get(bookId),
          booksApi.getQuotes(bookId).catch(() => ({ quotes: [] })),
        ]);
        if (!active) return;
        setBook(res.book);
        setRating(res.book.rating);
        setNotes(res.book.notes ?? '');
        setStartedAt(res.book.started_at ?? '');
        setFinishedAt(res.book.finished_at ?? '');
        setQuotes(quotesRes.quotes);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true);
        } else {
          setLoadError(
            err instanceof ApiError
              ? err.message
              : 'Unable to load book details.'
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void fetchBook();

    return () => {
      active = false;
    };
  }, [bookId, validId]);

  async function handleStatusChange(nextStatus: BookStatus) {
    if (!book || book.status === nextStatus) return;

    setSavingStatus(true);
    setFeedback(null);
    setActionError(null);
    try {
      const updated = await booksApi.update(book.id, { status: nextStatus });
      setBook(updated.book);
      setStartedAt(updated.book.started_at ?? '');
      setFinishedAt(updated.book.finished_at ?? '');
      setFeedback('Status updated.');
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'Could not update reading status.'
      );
    } finally {
      setSavingStatus(false);
    }
  }

  async function handleSaveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!book) return;

    setSavingDetails(true);
    setFeedback(null);
    setActionError(null);
    try {
      const updated = await booksApi.update(book.id, {
        rating,
        notes: notes.trim().length > 0 ? notes : null,
        started_at: startedAt || null,
        finished_at: finishedAt || null,
      });
      setBook(updated.book);
      setRating(updated.book.rating);
      setNotes(updated.book.notes ?? '');
      setStartedAt(updated.book.started_at ?? '');
      setFinishedAt(updated.book.finished_at ?? '');
      setFeedback('Changes saved.');
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Could not save changes.'
      );
    } finally {
      setSavingDetails(false);
    }
  }

  async function handleConfirmDelete() {
    if (!book) return;

    setDeleting(true);
    setActionError(null);
    try {
      await booksApi.remove(book.id);
      router.replace('/');
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Could not delete book.'
      );
      setDeleting(false);
    }
  }

  return (
    <PageShell user={user}>
      <div>
        <Link
          href="/"
          className="inline-flex items-center text-sm font-medium text-[#4E54C8] hover:text-[#3F44B0]"
        >
          ← Back to dashboard
        </Link>

        {loading && (
          <div className="mt-8 h-96 animate-pulse rounded-3xl border border-periwinkle-100 bg-white/80" />
        )}

        {!loading && notFound && (
          <section className="mt-8 rounded-3xl border border-periwinkle-100 bg-white p-10 text-center shadow-xs">
            <h1 className="text-2xl font-semibold text-ink-900">Book not found</h1>
            <p className="mt-2 text-sm text-ink-600">
              This book does not exist or may have been removed from your shelf.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Link
                href="/"
                className="rounded-full bg-periwinkle-500 px-5 py-2.5 text-sm font-medium text-white hover:bg-periwinkle-600"
              >
                Go to dashboard
              </Link>
              <Link
                href="/books"
                className="rounded-full border border-periwinkle-200 bg-periwinkle-50 px-5 py-2.5 text-sm font-medium text-periwinkle-500 hover:bg-periwinkle-100"
              >
                All books
              </Link>
            </div>
          </section>
        )}

        {!loading && loadError && (
          <div
            role="alert"
            className="mt-8 rounded-3xl border border-peach-200 bg-peach-50 p-6 text-sm font-medium text-ink-900"
          >
            {loadError}
          </div>
        )}

        {!loading && book && (
          <section className="mt-8 grid gap-8 md:grid-cols-[320px_1fr] md:items-stretch">
            {/* Left decorative periwinkle cover card */}
            <div className="relative flex min-h-[420px] items-center justify-center overflow-hidden rounded-3xl bg-[#E5E8FA] p-10 shadow-xs">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-16 -left-16 h-52 w-52 rounded-full bg-[#98A2EA]/75"
              />
              <div className="relative z-10 w-48 sm:w-52">
                <BookCover
                  coverUrl={book.cover_url}
                  title={book.title}
                  className="h-72 w-full rounded-2xl shadow-xl"
                />
              </div>
            </div>

            {/* Right warm peach/coral details panel */}
            <div className="rounded-3xl bg-[#F7B5A5] p-7 shadow-xs sm:p-9">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-ink-900 sm:text-3xl">
                  {book.title}
                </h1>
                <p className="mt-1 text-base font-medium text-ink-900/75">
                  {book.author ?? 'Unknown author'}
                </p>
              </div>

              {/* About this book */}
              <div className="mt-6">
                <h2 className="text-sm font-semibold text-ink-900">
                  About this book
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-900/80">
                  {book.description?.trim()
                    ? book.description
                    : 'No description available.'}
                </p>
              </div>

              {/* Instant Status pills */}
              <div className="mt-7">
                <p className="text-sm font-semibold text-ink-900">Status</p>
                <div
                  role="group"
                  aria-label="Reading status"
                  className="mt-2.5 flex flex-wrap gap-2"
                >
                  {BOOK_STATUSES.map((status) => {
                    const active = book.status === status;
                    return (
                      <button
                        key={status}
                        type="button"
                        aria-pressed={active}
                        disabled={savingStatus}
                        onClick={() => handleStatusChange(status)}
                        className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                          active
                            ? 'bg-[#4E54C8] text-white shadow-xs'
                            : 'bg-white/90 text-ink-900 hover:bg-white'
                        }`}
                      >
                        {status}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Rating, Reading Dates & Notes form */}
              <form onSubmit={handleSaveDetails} className="mt-7 space-y-6">
                <div>
                  <p className="text-sm font-semibold text-ink-900">
                    Reading dates
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-end gap-3">
                    <div>
                      <label
                        htmlFor="started-at"
                        className="block text-xs font-medium text-ink-900/75"
                      >
                        Started
                      </label>
                      <input
                        id="started-at"
                        type="date"
                        value={startedAt}
                        onChange={(e) => setStartedAt(e.target.value)}
                        className="mt-1 rounded-2xl border border-white/60 bg-white/95 px-3 py-1.5 text-xs font-medium text-ink-900 focus:border-[#4E54C8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/25"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="finished-at"
                        className="block text-xs font-medium text-ink-900/75"
                      >
                        Finished
                      </label>
                      <input
                        id="finished-at"
                        type="date"
                        value={finishedAt}
                        onChange={(e) => setFinishedAt(e.target.value)}
                        className="mt-1 rounded-2xl border border-white/60 bg-white/95 px-3 py-1.5 text-xs font-medium text-ink-900 focus:border-[#4E54C8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/25"
                      />
                    </div>

                    {formatReadingDuration(startedAt, finishedAt) && (
                      <span className="inline-flex items-center rounded-full bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-[#4E54C8] shadow-xs">
                        {formatReadingDuration(startedAt, finishedAt)}
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <p className="text-sm font-semibold text-ink-900">Rating</p>
                  <div
                    role="group"
                    aria-label="Book rating"
                    className="mt-2 flex items-center gap-1.5"
                  >
                    {[1, 2, 3, 4, 5].map((star) => {
                      const filled = rating !== null && star <= rating;
                      return (
                        <button
                          key={star}
                          type="button"
                          aria-label={`Rate ${star} out of 5`}
                          aria-pressed={rating === star}
                          onClick={() =>
                            setRating((prev) => (prev === star ? null : star))
                          }
                          className="rounded-full p-1 text-[#4E54C8] transition hover:scale-105"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            fill={filled ? 'currentColor' : 'none'}
                            stroke="currentColor"
                            strokeWidth="2"
                            className="h-7 w-7"
                            aria-hidden="true"
                          >
                            <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                          </svg>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div
                    role="tablist"
                    aria-label="Notes and favorite quotes"
                    className="mb-3 inline-flex flex-wrap gap-2"
                  >
                    <button
                      id="tab-notes"
                      type="button"
                      role="tab"
                      aria-selected={activeNotesTab === 'notes'}
                      onClick={() => setActiveNotesTab('notes')}
                      className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
                        activeNotesTab === 'notes'
                          ? 'bg-[#4E54C8] text-white shadow-xs'
                          : 'bg-white/80 text-ink-900 hover:bg-white'
                      }`}
                    >
                      Notes
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeNotesTab === 'quotes'}
                      onClick={() => setActiveNotesTab('quotes')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition ${
                        activeNotesTab === 'quotes'
                          ? 'bg-[#4E54C8] text-white shadow-xs'
                          : 'bg-white/80 text-ink-900 hover:bg-white'
                      }`}
                    >
                      <span>Favori Cümlelerim</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs ${
                          activeNotesTab === 'quotes'
                            ? 'bg-white/20 text-white'
                            : 'bg-[#E5E8FA] text-[#4E54C8]'
                        }`}
                      >
                        {quotes.length}
                      </span>
                    </button>
                  </div>

                  {activeNotesTab === 'notes' ? (
                    <div role="tabpanel" aria-labelledby="tab-notes">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="book-notes"
                          className="block text-sm font-semibold text-ink-900"
                        >
                          Notes
                        </label>
                        <span className="text-xs font-medium text-ink-900/70">
                          {notes.length}/{MAX_NOTES_LENGTH}
                        </span>
                      </div>
                      <textarea
                        id="book-notes"
                        rows={5}
                        maxLength={MAX_NOTES_LENGTH}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Write your thoughts, favorite quotes, or reading progress..."
                        className="mt-2 w-full rounded-2xl border border-white/60 bg-white/95 px-4 py-3 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-[#4E54C8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/25"
                      />
                    </div>
                  ) : (
                    <BookQuotesPanel
                      bookId={book.id}
                      quotes={quotes}
                      onQuotesChange={setQuotes}
                    />
                  )}
                </div>

                {feedback && (
                  <p
                    role="status"
                    className="rounded-2xl bg-white/95 px-4 py-2.5 text-sm font-medium text-[#4E54C8]"
                  >
                    {feedback}
                  </p>
                )}

                {actionError && (
                  <p
                    role="alert"
                    className="rounded-2xl bg-white/95 px-4 py-2.5 text-sm font-medium text-rose-700"
                  >
                    {actionError}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={savingDetails}
                    className="rounded-full bg-[#4E54C8] px-6 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] disabled:opacity-60"
                  >
                    {savingDetails ? 'Saving...' : 'Save changes'}
                  </button>

                  {!confirmingDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(true)}
                      className="rounded-full bg-white px-5 py-2.5 text-sm font-medium text-ink-900 shadow-xs transition hover:bg-white/90"
                    >
                      Delete book
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 rounded-full bg-white px-4 py-1.5 shadow-xs">
                      <span className="text-xs font-medium text-ink-900">
                        Delete this book?
                      </span>
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={handleConfirmDelete}
                        className="rounded-full bg-rose-600 px-3.5 py-1 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-60"
                      >
                        {deleting ? 'Deleting...' : 'Confirm delete'}
                      </button>
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => setConfirmingDelete(false)}
                        className="rounded-full px-3 py-1 text-xs font-medium text-ink-600 hover:bg-periwinkle-50"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </form>
            </div>
          </section>
        )}
      </div>
    </PageShell>
  );
}

export default function BookDetailPage() {
  return (
    <AuthGuard mode="protected">
      {(user) => <BookDetailContent user={user} />}
    </AuthGuard>
  );
}
