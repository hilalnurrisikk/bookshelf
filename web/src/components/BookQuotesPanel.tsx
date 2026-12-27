'use client';

import { useState } from 'react';
import { ApiError, booksApi, type BookQuote } from '@/lib/api';

interface BookQuotesPanelProps {
  bookId: number;
  quotes: BookQuote[];
  onQuotesChange: (nextQuotes: BookQuote[]) => void;
}

const MAX_QUOTE_LENGTH = 1000;

/**
 * Interactive tab panel for adding, viewing, and deleting favorite book quotes.
 */
export function BookQuotesPanel({
  bookId,
  quotes,
  onQuotesChange,
}: BookQuotesPanelProps) {
  const [content, setContent] = useState('');
  const [pageNumber, setPageNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleAddQuote() {
    setError(null);
    const trimmed = content.trim();
    if (trimmed.length === 0) {
      setError('Lütfen bir alıntı metni girin.');
      return;
    }

    let parsedPage: number | null = null;
    const trimmedPage = pageNumber.trim();
    if (trimmedPage.length > 0) {
      if (!/^\d+$/.test(trimmedPage) || Number(trimmedPage) < 1) {
        setError('Sayfa numarası pozitif bir tam sayı olmalıdır.');
        return;
      }
      parsedPage = Number(trimmedPage);
    }

    setSubmitting(true);
    try {
      const res = await booksApi.addQuote(bookId, {
        content: trimmed,
        page_number: parsedPage,
      });
      onQuotesChange([res.quote, ...quotes]);
      setContent('');
      setPageNumber('');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Alıntı eklenirken bir hata oluştu.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteQuote(quoteId: number) {
    setError(null);
    setDeletingId(quoteId);
    try {
      await booksApi.deleteQuote(bookId, quoteId);
      onQuotesChange(quotes.filter((q) => q.id !== quoteId));
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Alıntı silinirken bir hata oluştu.'
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div role="tabpanel" aria-label="Favori Cümlelerim" className="space-y-4">
      <div className="space-y-3 rounded-2xl bg-white/80 p-4 dark:bg-[#201F37]">
        <div>
          <label
            htmlFor="quote-content"
            className="block text-xs font-semibold text-ink-900 dark:text-[#F5F3FF]"
          >
            Alıntı metni
          </label>
          <textarea
            id="quote-content"
            rows={3}
            maxLength={MAX_QUOTE_LENGTH}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Kitaptan aklında kalan bir cümle..."
            className="mt-1.5 w-full rounded-2xl border border-periwinkle-100 bg-white px-3.5 py-2.5 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-[#4E54C8] focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/20 dark:border-[#41405C] dark:bg-[#292840] dark:text-[#F5F3FF] dark:placeholder:text-[#A5A1BE]"
          />
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="w-28">
            <label
              htmlFor="quote-page"
              className="block text-xs font-medium text-ink-600 dark:text-[#A5A1BE]"
            >
              Sayfa
            </label>
            <input
              id="quote-page"
              type="number"
              min={1}
              value={pageNumber}
              onChange={(e) => setPageNumber(e.target.value)}
              placeholder="Örn. 42"
              className="mt-1 w-full rounded-2xl border border-periwinkle-100 bg-white px-3 py-1.5 text-xs text-ink-900 placeholder:text-ink-600/60 focus:border-[#4E54C8] focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/20 dark:border-[#41405C] dark:bg-[#292840] dark:text-[#F5F3FF] dark:placeholder:text-[#A5A1BE]"
            />
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleAddQuote()}
            className="rounded-full bg-[#4E54C8] px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#3F44B0] disabled:opacity-60 dark:bg-[#9995F5] dark:text-[#17172A] dark:hover:bg-[#A9A5FA]"
          >
            {submitting ? 'Ekleniyor...' : 'Ekle'}
          </button>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[#FDEAE4] px-3.5 py-2 text-xs font-medium text-rose-700 dark:bg-[#302B43] dark:text-[#F3B2A6]"
          >
            {error}
          </p>
        )}
      </div>

      {quotes.length === 0 ? (
        <p className="rounded-2xl bg-white/75 px-4 py-6 text-center text-sm italic text-ink-600 dark:bg-[#201F37] dark:text-[#A5A1BE]">
          Henüz favori cümle eklemedin.
        </p>
      ) : (
        <ul className="space-y-3">
          {quotes.map((quote) => (
            <li
              key={quote.id}
              className="relative rounded-2xl border-l-4 border-[#4E54C8] bg-white/95 p-4 pr-10 shadow-xs dark:border-indigo-400 dark:bg-[#201F37]"
            >
              <button
                type="button"
                aria-label="Alıntıyı sil"
                disabled={deletingId === quote.id}
                onClick={() => void handleDeleteQuote(quote.id)}
                className="absolute top-3 right-3 flex h-7 w-7 items-center justify-center rounded-full text-ink-600 transition hover:bg-[#FDEAE4] hover:text-rose-700 disabled:opacity-50 dark:text-[#A5A1BE] dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>

              <p className="text-sm leading-relaxed text-ink-900 dark:text-[#F5F3FF]">
                “{quote.content}”
              </p>

              {quote.page_number !== null && (
                <span className="mt-2.5 inline-block rounded-full bg-[#E5E8FA] px-2.5 py-0.5 text-xs font-medium text-[#4E54C8] dark:bg-[#34324E] dark:text-[#9995F5]">
                  sf. {quote.page_number}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
