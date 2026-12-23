import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string; quoteId: string }> }
) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { id: rawBookId, quoteId: rawQuoteId } = await context.params;
  const bookId = Number.parseInt(rawBookId, 10);
  const quoteId = Number.parseInt(rawQuoteId, 10);
  if (!Number.isInteger(bookId) || !Number.isInteger(quoteId)) {
    return NextResponse.json({ error: 'Quote not found' }, { status: 404 });
  }

  const { data: deleted, error } = await supabase
    .from('book_quotes')
    .delete()
    .eq('id', quoteId)
    .eq('book_id', bookId)
    .eq('user_id', user.id)
    .select('id')
    .maybeSingle();

  if (error || !deleted) {
    return NextResponse.json({ error: 'Quote not found' }, { status: 404 });
  }

  return NextResponse.json({ deleted: true, id: quoteId });
}
