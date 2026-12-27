'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { BookCover } from '@/components/BookCard';
import { BookPreviewModal } from '@/components/BookPreviewModal';
import { PageShell } from '@/components/PageShell';
import {
  ApiError,
  booksApi,
  type GoogleBookResult,
  type PublicUser,
} from '@/lib/api';

type AddBookTab = 'search' | 'manual';

function AddBookContent({ user }: { user: PublicUser }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AddBookTab>('search');

  // Google Books search state
  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState<GoogleBookResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [addingGoogleId, setAddingGoogleId] = useState<string | null>(null);
  const [previewBook, setPreviewBook] = useState<GoogleBookResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const searchRequestIdRef = useRef(0);

  // Manual form state
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [year, setYear] = useState('');
  const [pageCount, setPageCount] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [description, setDescription] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [submittingManual, setSubmittingManual] = useState(false);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length === 0) {
      searchRequestIdRef.current += 1;
      setResults([]);
      setSearching(false);
      setHasSearched(false);
      setSearchError(null);
      return;
    }

    const requestId = ++searchRequestIdRef.current;
    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const res = await booksApi.searchGoogle(trimmed);
        if (requestId !== searchRequestIdRef.current) return;
        setResults(res.books);
        setHasSearched(true);
      } catch (err) {
        if (requestId !== searchRequestIdRef.current) return;
        setResults([]);
        setHasSearched(true);
        setSearchError(
          err instanceof ApiError
            ? err.message
            : 'Unable to search Google Books right now.'
        );
      } finally {
        if (requestId === searchRequestIdRef.current) {
          setSearching(false);
        }
      }
    }, 400);

    return () => {
      clearTimeout(timer);
    };
  }, [searchQuery]);

  async function handleAddGoogleBook(item: GoogleBookResult) {
    setAddingGoogleId(item.google_id);
    setSearchError(null);
    try {
      const created = await booksApi.create({
        google_id: item.google_id,
        title: item.title,
        author: item.author,
        description: item.description,
        cover_url: item.cover_url,
        year: item.year,
        status: 'Want to read',
      });
      router.push(`/books/${created.book.id}`);
    } catch (err) {
      setSearchError(
        err instanceof ApiError
          ? err.message
          : 'Could not add this book to your shelf.'
      );
      setAddingGoogleId(null);
    }
  }

  async function handleAddFromPreview(
    item: GoogleBookResult,
    resolvedDescription: string | null
  ) {
    setAddingGoogleId(item.google_id);
    setPreviewError(null);
    try {
      await booksApi.create({
        google_id: item.google_id,
        title: item.title,
        author: item.author,
        description: resolvedDescription ?? item.description,
        cover_url: item.cover_url,
        year: item.year,
        status: 'Want to read',
      });
      setResults((prev) =>
        prev.map((entry) =>
          entry.google_id === item.google_id
            ? {
                ...entry,
                alreadyOnShelf: true,
                description: resolvedDescription ?? entry.description,
              }
            : entry
        )
      );
      setPreviewBook(null);
    } catch (err) {
      setPreviewError(
        err instanceof ApiError
          ? err.message
          : 'Could not add this book to your shelf.'
      );
    } finally {
      setAddingGoogleId(null);
    }
  }

  async function handleManualSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setManualError(null);

    const trimmedTitle = title.trim();
    if (trimmedTitle.length === 0) {
      setManualError('Title is required.');
      return;
    }

    let parsedYear: number | null = null;
    const trimmedYear = year.trim();
    if (trimmedYear.length > 0) {
      if (!/^\d+$/.test(trimmedYear)) {
        setManualError('Year must be a valid integer.');
        return;
      }
      const numericYear = Number(trimmedYear);
      if (numericYear < 0 || numericYear > 9999) {
        setManualError('Year must be between 0 and 9999.');
        return;
      }
      parsedYear = numericYear;
    }

    let parsedPageCount: number | null = null;
    const trimmedPageCount = pageCount.trim();
    if (trimmedPageCount.length > 0) {
      if (!/^\d+$/.test(trimmedPageCount) || Number(trimmedPageCount) < 1) {
        setManualError('Page count must be a positive integer.');
        return;
      }
      parsedPageCount = Number(trimmedPageCount);
    }

    if (coverFile && coverFile.size > 2 * 1024 * 1024) {
      setManualError('Cover image must be 2 MB or smaller.');
      return;
    }

    setSubmittingManual(true);
    try {
      const created = await booksApi.create({
        title: trimmedTitle,
        author: author.trim() || null,
        year: parsedYear,
        page_count: parsedPageCount,
        cover_url: coverUrl.trim() || null,
        description: description.trim() || null,
        status: 'Want to read',
      });
      if (coverFile) {
        await booksApi.uploadCover(created.book.id, coverFile);
      }
      router.push(`/books/${created.book.id}`);
    } catch (err) {
      setManualError(
        err instanceof ApiError
          ? err.message
          : 'Could not save this book. Please try again.'
      );
      setSubmittingManual(false);
    }
  }

  return (
    <PageShell user={user}>
      <div className="mx-auto max-w-4xl">
        <Link
          href="/"
          className="inline-flex items-center text-sm font-medium text-[#4E54C8] hover:text-[#3F44B0] dark:text-[#9995F5] dark:hover:text-[#D6B8F4]"
        >
          ← Back to dashboard
        </Link>

        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-ink-900 sm:text-3xl dark:text-[#F5F3FF]">
          Add a book
        </h1>
        <p className="mt-1 text-sm text-ink-600 dark:text-[#A5A1BE]">
          Search books or enter details manually. Have a CSV from Goodreads?{' '}
          <Link
            href="/settings"
            className="font-semibold text-[#4E54C8] underline hover:text-[#3F44B0] dark:text-[#9995F5] dark:hover:text-[#D6B8F4]"
          >
            Import it in settings.
          </Link>
        </p>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Add book methods"
          className="mt-6 inline-flex rounded-full border border-periwinkle-200 bg-periwinkle-50/70 p-1 dark:border-[#41405C] dark:bg-[#292840]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'search'}
            onClick={() => setActiveTab('search')}
            className={`rounded-full px-5 py-2 text-sm font-medium transition ${
              activeTab === 'search'
                ? 'bg-periwinkle-500 text-white shadow-xs dark:bg-[#9995F5] dark:text-[#17172A]'
                : 'text-ink-600 hover:text-ink-900 dark:text-[#C6C2D9] dark:hover:text-[#F5F3FF]'
            }`}
          >
            Search Google Books
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'manual'}
            onClick={() => setActiveTab('manual')}
            className={`rounded-full px-5 py-2 text-sm font-medium transition ${
              activeTab === 'manual'
                ? 'bg-periwinkle-500 text-white shadow-xs dark:bg-[#9995F5] dark:text-[#17172A]'
                : 'text-ink-600 hover:text-ink-900 dark:text-[#C6C2D9] dark:hover:text-[#F5F3FF]'
            }`}
          >
            Add by hand
          </button>
        </div>

        {activeTab === 'search' && (
          <section
            role="tabpanel"
            aria-label="Search Google Books"
            className="mt-6 rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs sm:p-8 dark:border-[#41405C] dark:bg-[#292840]"
          >
            <label
              htmlFor="google-search"
              className="block text-sm font-medium text-ink-900 dark:text-[#F5F3FF]"
            >
              Find a book
            </label>
            <input
              id="google-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by title, author, or ISBN..."
              className="mt-2 w-full rounded-2xl border border-periwinkle-200 bg-periwinkle-50/40 px-4 py-3 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-periwinkle-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-periwinkle-200 dark:border-[#41405C] dark:bg-[#201F37] dark:text-[#F5F3FF] dark:placeholder:text-[#A5A1BE] dark:focus:border-[#9995F5]"
            />

            {searching && (
              <p className="mt-5 text-sm text-ink-600 dark:text-[#A5A1BE]">Searching Google Books...</p>
            )}

            {searchError && (
              <p
                role="alert"
                className="mt-5 rounded-2xl border border-peach-200 bg-peach-50 px-4 py-3 text-sm font-medium text-ink-900 dark:border-[#41405C] dark:bg-[#302B43] dark:text-[#F3B2A6]"
              >
                {searchError}
              </p>
            )}

            {!searching && !searchError && hasSearched && results.length === 0 && (
              <p className="mt-5 text-sm text-ink-600 dark:text-[#A5A1BE]">
                No matching books found. Try another search or switch to Add by hand.
              </p>
            )}

            {results.length > 0 && (
              <ul className="mt-6 space-y-4">
                {results.map((item) => (
                  <li
                    key={item.google_id}
                    onClick={() => {
                      setPreviewError(null);
                      setPreviewBook(item);
                    }}
                    className="flex cursor-pointer flex-col gap-4 rounded-3xl border border-periwinkle-100 bg-periwinkle-50/30 p-4 transition hover:border-periwinkle-200 hover:bg-[#E5E8FA]/45 sm:flex-row sm:items-center sm:justify-between dark:border-[#41405C] dark:bg-[#201F37] dark:hover:border-slate-600 dark:hover:bg-[#34324E]"
                  >
                    <div className="flex items-start gap-4">
                      <BookCover
                        coverUrl={item.cover_url}
                        title={item.title}
                        className="h-28 w-20 shrink-0"
                      />
                      <div>
                        <h2 className="text-base font-semibold text-ink-900 dark:text-[#F5F3FF]">
                          {item.title}
                        </h2>
                        <p className="mt-0.5 text-sm text-ink-600 dark:text-[#A5A1BE]">
                          {item.author ?? 'Unknown author'}
                        </p>
                        {item.year !== null && (
                          <p className="mt-1 text-xs font-medium text-ink-600 dark:text-[#A5A1BE]">
                            {item.year}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0">
                      {item.alreadyOnShelf ? (
                        <button
                          type="button"
                          disabled
                          onClick={(e) => e.stopPropagation()}
                          className="rounded-full border border-peach-200 bg-peach-100 px-5 py-2 text-sm font-medium text-ink-600 opacity-80 dark:border-[#41405C] dark:bg-[#292840] dark:text-[#A5A1BE]"
                        >
                          On your shelf
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={addingGoogleId === item.google_id}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleAddGoogleBook(item);
                          }}
                          className="rounded-full bg-periwinkle-500 px-5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-periwinkle-600 disabled:opacity-60 dark:bg-[#9995F5] dark:text-[#17172A] dark:hover:bg-[#A9A5FA]"
                        >
                          {addingGoogleId === item.google_id
                            ? 'Adding...'
                            : 'Add to shelf'}
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {activeTab === 'manual' && (
          <section
            role="tabpanel"
            aria-label="Add by hand"
            className="mt-6 rounded-3xl border border-periwinkle-100 bg-white p-6 shadow-xs sm:p-8 dark:border-[#41405C] dark:bg-[#292840]"
          >
            <form onSubmit={handleManualSubmit} noValidate className="space-y-5">
              <div>
                <label
                  htmlFor="title"
                  className="block text-sm font-medium text-ink-900 dark:text-[#F5F3FF]"
                >
                  Title <span className="text-periwinkle-500 dark:text-[#9995F5]">*</span>
                </label>
                <input
                  id="title"
                  name="title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Book title"
                  className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-periwinkle-50/40 px-4 py-3 text-sm text-ink-900 focus:border-periwinkle-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-periwinkle-200 dark:border-[#41405C] dark:bg-[#201F37] dark:text-[#F5F3FF] dark:placeholder:text-[#A5A1BE] dark:focus:border-[#9995F5]"
                />
              </div>

              <div className="grid gap-5 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="author"
                    className="block text-sm font-medium text-ink-900 dark:text-[#F5F3FF]"
                  >
                    Author
                  </label>
                  <input
                    id="author"
                    name="author"
                    type="text"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder="Author name"
                    className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-periwinkle-50/40 px-4 py-3 text-sm text-ink-900 focus:border-periwinkle-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-periwinkle-200 dark:border-[#41405C] dark:bg-[#201F37] dark:text-[#F5F3FF] dark:placeholder:text-[#A5A1BE] dark:focus:border-[#9995F5]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="year"
                    className="block text-sm font-medium text-ink-900 dark:text-[#F5F3FF]"
                  >
                    Year
                  </label>
                  <input
                    id="year"
                    name="year"
                    type="text"
                    inputMode="numeric"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    placeholder="2024"
                    className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-periwinkle-50/40 px-4 py-3 text-sm text-ink-900 focus:border-periwinkle-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-periwinkle-200 dark:border-[#41405C] dark:bg-[#201F37] dark:text-[#F5F3FF] dark:placeholder:text-[#A5A1BE] dark:focus:border-[#9995F5]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="page_count"
                    className="block text-sm font-medium text-ink-900 dark:text-[#F5F3FF]"
                  >
                    Page count
                  </label>
                  <input
                    id="page_count"
                    name="page_count"
                    type="text"
                    inputMode="numeric"
                    value={pageCount}
                    onChange={(e) => setPageCount(e.target.value)}
                    placeholder="e.g. 320"
                    className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-periwinkle-50/40 px-4 py-3 text-sm text-ink-900 focus:border-periwinkle-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-periwinkle-200 dark:border-[#41405C] dark:bg-[#201F37] dark:text-[#F5F3FF] dark:placeholder:text-[#A5A1BE] dark:focus:border-[#9995F5]"
                  />
                </div>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="cover_url"
                    className="block text-sm font-medium text-ink-900 dark:text-[#F5F3FF]"
                  >
                    Cover URL
                  </label>
                  <input
                    id="cover_url"
                    name="cover_url"
                    type="url"
                    value={coverUrl}
                    onChange={(e) => setCoverUrl(e.target.value)}
                    placeholder="https://example.com/cover.jpg"
                    className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-periwinkle-50/40 px-4 py-3 text-sm text-ink-900 focus:border-periwinkle-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-periwinkle-200 dark:border-[#41405C] dark:bg-[#201F37] dark:text-[#F5F3FF] dark:placeholder:text-[#A5A1BE] dark:focus:border-[#9995F5]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cover_file"
                    className="block text-sm font-medium text-ink-900 dark:text-[#F5F3FF]"
                  >
                    Or upload cover image (JPEG, PNG, WebP · max 2 MB)
                  </label>
                  <input
                    id="cover_file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)}
                    className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-periwinkle-50/40 px-3 py-2.5 text-xs text-ink-900 file:mr-3 file:rounded-full file:border-0 file:bg-[#4E54C8] file:px-3.5 file:py-1 file:text-xs file:font-medium file:text-white dark:border-[#41405C] dark:bg-[#201F37] dark:text-[#F5F3FF] dark:file:bg-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="description"
                  className="block text-sm font-medium text-ink-900 dark:text-[#F5F3FF]"
                >
                  Description
                </label>
                <textarea
                  id="description"
                  name="description"
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short summary or edition notes..."
                  className="mt-1.5 w-full rounded-2xl border border-periwinkle-200 bg-periwinkle-50/40 px-4 py-3 text-sm text-ink-900 focus:border-periwinkle-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-periwinkle-200 dark:border-[#41405C] dark:bg-[#201F37] dark:text-[#F5F3FF] dark:placeholder:text-[#A5A1BE] dark:focus:border-[#9995F5]"
                />
              </div>

              {manualError && (
                <p
                  role="alert"
                  className="rounded-2xl border border-peach-200 bg-peach-50 px-4 py-3 text-sm font-medium text-ink-900 dark:border-[#41405C] dark:bg-[#302B43] dark:text-[#F3B2A6]"
                >
                  {manualError}
                </p>
              )}

              <button
                type="submit"
                disabled={submittingManual}
                className="rounded-full bg-periwinkle-500 px-6 py-3 text-sm font-medium text-white shadow-xs transition hover:bg-periwinkle-600 disabled:opacity-60 dark:bg-[#9995F5] dark:text-[#17172A] dark:hover:bg-[#A9A5FA]"
              >
                {submittingManual ? 'Saving...' : 'Add book'}
              </button>
            </form>
          </section>
        )}

        {previewBook && (
          <BookPreviewModal
            book={previewBook}
            adding={addingGoogleId === previewBook.google_id}
            error={previewError}
            onClose={() => {
              setPreviewBook(null);
              setPreviewError(null);
            }}
            onAddToShelf={(book, resolvedDescription) =>
              void handleAddFromPreview(book, resolvedDescription)
            }
          />
        )}
      </div>
    </PageShell>
  );
}

export default function NewBookPage() {
  return (
    <AuthGuard mode="protected">
      {(user) => <AddBookContent user={user} />}
    </AuthGuard>
  );
}
