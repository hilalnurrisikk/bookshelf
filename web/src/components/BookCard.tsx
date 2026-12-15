import Link from 'next/link';
import type { Book, BookStatus } from '@/lib/api';

const STATUS_BADGE_CLASSES: Record<BookStatus, string> = {
  'Want to read': 'bg-periwinkle-50 text-periwinkle-500 border-periwinkle-200',
  Reading: 'bg-peach-100 text-ink-900 border-peach-200',
  Finished: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

interface BookCoverProps {
  coverUrl: string | null;
  title: string;
  className?: string;
}

/**
 * Renders a book cover image or a soft periwinkle/peach placeholder when missing.
 */
export function BookCover({ coverUrl, title, className = 'h-48 w-full' }: BookCoverProps) {
  if (coverUrl) {
    return (
      <div
        className={`overflow-hidden rounded-2xl bg-periwinkle-50 ${className}`}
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
      className={`flex flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-periwinkle-100 via-periwinkle-50 to-peach-100 p-4 text-center ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        className="h-7 w-7 text-periwinkle-500/70"
        aria-hidden="true"
      >
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </svg>
      <span className="mt-2 line-clamp-2 text-xs font-medium text-ink-600">
        {title}
      </span>
    </div>
  );
}

interface BookCardProps {
  book: Book;
}

/**
 * Clickable book card displaying cover/placeholder, title, author, and status badge.
 */
export function BookCard({ book }: BookCardProps) {
  return (
    <Link
      href={`/books/${book.id}`}
      className="group flex flex-col rounded-3xl border border-periwinkle-100 bg-white p-4 shadow-xs transition hover:-translate-y-0.5 hover:border-periwinkle-200 hover:shadow-md"
    >
      <BookCover coverUrl={book.cover_url} title={book.title} className="h-52 w-full" />
      <div className="mt-4 flex flex-1 flex-col justify-between gap-2">
        <div>
          <h3 className="line-clamp-1 text-base font-semibold text-ink-900 group-hover:text-periwinkle-500">
            {book.title}
          </h3>
          <p className="mt-0.5 line-clamp-1 text-xs text-ink-600">
            {book.author ?? 'Unknown author'}
          </p>
        </div>
        <div className="pt-1">
          <span
            className={`inline-block rounded-full border px-3 py-1 text-xs font-medium ${STATUS_BADGE_CLASSES[book.status]}`}
          >
            {book.status}
          </span>
        </div>
      </div>
    </Link>
  );
}
