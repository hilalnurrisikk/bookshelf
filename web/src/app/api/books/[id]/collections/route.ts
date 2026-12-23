import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';

export async function PUT(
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
  if (!Array.isArray(body.collection_ids)) {
    return NextResponse.json(
      { error: 'collection_ids must be an array' },
      { status: 400 }
    );
  }

  const uniqueIds = Array.from(
    new Set(
      body.collection_ids
        .map((v) => Number(v))
        .filter((n) => Number.isInteger(n) && n > 0)
    )
  );

  let ownedCollections: Array<{ id: number; name: string }> = [];
  if (uniqueIds.length > 0) {
    const { data: cols } = await supabase
      .from('collections')
      .select('id, name')
      .eq('user_id', user.id)
      .in('id', uniqueIds);

    ownedCollections = (cols ?? []) as Array<{ id: number; name: string }>;
    if (ownedCollections.length !== uniqueIds.length) {
      return NextResponse.json(
        { error: 'One or more collections were not found' },
        { status: 404 }
      );
    }
  }

  await supabase.from('book_collections').delete().eq('book_id', bookId);

  if (ownedCollections.length > 0) {
    await supabase.from('book_collections').insert(
      ownedCollections.map((c) => ({
        book_id: bookId,
        collection_id: c.id,
      }))
    );
  }

  return NextResponse.json({ collections: ownedCollections });
}
