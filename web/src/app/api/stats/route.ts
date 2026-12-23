import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';
import type { Book } from '@/lib/api';

const MONTH_META = [
  { month: 1, label: 'Jan', short: 'J' },
  { month: 2, label: 'Feb', short: 'F' },
  { month: 3, label: 'Mar', short: 'M' },
  { month: 4, label: 'Apr', short: 'A' },
  { month: 5, label: 'May', short: 'M' },
  { month: 6, label: 'Jun', short: 'J' },
  { month: 7, label: 'Jul', short: 'J' },
  { month: 8, label: 'Aug', short: 'A' },
  { month: 9, label: 'Sep', short: 'S' },
  { month: 10, label: 'Oct', short: 'O' },
  { month: 11, label: 'Nov', short: 'N' },
  { month: 12, label: 'Dec', short: 'D' },
];

export async function GET(request: NextRequest) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const currentYear = new Date().getFullYear();
  const rawYear = request.nextUrl.searchParams.get('year');
  let year = currentYear;
  if (rawYear !== null && rawYear.trim() !== '') {
    if (!/^\d{4}$/.test(rawYear.trim())) {
      return NextResponse.json({ error: 'Invalid year' }, { status: 400 });
    }
    year = Number(rawYear.trim());
  }

  const { data, error } = await supabase
    .from('books')
    .select('status, author, rating, page_count, finished_at, created_at, updated_at')
    .eq('user_id', user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const books = (data ?? []) as Array<
    Pick<
      Book,
      'status' | 'author' | 'rating' | 'page_count' | 'finished_at' | 'created_at' | 'updated_at'
    >
  >;

  const yearStr = String(year);
  const monthlyFinished = new Array<number>(12).fill(0);
  const monthlyAdded = new Array<number>(12).fill(0);
  const byStatus = { finished: 0, reading: 0, want_to_read: 0 };
  const authorCounts = new Map<string, { display: string; count: number }>();
  const yearsSet = new Set<number>([currentYear, currentYear - 1]);

  let booksFinished = 0;
  let booksAdded = 0;
  let pagesRead = 0;
  let ratingSum = 0;
  let ratingCount = 0;

  for (const b of books) {
    if (b.status === 'Finished') byStatus.finished += 1;
    else if (b.status === 'Reading') byStatus.reading += 1;
    else byStatus.want_to_read += 1;

    if (typeof b.rating === 'number') {
      ratingSum += b.rating;
      ratingCount += 1;
    }

    if (b.author && b.author.trim()) {
      const display = b.author.trim();
      const key = display.toLowerCase();
      const prev = authorCounts.get(key);
      if (prev) prev.count += 1;
      else authorCounts.set(key, { display, count: 1 });
    }

    const createdStr = String(b.created_at ?? '');
    if (createdStr.length >= 7) {
      const cy = Number(createdStr.slice(0, 4));
      if (Number.isInteger(cy)) yearsSet.add(cy);
      if (createdStr.slice(0, 4) === yearStr) {
        booksAdded += 1;
        const cm = Number(createdStr.slice(5, 7));
        if (cm >= 1 && cm <= 12) monthlyAdded[cm - 1] += 1;
      }
    }

    if (b.status === 'Finished') {
      const eff = String(b.finished_at || b.updated_at || '');
      if (eff.length >= 7) {
        const fy = Number(eff.slice(0, 4));
        if (Number.isInteger(fy)) yearsSet.add(fy);
        if (eff.slice(0, 4) === yearStr) {
          booksFinished += 1;
          pagesRead += b.page_count ?? 0;
          const fm = Number(eff.slice(5, 7));
          if (fm >= 1 && fm <= 12) monthlyFinished[fm - 1] += 1;
        }
      }
    }
  }

  const topAuthors = Array.from(authorCounts.values())
    .sort((a, b) => b.count - a.count || a.display.localeCompare(b.display))
    .slice(0, 5)
    .map((entry) => ({ author: entry.display, count: entry.count }));

  const availableYears = Array.from(yearsSet).sort((a, b) => b - a);

  return NextResponse.json({
    year,
    total_books: books.length,
    books_finished: booksFinished,
    books_added: booksAdded,
    pages_read: pagesRead,
    average_rating:
      ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 10) / 10 : null,
    monthly: MONTH_META.map((m, idx) => ({
      ...m,
      finished: monthlyFinished[idx],
      added: monthlyAdded[idx],
    })),
    by_status: byStatus,
    top_authors: topAuthors,
    available_years: availableYears,
  });
}
