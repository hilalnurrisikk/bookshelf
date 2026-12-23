import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string; tagId: string }> }
) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { id: rawBookId, tagId: rawTagId } = await context.params;
  const bookId = Number.parseInt(rawBookId, 10);
  const tagId = Number.parseInt(rawTagId, 10);
  if (!Number.isInteger(bookId) || !Number.isInteger(tagId)) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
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

  await supabase
    .from('book_tags')
    .delete()
    .eq('book_id', bookId)
    .eq('tag_id', tagId);

  return NextResponse.json({ deleted: true, id: tagId });
}
