'use client';

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { BookCover } from '@/components/BookCard';
import { BookQuotesPanel } from '@/components/BookQuotesPanel';
import { PageShell } from '@/components/PageShell';
import {
  ApiError,
  booksApi,
  collectionsApi,
  type Book,
  type BookCollectionRef,
  type BookQuote,
  type BookStatus,
  type BookTagRef,
  type CollectionSummary,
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
  const [currentPage, setCurrentPage] = useState('0');
  const [pageCount, setPageCount] = useState('');
  const [quotes, setQuotes] = useState<BookQuote[]>([]);
  const [activeNotesTab, setActiveNotesTab] = useState<'notes' | 'quotes'>('notes');
  const [allCollections, setAllCollections] = useState<CollectionSummary[]>([]);
  const [bookCollections, setBookCollections] = useState<BookCollectionRef[]>([]);
  const [bookTags, setBookTags] = useState<BookTagRef[]>([]);
  const [newTagInput, setNewTagInput] = useState('');
  const [updatingCollections, setUpdatingCollections] = useState(false);
  const [updatingTags, setUpdatingTags] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [savingDetails, setSavingDetails] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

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
        const [res, quotesRes, collectionsRes] = await Promise.all([
          booksApi.get(bookId),
          booksApi.getQuotes(bookId).catch(() => ({ quotes: [] })),
          collectionsApi.list().catch(() => ({ collections: [] })),
        ]);
        if (!active) return;
        setBook(res.book);
        setRating(res.book.rating);
        setNotes(res.book.notes ?? '');
        setStartedAt(res.book.started_at ?? '');
        setFinishedAt(res.book.finished_at ?? '');
        setCurrentPage(String(res.book.current_page ?? 0));
        setPageCount(res.book.page_count !== null ? String(res.book.page_count) : '');
        setQuotes(quotesRes.quotes);
        setAllCollections(collectionsRes.collections);
        setBookCollections(res.book.collections ?? []);
        setBookTags(res.book.tags ?? []);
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
      setCurrentPage(String(updated.book.current_page ?? 0));
      setPageCount(
        updated.book.page_count !== null ? String(updated.book.page_count) : ''
      );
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

    const trimmedPageCount = pageCount.trim();
    const parsedPageCount =
      trimmedPageCount.length > 0 ? Number(trimmedPageCount) : null;
    if (
      parsedPageCount !== null &&
      (!Number.isInteger(parsedPageCount) || parsedPageCount < 1)
    ) {
      setActionError('Page count must be a positive integer.');
      return;
    }

    const parsedCurrentPage =
      currentPage.trim().length > 0 ? Number(currentPage.trim()) : 0;
    if (!Number.isInteger(parsedCurrentPage) || parsedCurrentPage < 0) {
      setActionError('Current page must be a non-negative integer.');
      return;
    }

    if (parsedPageCount !== null && parsedCurrentPage > parsedPageCount) {
      setActionError(
        `Current page (${parsedCurrentPage}) cannot exceed page count (${parsedPageCount}).`
      );
      return;
    }

    setSavingDetails(true);
    setFeedback(null);
    setActionError(null);
    try {
      const updated = await booksApi.update(book.id, {
        rating,
        notes: notes.trim().length > 0 ? notes : null,
        started_at: startedAt || null,
        finished_at: finishedAt || null,
        page_count: parsedPageCount,
        current_page: parsedCurrentPage,
      });
      setBook(updated.book);
      setRating(updated.book.rating);
      setNotes(updated.book.notes ?? '');
      setStartedAt(updated.book.started_at ?? '');
      setFinishedAt(updated.book.finished_at ?? '');
      setCurrentPage(String(updated.book.current_page ?? 0));
      setPageCount(
        updated.book.page_count !== null ? String(updated.book.page_count) : ''
      );
      setFeedback('Changes saved.');
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Could not save changes.'
      );
    } finally {
      setSavingDetails(false);
    }
  }

  async function handleCoverFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !book) return;

    setCoverError(null);
    setFeedback(null);
    if (file.size > 2 * 1024 * 1024) {
      setCoverError('Cover image must be 2 MB or smaller.');
      return;
    }

    setUploadingCover(true);
    try {
      const updated = await booksApi.uploadCover(book.id, file);
      setBook(updated.book);
      setFeedback('Cover updated.');
    } catch (err) {
      setCoverError(
        err instanceof ApiError
          ? err.message
          : 'Could not upload cover image.'
      );
    } finally {
      setUploadingCover(false);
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

  async function handleToggleCollection(collectionId: number) {
    if (!book || updatingCollections) return;
    setUpdatingCollections(true);
    setActionError(null);
    const hasIt = bookCollections.some((c) => c.id === collectionId);
    const nextIds = hasIt
      ? bookCollections.filter((c) => c.id !== collectionId).map((c) => c.id)
      : [...bookCollections.map((c) => c.id), collectionId];

    try {
      const res = await booksApi.setCollections(book.id, nextIds);
      setBookCollections(res.collections);
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Could not update collections.'
      );
    } finally {
      setUpdatingCollections(false);
    }
  }

  async function handleAddTag() {
    if (!book || updatingTags) return;
    const trimmed = newTagInput.trim();
    if (trimmed.length === 0) return;

    setUpdatingTags(true);
    setActionError(null);
    try {
      const res = await booksApi.addTag(book.id, trimmed);
      setBookTags(res.tags);
      setNewTagInput('');
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Could not add tag.'
      );
    } finally {
      setUpdatingTags(false);
    }
  }

  async function handleRemoveTag(tagId: number) {
    if (!book || updatingTags) return;
    setUpdatingTags(true);
    setActionError(null);
    try {
      await booksApi.removeTag(book.id, tagId);
      setBookTags((prev) => prev.filter((t) => t.id !== tagId));
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Could not remove tag.'
      );
    } finally {
      setUpdatingTags(false);
    }
  }

  return (
    <PageShell user={user}>
      <div>
        <Link
          href="/"
          className="inline-flex items-center text-sm font-medium text-[#4E54C8] hover:text-[#3F44B0] dark:text-[#9995F5] dark:hover:text-[#D6B8F4]"
        >
          ← Back to dashboard
        </Link>

        {loading && (
          <div className="mt-8 h-96 animate-pulse rounded-3xl border border-periwinkle-100 bg-white/80 dark:border-[#41405C] dark:bg-[#292840]" />
        )}

        {!loading && notFound && (
          <section className="mt-8 rounded-3xl border border-periwinkle-100 bg-white p-10 text-center shadow-xs dark:border-[#41405C] dark:bg-[#292840]">
            <h1 className="text-2xl font-semibold text-ink-900 dark:text-[#F5F3FF]">Book not found</h1>
            <p className="mt-2 text-sm text-ink-600 dark:text-[#A5A1BE]">
              This book does not exist or may have been removed from your shelf.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Link
                href="/"
                className="rounded-full bg-periwinkle-500 px-5 py-2.5 text-sm font-medium text-white hover:bg-periwinkle-600 dark:bg-[#9995F5] dark:text-[#17172A] dark:hover:bg-[#A9A5FA]"
              >
                Go to dashboard
              </Link>
              <Link
                href="/books"
                className="rounded-full border border-periwinkle-200 bg-periwinkle-50 px-5 py-2.5 text-sm font-medium text-periwinkle-500 hover:bg-periwinkle-100 dark:border-[#41405C] dark:bg-[#292840] dark:text-[#9995F5] dark:hover:bg-[#34324E]"
              >
                All books
              </Link>
            </div>
          </section>
        )}

        {!loading && loadError && (
          <div
            role="alert"
            className="mt-8 rounded-3xl border border-peach-200 bg-peach-50 p-6 text-sm font-medium text-ink-900 dark:border-[#41405C] dark:bg-[#302B43] dark:text-[#F3B2A6]"
          >
            {loadError}
          </div>
        )}

        {!loading && book && (
          <section className="mt-8 grid gap-8 md:grid-cols-[320px_1fr] md:items-stretch">
            {/* Left decorative periwinkle cover card */}
            <div className="flex flex-col gap-3">
              <div className="relative flex min-h-[420px] items-center justify-center overflow-hidden rounded-3xl bg-[#E5E8FA] p-10 shadow-xs dark:border dark:border-[#41405C] dark:bg-[#292840]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-16 -left-16 h-52 w-52 rounded-full bg-[#98A2EA]/75 dark:hidden"
                />
                <div className="relative z-10 w-48 sm:w-52">
                  <BookCover
                    coverUrl={book.cover_url}
                    title={book.title}
                    className="h-72 w-full rounded-2xl shadow-xl"
                  />
                </div>
              </div>

              <input
                ref={coverInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label="Upload cover image"
                onChange={(e) => void handleCoverFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingCover}
                onClick={() => coverInputRef.current?.click()}
                className="w-full rounded-full bg-[#E5E8FA] px-5 py-2.5 text-sm font-medium text-[#4E54C8] transition hover:bg-[#D5DAF8] disabled:opacity-60 dark:border dark:border-[#41405C] dark:bg-[#292840] dark:text-[#F5F3FF] dark:hover:bg-[#34324E]"
              >
                {uploadingCover ? 'Uploading cover...' : 'Change cover'}
              </button>

              {coverError && (
                <p
                  role="alert"
                  className="rounded-2xl bg-[#FDEAE4] px-4 py-2 text-xs font-medium text-rose-700 dark:bg-[#302B43] dark:text-[#F3B2A6]"
                >
                  {coverError}
                </p>
              )}
            </div>

            {/* Right warm peach/coral details panel */}
            <div className="rounded-3xl bg-[#F7B5A5] p-7 shadow-xs sm:p-9 dark:border dark:border-[#41405C] dark:bg-[#292840]">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-ink-900 sm:text-3xl dark:text-[#F5F3FF]">
                  {book.title}
                </h1>
                <p className="mt-1 text-base font-medium text-ink-900/75 dark:text-[#C6C2D9]">
                  {book.author ?? 'Unknown author'}
                </p>
              </div>

              {/* About this book */}
              <div className="mt-6">
                <h2 className="text-sm font-semibold text-ink-900 dark:text-[#F5F3FF]">
                  About this book
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-ink-900/80 dark:text-[#C6C2D9]">
                  {book.description?.trim()
                    ? book.description
                    : 'No description available.'}
                </p>
              </div>

              {/* Instant Status pills */}
              <div className="mt-7">
                <p className="text-sm font-semibold text-ink-900 dark:text-[#F5F3FF]">Status</p>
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
                            ? 'bg-[#4E54C8] text-white shadow-xs dark:bg-[#9995F5] dark:text-[#17172A]'
                            : 'bg-white/90 text-ink-900 hover:bg-white dark:border dark:border-[#41405C] dark:bg-[#34324E] dark:text-[#F5F3FF] dark:hover:bg-[#41405C]'
                        }`}
                      >
                        {status}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Reading progress, Rating, Collections, Tags & Notes form */}
              <form onSubmit={handleSaveDetails} className="mt-7 space-y-6">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-ink-900 dark:text-[#F5F3FF]">
                      Reading progress
                    </p>
                    {(() => {
                      const totalP = Number(pageCount);
                      const curP = Number(currentPage || 0);
                      if (Number.isInteger(totalP) && totalP > 0 && curP >= 0) {
                        const pct = Math.min(
                          100,
                          Math.round((curP / totalP) * 100)
                        );
                        return (
                          <span className="text-xs font-semibold text-[#4E54C8] dark:text-[#9995F5]">
                            Page {curP} of {totalP} ({pct}%)
                          </span>
                        );
                      }
                      return null;
                    })()}
                  </div>

                  {(() => {
                    const totalP = Number(pageCount);
                    const curP = Number(currentPage || 0);
                    if (Number.isInteger(totalP) && totalP > 0 && curP >= 0) {
                      const pct = Math.min(
                        100,
                        Math.round((curP / totalP) * 100)
                      );
                      return (
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/80 dark:bg-[#41405C]">
                          <div
                            className="h-full rounded-full bg-[#4E54C8] transition-all dark:bg-[#9995F5]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      );
                    }
                    return null;
                  })()}

                  <div className="mt-3 flex flex-wrap items-end gap-3">
                    <div>
                      <label
                        htmlFor="current-page"
                        className="block text-xs font-medium text-ink-900/75 dark:text-[#C6C2D9]"
                      >
                        Current page
                      </label>
                      <input
                        id="current-page"
                        type="number"
                        min={0}
                        value={currentPage}
                        onChange={(e) => setCurrentPage(e.target.value)}
                        className="mt-1 w-24 rounded-2xl border border-white/60 bg-white/95 px-3 py-1.5 text-xs font-medium text-ink-900 focus:border-[#4E54C8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/25 dark:border-[#41405C] dark:bg-[#292840] dark:text-white"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="page-count"
                        className="block text-xs font-medium text-ink-900/75 dark:text-[#C6C2D9]"
                      >
                        Page count
                      </label>
                      <input
                        id="page-count"
                        type="number"
                        min={1}
                        value={pageCount}
                        onChange={(e) => setPageCount(e.target.value)}
                        placeholder="Optional"
                        className="mt-1 w-24 rounded-2xl border border-white/60 bg-white/95 px-3 py-1.5 text-xs font-medium text-ink-900 placeholder:text-ink-600/50 focus:border-[#4E54C8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/25 dark:border-[#41405C] dark:bg-[#292840] dark:text-white dark:placeholder:text-[#A5A1BE]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="started-at"
                        className="block text-xs font-medium text-ink-900/75 dark:text-[#C6C2D9]"
                      >
                        Started
                      </label>
                      <input
                        id="started-at"
                        type="date"
                        value={startedAt}
                        onChange={(e) => setStartedAt(e.target.value)}
                        className="mt-1 rounded-2xl border border-white/60 bg-white/95 px-3 py-1.5 text-xs font-medium text-ink-900 focus:border-[#4E54C8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/25 dark:border-[#41405C] dark:bg-[#292840] dark:text-white"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="finished-at"
                        className="block text-xs font-medium text-ink-900/75 dark:text-[#C6C2D9]"
                      >
                        Finished
                      </label>
                      <input
                        id="finished-at"
                        type="date"
                        value={finishedAt}
                        onChange={(e) => setFinishedAt(e.target.value)}
                        className="mt-1 rounded-2xl border border-white/60 bg-white/95 px-3 py-1.5 text-xs font-medium text-ink-900 focus:border-[#4E54C8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/25 dark:border-[#41405C] dark:bg-[#292840] dark:text-white"
                      />
                    </div>

                    {formatReadingDuration(startedAt, finishedAt) && (
                      <span className="inline-flex items-center rounded-full bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-[#4E54C8] shadow-xs dark:bg-[#201F37] dark:text-[#9995F5]">
                        {formatReadingDuration(startedAt, finishedAt)}
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <p className="text-sm font-semibold text-ink-900 dark:text-[#F5F3FF]">Rating</p>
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
                          className="rounded-full p-1 text-[#4E54C8] transition hover:scale-105 dark:text-[#9995F5]"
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
                  <p className="text-sm font-semibold text-ink-900 dark:text-[#F5F3FF]">
                    Collections
                  </p>
                  {allCollections.length === 0 ? (
                    <p className="mt-1.5 text-xs text-ink-900/70 dark:text-[#A5A1BE]">
                      No collections yet. Create one on the{' '}
                      <Link
                        href="/collections"
                        className="font-semibold text-[#4E54C8] underline dark:text-[#9995F5]"
                      >
                        Collections
                      </Link>{' '}
                      page.
                    </p>
                  ) : (
                    <div
                      role="group"
                      aria-label="Book collections"
                      className="mt-2 flex flex-wrap gap-2"
                    >
                      {allCollections.map((col) => {
                        const assigned = bookCollections.some(
                          (c) => c.id === col.id
                        );
                        return (
                          <button
                            key={col.id}
                            type="button"
                            aria-pressed={assigned}
                            disabled={updatingCollections}
                            onClick={() => void handleToggleCollection(col.id)}
                            className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                              assigned
                                ? 'bg-[#4E54C8] text-white shadow-xs dark:bg-[#9995F5] dark:text-[#17172A]'
                                : 'bg-white/90 text-ink-900 hover:bg-white dark:bg-[#201F37] dark:text-[#F5F3FF] dark:hover:bg-[#34324E]'
                            }`}
                          >
                            {assigned ? `✓ ${col.name}` : `+ ${col.name}`}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <p className="text-sm font-semibold text-ink-900 dark:text-[#F5F3FF]">Tags</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {bookTags.map((tag) => (
                      <span
                        key={tag.id}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1 text-xs font-medium text-ink-900 shadow-xs dark:bg-[#201F37] dark:text-[#F5F3FF]"
                      >
                        <span>{tag.name}</span>
                        <button
                          type="button"
                          aria-label={`Remove tag ${tag.name}`}
                          disabled={updatingTags}
                          onClick={() => void handleRemoveTag(tag.id)}
                          className="text-ink-600 transition hover:text-rose-700 dark:text-[#A5A1BE] dark:hover:text-rose-400"
                        >
                          ×
                        </button>
                      </span>
                    ))}

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        aria-label="Add a tag"
                        value={newTagInput}
                        onChange={(e) => setNewTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddTag();
                          }
                        }}
                        placeholder="Add a tag"
                        className="w-32 rounded-full border border-white/60 bg-white/95 px-3 py-1 text-xs text-ink-900 placeholder:text-ink-600/60 focus:border-[#4E54C8] focus:bg-white focus:outline-none dark:border-[#41405C] dark:bg-[#201F37] dark:text-[#F5F3FF] dark:placeholder:text-[#A5A1BE]"
                      />
                      <button
                        type="button"
                        disabled={updatingTags}
                        onClick={() => void handleAddTag()}
                        className="rounded-full bg-[#4E54C8] px-3.5 py-1 text-xs font-medium text-white transition hover:bg-[#3F44B0] disabled:opacity-60 dark:bg-[#9995F5] dark:text-[#17172A] dark:hover:bg-[#A9A5FA]"
                      >
                        Add
                      </button>
                    </div>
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
                          ? 'bg-[#4E54C8] text-white shadow-xs dark:bg-[#9995F5] dark:text-[#17172A]'
                          : 'bg-white/80 text-ink-900 hover:bg-white dark:bg-[#201F37] dark:text-[#F5F3FF] dark:hover:bg-[#34324E]'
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
                          ? 'bg-[#4E54C8] text-white shadow-xs dark:bg-[#9995F5] dark:text-[#17172A]'
                          : 'bg-white/80 text-ink-900 hover:bg-white dark:bg-[#201F37] dark:text-[#F5F3FF] dark:hover:bg-[#34324E]'
                      }`}
                    >
                      <span>Favori Cümlelerim</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs ${
                          activeNotesTab === 'quotes'
                            ? 'bg-white/20 text-white'
                            : 'bg-[#E5E8FA] text-[#4E54C8] dark:bg-[#292840] dark:text-[#9995F5]'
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
                          className="block text-sm font-semibold text-ink-900 dark:text-[#F5F3FF]"
                        >
                          Notes
                        </label>
                        <span className="text-xs font-medium text-ink-900/70 dark:text-[#A5A1BE]">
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
                        className="mt-2 w-full rounded-2xl border border-white/60 bg-white/95 px-4 py-3 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-[#4E54C8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/25 dark:border-[#41405C] dark:bg-[#201F37] dark:text-[#F5F3FF] dark:placeholder:text-[#A5A1BE]"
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
                    className="rounded-2xl bg-white/95 px-4 py-2.5 text-sm font-medium text-[#4E54C8] dark:bg-[#34324E] dark:text-[#9995F5]"
                  >
                    {feedback}
                  </p>
                )}

                {actionError && (
                  <p
                    role="alert"
                    className="rounded-2xl bg-white/95 px-4 py-2.5 text-sm font-medium text-rose-700 dark:bg-[#302B43] dark:text-[#F3B2A6]"
                  >
                    {actionError}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={savingDetails}
                    className="rounded-full bg-[#4E54C8] px-6 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] disabled:opacity-60 dark:bg-[#9995F5] dark:text-[#17172A] dark:hover:bg-[#A9A5FA]"
                  >
                    {savingDetails ? 'Saving...' : 'Save changes'}
                  </button>

                  {!confirmingDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(true)}
                      className="rounded-full bg-white px-5 py-2.5 text-sm font-medium text-ink-900 shadow-xs transition hover:bg-white/90 dark:bg-[#201F37] dark:text-[#F5F3FF] dark:hover:bg-[#34324E]"
                    >
                      Delete book
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 rounded-full bg-white px-4 py-1.5 shadow-xs dark:bg-[#201F37]">
                      <span className="text-xs font-medium text-ink-900 dark:text-[#F5F3FF]">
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
                        className="rounded-full px-3 py-1 text-xs font-medium text-ink-600 hover:bg-periwinkle-50 dark:text-[#C6C2D9] dark:hover:bg-[#34324E]"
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
