import { NextResponse } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';
import type { Book } from '@/lib/api';

export async function GET() {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { data, error } = await supabase
    .from('books')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const books = (data ?? []) as Book[];
  const currentYear = String(new Date().getFullYear());

  const readingBooks = books.filter((b) => b.status === 'Reading');
  const finishedThisYearCount = books.filter((b) => {
    if (b.status !== 'Finished') return false;
    const effective = b.finished_at || b.updated_at || '';
    return effective.slice(0, 4) === currentYear;
  }).length;

  return NextResponse.json({
    totalCount: books.length,
    readingCount: readingBooks.length,
    finishedThisYearCount,
    readingBooks,
    recentBooks: books.slice(0, 6),
  });
}
