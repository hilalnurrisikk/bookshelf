'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AppHeader } from '@/components/AppHeader';
import { AuthGuard } from '@/components/AuthGuard';
import { BookCover } from '@/components/BookCard';
import {
  ApiError,
  booksApi,
  type Book,
  type BookStatus,
  type PublicUser,
} from '@/lib/api';

const BOOK_STATUSES: readonly BookStatus[] = [
  'Want to read',
  'Reading',
  'Finished',
];
const MAX_NOTES_LENGTH = 2000;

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
        const res = await booksApi.get(bookId);
        if (!active) return;
        setBook(res.book);
        setRating(res.book.rating);
        setNotes(res.book.notes ?? '');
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
      });
      setBook(updated.book);
      setRating(updated.book.rating);
      setNotes(updated.book.notes ?? '');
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
    <div className="min-h-screen bg-gradient-to-br from-periwinkle-50/70 via-white to-peach-50/70">
      <AppHeader user={user} />

      <main className="mx-auto max-w-5xl px-6 py-10">
        <Link
          href="/"
          className="inline-flex items-center text-sm font-medium text-periwinkle-500 hover:text-periwinkle-600"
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
          <section className="mt-8 grid gap-8 md:grid-cols-[260px_1fr] md:items-start">
            {/* Left cover column */}
            <div className="mx-auto w-full max-w-[260px]">
              <BookCover
                coverUrl={book.cover_url}
                title={book.title}
                className="h-96 w-full rounded-3xl border border-periwinkle-100 shadow-sm"
              />
            </div>

            {/* Right peach-tinted details panel */}
            <div className="rounded-3xl border border-peach-100 bg-peach-50/70 p-7 shadow-xs sm:p-9">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight text-ink-900 sm:text-3xl">
                    {book.title}
                  </h1>
                  <p className="mt-1 text-base text-ink-600">
                    {book.author ?? 'Unknown author'}
                  </p>
                </div>
                {book.year !== null && (
                  <span className="rounded-full bg-white px-3.5 py-1 text-xs font-medium text-ink-600 shadow-xs">
                    {book.year}
                  </span>
                )}
              </div>

              {book.description && (
                <p className="mt-5 text-sm leading-relaxed text-ink-600">
                  {book.description}
                </p>
              )}

              {/* Instant Status pills */}
              <div className="mt-7">
                <p className="text-sm font-medium text-ink-900">Status</p>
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
                            ? 'bg-periwinkle-500 text-white shadow-xs'
                            : 'border border-peach-200 bg-white text-ink-600 hover:bg-peach-100/60'
                        }`}
                      >
                        {status}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Rating & Notes form */}
              <form onSubmit={handleSaveDetails} className="mt-7 space-y-6">
                <div>
                  <p className="text-sm font-medium text-ink-900">Rating</p>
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
                          className={`rounded-full p-1.5 transition hover:scale-105 ${
                            filled ? 'text-periwinkle-500' : 'text-peach-200'
                          }`}
                        >
                          <svg
                            viewBox="0 0 24 24"
                            fill={filled ? 'currentColor' : 'none'}
                            stroke="currentColor"
                            strokeWidth="1.8"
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
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="book-notes"
                      className="block text-sm font-medium text-ink-900"
                    >
                      Notes
                    </label>
                    <span className="text-xs text-ink-600">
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
                    className="mt-2 w-full rounded-2xl border border-peach-200 bg-white px-4 py-3 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-periwinkle-500 focus:outline-none focus:ring-2 focus:ring-periwinkle-200"
                  />
                </div>

                {feedback && (
                  <p
                    role="status"
                    className="rounded-2xl border border-periwinkle-200 bg-white px-4 py-2.5 text-sm font-medium text-periwinkle-500"
                  >
                    {feedback}
                  </p>
                )}

                {actionError && (
                  <p
                    role="alert"
                    className="rounded-2xl border border-peach-200 bg-white px-4 py-2.5 text-sm font-medium text-ink-900"
                  >
                    {actionError}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                  <button
                    type="submit"
                    disabled={savingDetails}
                    className="rounded-full bg-periwinkle-500 px-6 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-periwinkle-600 disabled:opacity-60"
                  >
                    {savingDetails ? 'Saving...' : 'Save changes'}
                  </button>

                  {!confirmingDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(true)}
                      className="rounded-full border border-peach-200 bg-white px-5 py-2.5 text-sm font-medium text-ink-600 transition hover:bg-peach-100 hover:text-ink-900"
                    >
                      Delete book
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 rounded-full border border-peach-200 bg-white px-4 py-1.5">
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
      </main>
    </div>
  );
}

export default function BookDetailPage() {
  return (
    <AuthGuard mode="protected">
      {(user) => <BookDetailContent user={user} />}
    </AuthGuard>
  );
}
