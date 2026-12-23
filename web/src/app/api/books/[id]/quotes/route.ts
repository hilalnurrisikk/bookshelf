import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { id: rawId } = await context.params;
  const bookId = Number.parseInt(rawId, 10);
  if (!Number.isInteger(bookId) || bookId <= 0) {
    return NextResponse.json({ error: 'Book not found' }, { status: 404 });
  }

  const { data: book } = await supabase
    .from('books')
    .select('id')
    .eq('id', bookId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (!book) {
    return NextResponse.json({ error: 'Book not found' }, { status: 404 });
  }

  const { data: quotes, error } = await supabase
    .from('book_quotes')
    .select('*')
    .eq('book_id', bookId)
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ quotes: quotes ?? [] });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { id: rawId } = await context.params;
  const bookId = Number.parseInt(rawId, 10);
  if (!Number.isInteger(bookId) || bookId <= 0) {
    return NextResponse.json({ error: 'Book not found' }, { status: 404 });
  }

  const { data: book } = await supabase
    .from('books')
    .select('id')
    .eq('id', bookId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (!book) {
    return NextResponse.json({ error: 'Book not found' }, { status: 404 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (!content) {
    return NextResponse.json(
      { error: 'Quote content is required' },
      { status: 400 }
    );
  }
  if (content.length > 1000) {
    return NextResponse.json(
      { error: 'Quote must be at most 1000 characters' },
      { status: 400 }
    );
  }

  let pageNumber: number | null = null;
  if (
    body.page_number !== undefined &&
    body.page_number !== null &&
    body.page_number !== ''
  ) {
    const p = Number(body.page_number);
    if (!Number.isInteger(p) || p < 1) {
      return NextResponse.json(
        { error: 'Page number must be a positive integer' },
        { status: 400 }
      );
    }
    pageNumber = p;
  }

  const { data: quote, error } = await supabase
    .from('book_quotes')
    .insert({
      book_id: bookId,
      user_id: user.id,
      content,
      page_number: pageNumber,
    })
    .select('*')
    .single();

  if (error || !quote) {
    return NextResponse.json(
      { error: error?.message ?? 'Could not add quote' },
      { status: 400 }
    );
  }

  return NextResponse.json({ quote }, { status: 201 });
}
