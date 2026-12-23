import { NextResponse } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';
import { serializeCsv } from '@/lib/server/booksHelpers';
import type { Book } from '@/lib/api';

const EXPORT_HEADERS = [
  'title',
  'author',
  'published_year',
  'status',
  'rating',
  'page_count',
  'current_page',
  'started_at',
  'finished_at',
  'notes',
];

export async function GET() {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { data, error } = await supabase
    .from('books')
    .select(
      'title, author, year, status, rating, page_count, current_page, started_at, finished_at, notes'
    )
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const rows = ((data ?? []) as Partial<Book>[]).map((b) => ({
    title: b.title ?? '',
    author: b.author ?? '',
    published_year: b.year ?? '',
    status: b.status ?? 'Want to read',
    rating: b.rating ?? '',
    page_count: b.page_count ?? '',
    current_page: b.current_page ?? 0,
    started_at: b.started_at ?? '',
    finished_at: b.finished_at ?? '',
    notes: b.notes ?? '',
  }));

  const csv = serializeCsv(EXPORT_HEADERS, rows);

  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="bookshelf-export.csv"',
    },
  });
}
