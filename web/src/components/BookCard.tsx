import Link from 'next/link';
import type { Book, BookStatus } from '@/lib/api';

export const STATUS_BADGE_CLASSES: Record<BookStatus, string> = {
  'Want to read':
    'bg-[#E5E8FA] text-[#4E54C8] dark:border dark:border-[#41405C] dark:bg-[#292840] dark:text-[#9995F5]',
  Reading:
    'bg-[#F7B5A5]/70 text-ink-900 dark:border dark:border-[#41405C] dark:bg-[#302B43] dark:text-[#F3B2A6]',
  Finished:
    'bg-[#DDF3E8] text-[#1F6F4A] dark:border dark:border-[#41405C] dark:bg-[#382D46] dark:text-[#D6B8F4]',
};

interface BookCoverProps {
  coverUrl: string | null;
  title: string;
  className?: string;
}

/**
 * Renders a book cover image or a soft periwinkle/peach placeholder when missing.
 */
export function BookCover({
  coverUrl,
  title,
  className = 'aspect-[2/3] w-full',
}: BookCoverProps) {
  if (coverUrl) {
    return (
      <div
        className={`overflow-hidden rounded-2xl bg-[#E5E8FA] dark:bg-[#292840] dark:ring-1 dark:ring-[#41405C] dark:shadow-lg dark:shadow-black/30 ${className}`}
      >
        <img
          src={coverUrl}
          alt={title}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-[#E5E8FA] via-[#EEF0FF] to-[#FDEAE4] p-4 text-center dark:from-[#292840] dark:via-[#302B43] dark:to-[#382D46] dark:ring-1 dark:ring-[#41405C] dark:shadow-lg dark:shadow-black/30 ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        className="h-7 w-7 text-[#4E54C8]/70 dark:text-indigo-300/80"
        aria-hidden="true"
      >
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </svg>
      <span className="mt-2 line-clamp-2 text-xs font-medium text-ink-600 dark:text-slate-300">
        {title}
      </span>
    </div>
  );
}

interface BookCardProps {
  book: Book;
}

/**
 * Direct vertical book cover tile (aspect 2/3) with title, author, and status badge underneath.
 */
export function BookCard({ book }: BookCardProps) {
  return (
    <Link
      href={`/books/${book.id}`}
      className="group flex flex-col transition hover:-translate-y-1"
    >
      <BookCover
        coverUrl={book.cover_url}
        title={book.title}
        className="aspect-[2/3] w-full rounded-2xl shadow-md transition group-hover:shadow-lg"
      />
      <div className="mt-3 flex flex-col gap-1.5">
        <span
          className={`inline-block w-fit rounded-full px-3 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASSES[book.status]}`}
        >
          {book.status}
        </span>
        <h3 className="line-clamp-1 text-sm font-semibold text-ink-900 group-hover:text-[#4E54C8] dark:text-[#F5F3FF] dark:group-hover:text-[#9995F5]">
          {book.title}
        </h3>
        <p className="line-clamp-1 text-xs text-ink-600 dark:text-[#C6C2D9]">
          {book.author ?? 'Unknown author'}
        </p>
      </div>
    </Link>
  );
}

interface HorizontalBookCardProps {
  book: Book;
  tone?: 'periwinkle' | 'peach';
}

/**
 * Compact horizontal book card for the Dashboard "Recently added" section.
 */
export function HorizontalBookCard({
  book,
  tone = 'periwinkle',
}: HorizontalBookCardProps) {
  const bgClass =
    tone === 'periwinkle'
      ? 'bg-[#E5E8FA] dark:bg-[#292840] dark:border dark:border-[#41405C] dark:hover:bg-[#34324E]'
      : 'bg-[#FDEAE4] dark:bg-[#292840] dark:border dark:border-[#41405C] dark:hover:bg-[#34324E]';

  return (
    <Link
      href={`/books/${book.id}`}
      className={`group flex items-center gap-4 rounded-3xl p-4 transition hover:-translate-y-0.5 hover:shadow-md ${bgClass}`}
    >
      <BookCover
        coverUrl={book.cover_url}
        title={book.title}
        className="aspect-[2/3] w-20 shrink-0 rounded-xl shadow-sm"
      />
      <div className="min-w-0 flex-1">
        <h3 className="line-clamp-2 text-sm font-semibold text-ink-900 group-hover:text-[#4E54C8] dark:text-[#F5F3FF] dark:group-hover:text-[#9995F5]">
          {book.title}
        </h3>
        <p className="mt-1 line-clamp-1 text-xs text-ink-600 dark:text-[#C6C2D9]">
          {book.author ?? 'Unknown author'}
        </p>
        <div className="mt-3">
          <span className="inline-block rounded-full bg-white/90 px-3 py-0.5 text-xs font-medium text-ink-900 dark:border dark:border-[#41405C] dark:bg-[#34324E] dark:text-[#F5F3FF]">
            {book.status}
          </span>
        </div>
      </div>
    </Link>
  );
}
