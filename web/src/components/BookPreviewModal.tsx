'use client';

import { useEffect, useState } from 'react';
import { BookCover } from '@/components/BookCard';
import { booksApi, type GoogleBookResult } from '@/lib/api';

interface BookPreviewModalProps {
  book: GoogleBookResult;
  adding: boolean;
  error: string | null;
  onClose: () => void;
  onAddToShelf: (book: GoogleBookResult, description: string | null) => void;
}

/**
 * Preview modal for search results showing cover, metadata, Open Library summary, and Add to shelf CTA.
 */
export function BookPreviewModal({
  book,
  adding,
  error,
  onClose,
  onAddToShelf,
}: BookPreviewModalProps) {
  const [description, setDescription] = useState<string | null>(
    book.description
  );
  const [loadingSummary, setLoadingSummary] = useState<boolean>(
    book.google_id.startsWith('/works/')
  );

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!book.google_id.startsWith('/works/')) {
      setLoadingSummary(false);
      return;
    }

    let active = true;
    setLoadingSummary(true);

    async function loadSummary() {
      try {
        const res = await booksApi.searchDetails(book.google_id);
        if (!active) return;
        if (res.description) {
          setDescription(res.description);
        }
      } catch {
        // Keep any existing snippet or show fallback message cleanly
      } finally {
        if (active) {
          setLoadingSummary(false);
        }
      }
    }

    void loadSummary();

    return () => {
      active = false;
    };
  }, [book.google_id]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/40 px-4 py-6 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="book-preview-title"
        className="relative grid w-full max-w-3xl overflow-hidden rounded-3xl bg-white shadow-xl md:grid-cols-[260px_1fr] dark:border dark:border-[#41405C] dark:bg-[#201F37]"
      >
        <button
          type="button"
          aria-label="Close preview"
          onClick={onClose}
          className="absolute top-4 right-4 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-ink-600 shadow-xs transition hover:bg-white hover:text-ink-900 dark:bg-[#292840] dark:text-[#C6C2D9] dark:hover:bg-[#34324E] dark:hover:text-[#F5F3FF]"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="h-4 w-4"
            aria-hidden="true"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>

        {/* Left cover panel */}
        <div className="relative flex items-center justify-center overflow-hidden bg-[#E5E8FA] p-8 dark:bg-[#292840]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-14 -left-14 h-40 w-40 rounded-full bg-[#98A2EA]/75 dark:bg-[#9995F5] dark:text-[#17172A]/20"
          />
          <div className="relative z-10 w-40 sm:w-44">
            <BookCover
              coverUrl={book.cover_url}
              title={book.title}
              className="aspect-[2/3] w-full rounded-2xl shadow-xl"
            />
          </div>
        </div>

        {/* Right details panel */}
        <div className="flex max-h-[80vh] flex-col justify-between bg-[#FDEAE4] p-7 sm:p-8 dark:bg-[#201F37]">
          <div className="overflow-y-auto pr-2">
            <h2
              id="book-preview-title"
              className="pr-8 text-2xl font-semibold tracking-tight text-ink-900 dark:text-[#F5F3FF]"
            >
              {book.title}
            </h2>
            <p className="mt-1 text-sm font-medium text-ink-900/75 dark:text-[#C6C2D9]">
              {book.author ?? 'Unknown author'}
            </p>
            {book.year !== null && (
              <p className="mt-1 text-xs font-medium text-ink-600 dark:text-[#A5A1BE]">
                Published {book.year}
              </p>
            )}

            <div className="mt-6">
              <h3 className="text-sm font-semibold text-ink-900 dark:text-[#F5F3FF]">
                About this book
              </h3>
              {loadingSummary && !description ? (
                <p className="mt-2 text-sm text-ink-600 dark:text-[#A5A1BE]">Loading summary...</p>
              ) : description ? (
                <p className="mt-2 text-sm leading-relaxed text-ink-900/80 whitespace-pre-line dark:text-[#C6C2D9]">
                  {description}
                </p>
              ) : (
                <p className="mt-2 text-sm italic text-ink-600 dark:text-[#A5A1BE]">
                  No summary available for this book.
                </p>
              )}
            </div>

            {error && (
              <p
                role="alert"
                className="mt-4 rounded-2xl bg-white/95 px-4 py-2.5 text-sm font-medium text-rose-700 dark:bg-[#302B43] dark:text-[#F3B2A6]"
              >
                {error}
              </p>
            )}
          </div>

          <div className="mt-6 flex items-center gap-3 border-t border-peach-200/70 pt-5 dark:border-[#41405C]">
            {book.alreadyOnShelf ? (
              <button
                type="button"
                disabled
                className="rounded-full bg-white/80 px-6 py-2.5 text-sm font-medium text-ink-600 opacity-80 dark:bg-[#292840] dark:text-[#A5A1BE]"
              >
                On your shelf
              </button>
            ) : (
              <button
                type="button"
                disabled={adding}
                onClick={() => onAddToShelf(book, description)}
                className="rounded-full bg-[#4E54C8] px-6 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] disabled:opacity-60 dark:bg-[#9995F5] dark:text-[#17172A] dark:hover:bg-[#A9A5FA]"
              >
                {adding ? 'Adding...' : 'Add to shelf'}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="rounded-full bg-white px-5 py-2.5 text-sm font-medium text-ink-900 shadow-xs transition hover:bg-white/90 dark:bg-[#292840] dark:text-[#F5F3FF] dark:hover:bg-[#34324E]"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
