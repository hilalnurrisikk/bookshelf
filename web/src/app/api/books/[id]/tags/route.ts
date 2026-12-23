import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';
import type { BookTagRef } from '@/lib/api';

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
  const name =
    typeof body.name === 'string' ? body.name.trim().toLowerCase() : '';
  if (!name) {
    return NextResponse.json(
      { error: 'Tag name is required' },
      { status: 400 }
    );
  }

  let { data: tagRow } = await supabase
    .from('tags')
    .select('id, name')
    .eq('user_id', user.id)
    .eq('name', name)
    .maybeSingle();

  if (!tagRow) {
    const { data: inserted, error: insertErr } = await supabase
      .from('tags')
      .insert({ user_id: user.id, name })
      .select('id, name')
      .single();
    if (insertErr || !inserted) {
      return NextResponse.json(
        { error: insertErr?.message ?? 'Could not create tag' },
        { status: 400 }
      );
    }
    tagRow = inserted;
  }

  await supabase
    .from('book_tags')
    .upsert(
      { book_id: bookId, tag_id: tagRow.id },
      { onConflict: 'book_id,tag_id' }
    );

  const { data: btRows } = await supabase
    .from('book_tags')
    .select('tags(id, name)')
    .eq('book_id', bookId);

  const tags = (btRows ?? [])
    .map((r) => (r as unknown as { tags: BookTagRef | null }).tags)
    .filter((t): t is BookTagRef => Boolean(t));

  return NextResponse.json({ tag: tagRow as BookTagRef, tags }, { status: 201 });
}
