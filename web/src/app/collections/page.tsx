'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { AuthGuard } from '@/components/AuthGuard';
import { BookCard } from '@/components/BookCard';
import { PageShell } from '@/components/PageShell';
import {
  ApiError,
  booksApi,
  collectionsApi,
  tagsApi,
  type Book,
  type CollectionSummary,
  type PublicUser,
  type TagSummary,
} from '@/lib/api';

function CoverStack({ coverUrls, name }: { coverUrls: string[]; name: string }) {
  if (coverUrls.length === 0) {
    return (
      <div className="flex h-24 items-center">
        <div className="flex h-24 w-16 items-center justify-center rounded-xl bg-gradient-to-br from-[#E5E8FA] to-[#FDEAE4] text-[#4E54C8]/60 shadow-xs dark:from-white/[0.08] dark:to-white/[0.04] dark:text-indigo-200/70 dark:ring-1 dark:ring-white/10">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className="h-6 w-6"
            aria-hidden="true"
          >
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
          </svg>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-24 items-center">
      {coverUrls.slice(0, 3).map((url, idx) => (
        <div
          key={`${url}-${idx}`}
          className={`h-24 w-16 overflow-hidden rounded-xl border-2 border-white bg-[#E5E8FA] shadow-md dark:border-[#0F1020] dark:bg-white/[0.06] dark:ring-1 dark:ring-white/10 ${
            idx > 0 ? '-ml-5' : ''
          }`}
          style={{ zIndex: 3 - idx }}
        >
          <img
            src={url}
            alt={`${name} cover ${idx + 1}`}
            className="h-full w-full object-cover"
          />
        </div>
      ))}
    </div>
  );
}

function CollectionsContent({ user }: { user: PublicUser }) {
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [tags, setTags] = useState<TagSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [collectionBooks, setCollectionBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingBooks, setLoadingBooks] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create collection state
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  // Rename / Delete state
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [savingRename, setSavingRename] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Tag selection state
  const [selectedTag, setSelectedTag] = useState<TagSummary | null>(null);
  const [tagBooks, setTagBooks] = useState<Book[]>([]);
  const [loadingTagBooks, setLoadingTagBooks] = useState(false);

  const selectedCollection =
    collections.find((c) => c.id === selectedId) ?? null;

  useEffect(() => {
    let active = true;

    async function loadInitial() {
      setLoading(true);
      setError(null);
      try {
        const [colsRes, tagsRes] = await Promise.all([
          collectionsApi.list(),
          tagsApi.list(),
        ]);
        if (!active) return;
        setCollections(colsRes.collections);
        setTags(tagsRes.tags);
        if (colsRes.collections.length > 0) {
          setSelectedId(colsRes.collections[0].id);
        }
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load your collections.'
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadInitial();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (selectedId === null) {
      setCollectionBooks([]);
      return;
    }

    let active = true;
    setLoadingBooks(true);
    setRenaming(false);
    setConfirmDelete(false);

    async function loadBooksForCollection() {
      try {
        const res = await booksApi.list({
          collection_id: selectedId!,
          page: 1,
          limit: 100,
        });
        if (!active) return;
        setCollectionBooks(res.books);
      } catch {
        if (!active) return;
        setCollectionBooks([]);
      } finally {
        if (active) {
          setLoadingBooks(false);
        }
      }
    }

    void loadBooksForCollection();

    return () => {
      active = false;
    };
  }, [selectedId]);

  useEffect(() => {
    if (!selectedTag) {
      setTagBooks([]);
      return;
    }

    let active = true;
    setLoadingTagBooks(true);

    async function loadBooksForTag() {
      try {
        const res = await booksApi.list({
          tag_id: selectedTag!.id,
          page: 1,
          limit: 100,
        });
        if (!active) return;
        setTagBooks(res.books);
      } catch {
        if (!active) return;
        setTagBooks([]);
      } finally {
        if (active) {
          setLoadingTagBooks(false);
        }
      }
    }

    void loadBooksForTag();

    return () => {
      active = false;
    };
  }, [selectedTag]);

  async function handleCreateCollection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const trimmed = newName.trim();
    if (trimmed.length === 0) {
      setError('Collection name is required.');
      return;
    }

    setSavingNew(true);
    try {
      const res = await collectionsApi.create(trimmed);
      setCollections((prev) => [res.collection, ...prev]);
      setSelectedId(res.collection.id);
      setNewName('');
      setCreating(false);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not create collection.'
      );
    } finally {
      setSavingNew(false);
    }
  }

  async function handleRenameSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCollection) return;
    setError(null);
    const trimmed = renameValue.trim();
    if (trimmed.length === 0) {
      setError('Collection name is required.');
      return;
    }

    setSavingRename(true);
    try {
      const res = await collectionsApi.rename(selectedCollection.id, trimmed);
      setCollections((prev) =>
        prev.map((c) => (c.id === res.collection.id ? res.collection : c))
      );
      setRenaming(false);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not rename collection.'
      );
    } finally {
      setSavingRename(false);
    }
  }

  async function handleConfirmDelete() {
    if (!selectedCollection) return;
    setError(null);
    setDeleting(true);
    try {
      await collectionsApi.remove(selectedCollection.id);
      const remaining = collections.filter(
        (c) => c.id !== selectedCollection.id
      );
      setCollections(remaining);
      setSelectedId(remaining[0]?.id ?? null);
      setConfirmDelete(false);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not delete collection.'
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <PageShell user={user}>
      <div className="space-y-10">
        {/* Top Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-ink-900 sm:text-4xl dark:text-slate-100">
              Your collections
            </h1>
            <div className="mt-2.5 h-1 w-14 rounded-full bg-[#4E54C8] dark:bg-indigo-400" />
          </div>

          <button
            type="button"
            onClick={() => {
              setCreating((prev) => !prev);
              setError(null);
            }}
            className="rounded-full bg-[#4E54C8] px-5 py-2.5 text-sm font-medium text-white shadow-xs transition hover:bg-[#3F44B0] dark:bg-gradient-to-r dark:from-indigo-100 dark:to-purple-100 dark:text-[#0F1020] dark:hover:opacity-90"
          >
            + New collection
          </button>
        </div>

        {/* Create new collection inline form */}
        {creating && (
          <form
            onSubmit={handleCreateCollection}
            className="flex flex-wrap items-center gap-3 rounded-3xl bg-[#E5E8FA]/60 p-5 dark:border dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md"
          >
            <input
              type="text"
              aria-label="New collection name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Favourites, Summer 2026..."
              className="min-w-[220px] flex-1 rounded-full border border-periwinkle-200 bg-white px-4 py-2 text-sm text-ink-900 placeholder:text-ink-600/60 focus:border-[#4E54C8] focus:outline-none focus:ring-2 focus:ring-[#4E54C8]/20 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-white dark:placeholder:text-white/40 dark:focus:border-indigo-300/60"
            />
            <button
              type="submit"
              disabled={savingNew}
              className="rounded-full bg-[#4E54C8] px-5 py-2 text-sm font-medium text-white hover:bg-[#3F44B0] disabled:opacity-60 dark:bg-gradient-to-r dark:from-indigo-100 dark:to-purple-100 dark:text-[#0F1020]"
            >
              {savingNew ? 'Creating...' : 'Create'}
            </button>
            <button
              type="button"
              onClick={() => {
                setCreating(false);
                setNewName('');
              }}
              className="rounded-full bg-white px-4 py-2 text-sm font-medium text-ink-600 hover:bg-periwinkle-50 dark:border dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-white/80 dark:hover:bg-white/[0.12]"
            >
              Cancel
            </button>
          </form>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-2xl bg-[#FDEAE4] px-4 py-3 text-sm font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
          >
            {error}
          </p>
        )}

        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-44 animate-pulse rounded-3xl bg-[#E5E8FA]/50 dark:bg-white/[0.05]"
              />
            ))}
          </div>
        ) : collections.length === 0 ? (
          <div className="rounded-3xl bg-[#E5E8FA]/35 p-10 text-center dark:border dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md">
            <p className="text-base font-semibold text-ink-900 dark:text-white">
              No collections yet
            </p>
            <p className="mt-1 text-sm text-ink-600 dark:text-white/60">
              Group your books into custom shelves like Favourites or Summer 2026.
            </p>
          </div>
        ) : (
          <>
            {/* Collection cards */}
            <section
              aria-label="Collection list"
              className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
            >
              {collections.map((col) => {
                const isSelected = col.id === selectedId;
                return (
                  <button
                    key={col.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedId(col.id)}
                    className={`flex flex-col items-start rounded-3xl p-5 text-left transition ${
                      isSelected
                        ? 'border-2 border-[#4E54C8] bg-[#E5E8FA]/50 shadow-sm dark:border-indigo-300/70 dark:bg-white/[0.10] dark:backdrop-blur-md'
                        : 'border border-periwinkle-100 bg-[#E5E8FA]/20 hover:bg-[#E5E8FA]/40 dark:border-white/[0.12] dark:bg-white/[0.05] dark:backdrop-blur-md dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    <CoverStack coverUrls={col.cover_urls} name={col.name} />
                    <h2 className="mt-4 text-base font-semibold text-ink-900 dark:text-slate-100">
                      {col.name}
                    </h2>
                    <p className="mt-0.5 text-xs font-medium text-ink-600 dark:text-slate-400">
                      {col.book_count} {col.book_count === 1 ? 'book' : 'books'}
                    </p>
                  </button>
                );
              })}
            </section>

            {/* Selected collection books & actions */}
            {selectedCollection && (
              <section
                aria-labelledby="selected-collection-heading"
                className="rounded-3xl border border-periwinkle-100 bg-periwinkle-50/20 p-6 sm:p-8 dark:border-white/[0.12] dark:bg-white/[0.04] dark:backdrop-blur-md"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  {renaming ? (
                    <form
                      onSubmit={handleRenameSubmit}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <input
                        type="text"
                        aria-label="Rename collection"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        className="rounded-full border border-periwinkle-200 bg-white px-4 py-1.5 text-sm text-ink-900 focus:border-[#4E54C8] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="submit"
                        disabled={savingRename}
                        className="rounded-full bg-[#4E54C8] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#3F44B0] disabled:opacity-60 dark:bg-indigo-500"
                      >
                        {savingRename ? 'Saving...' : 'Save'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenaming(false)}
                        className="rounded-full bg-white px-3.5 py-1.5 text-xs font-medium text-ink-600 dark:bg-slate-700 dark:text-slate-200"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <h2
                      id="selected-collection-heading"
                      className="text-xl font-semibold text-ink-900 dark:text-slate-100"
                    >
                      {selectedCollection.name}
                    </h2>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    {!renaming && (
                      <button
                        type="button"
                        onClick={() => {
                          setRenameValue(selectedCollection.name);
                          setRenaming(true);
                          setConfirmDelete(false);
                        }}
                        className="rounded-full bg-[#E5E8FA] px-4 py-1.5 text-xs font-medium text-[#4E54C8] transition hover:bg-[#D5DAF8] dark:border dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-white/90 dark:hover:bg-white/[0.12]"
                      >
                        Rename
                      </button>
                    )}

                    {!confirmDelete ? (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDelete(true);
                          setRenaming(false);
                        }}
                        className="rounded-full bg-[#FDEAE4] px-4 py-1.5 text-xs font-medium text-ink-900 transition hover:bg-[#F7B5A5]/70 dark:bg-rose-950/60 dark:text-rose-200 dark:hover:bg-rose-900/60"
                      >
                        Delete collection
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 rounded-full bg-white px-3.5 py-1.5 shadow-xs dark:bg-slate-900">
                        <span className="text-xs font-medium text-ink-900 dark:text-slate-200">
                          Delete collection? Books stay on your shelf.
                        </span>
                        <button
                          type="button"
                          disabled={deleting}
                          onClick={() => void handleConfirmDelete()}
                          className="rounded-full bg-rose-600 px-3 py-1 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-60"
                        >
                          {deleting ? 'Deleting...' : 'Confirm delete'}
                        </button>
                        <button
                          type="button"
                          disabled={deleting}
                          onClick={() => setConfirmDelete(false)}
                          className="rounded-full px-2.5 py-1 text-xs font-medium text-ink-600 dark:text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {loadingBooks ? (
                  <div className="mt-6 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
                    {[0, 1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="aspect-[2/3] animate-pulse rounded-2xl bg-[#E5E8FA]/50 dark:bg-slate-800"
                      />
                    ))}
                  </div>
                ) : collectionBooks.length === 0 ? (
                  <p className="mt-6 text-sm text-ink-600 dark:text-slate-400">
                    No books in this collection yet. Open any book to add it here.
                  </p>
                ) : (
                  <div className="mt-6 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
                    {collectionBooks.map((book) => (
                      <BookCard key={book.id} book={book} />
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}

        {/* Tags section */}
        <section aria-labelledby="tags-heading" className="border-t border-periwinkle-100 pt-8 dark:border-white/[0.08]">
          <h2 id="tags-heading" className="text-xl font-semibold text-ink-900 dark:text-white">
            Tags
          </h2>

          {tags.length === 0 ? (
            <p className="mt-3 text-sm text-ink-600 dark:text-white/60">
              No tags yet. Add tags on any book detail page to organize by mood or genre.
            </p>
          ) : (
            <>
              <div className="mt-4 flex flex-wrap gap-2">
                {tags.map((tag) => {
                  const active = selectedTag?.id === tag.id;
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setSelectedTag((prev) =>
                          prev?.id === tag.id ? null : tag
                        )
                      }
                      className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition ${
                        active
                          ? 'bg-[#4E54C8] text-white shadow-xs dark:border dark:border-white/[0.20] dark:bg-white/[0.14] dark:text-white'
                          : 'bg-[#FDEAE4] text-ink-900 hover:bg-[#F7B5A5]/70 dark:border dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-white/80 dark:hover:bg-white/[0.10]'
                      }`}
                    >
                      <span>{tag.name}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-white text-ink-600 dark:bg-white/[0.10] dark:text-white/70'
                        }`}
                      >
                        {tag.book_count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedTag && (
                <div className="mt-6">
                  <p className="text-sm font-medium text-ink-600 dark:text-slate-400">
                    Books tagged{' '}
                    <span className="font-semibold text-ink-900 dark:text-slate-100">
                      #{selectedTag.name}
                    </span>
                  </p>
                  {loadingTagBooks ? (
                    <p className="mt-3 text-sm text-ink-600 dark:text-slate-400">Loading books...</p>
                  ) : (
                    <div className="mt-4 grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
                      {tagBooks.map((book) => (
                        <BookCard key={book.id} book={book} />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </PageShell>
  );
}

export default function CollectionsPage() {
  return (
    <AuthGuard mode="protected">
      {(user) => <CollectionsContent user={user} />}
    </AuthGuard>
  );
}
