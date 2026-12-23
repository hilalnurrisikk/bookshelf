import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { id: rawId } = await context.params;
  const colId = Number.parseInt(rawId, 10);
  if (!Number.isInteger(colId) || colId <= 0) {
    return NextResponse.json({ error: 'Collection not found' }, { status: 404 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) {
    return NextResponse.json(
      { error: 'Collection name is required' },
      { status: 400 }
    );
  }

  const { data: updated, error } = await supabase
    .from('collections')
    .update({ name })
    .eq('id', colId)
    .eq('user_id', user.id)
    .select('id, user_id, name, created_at')
    .maybeSingle();

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'A collection with this name already exists' },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  if (!updated) {
    return NextResponse.json({ error: 'Collection not found' }, { status: 404 });
  }

  const { data: bcRows } = await supabase
    .from('book_collections')
    .select('books(cover_url)')
    .eq('collection_id', colId);

  const coverUrls = (bcRows ?? [])
    .map((r) => (r as unknown as { books: { cover_url: string | null } | null }).books?.cover_url)
    .filter((u): u is string => Boolean(u))
    .slice(0, 3);

  return NextResponse.json({
    collection: {
      ...updated,
      book_count: (bcRows ?? []).length,
      cover_urls: coverUrls,
    },
  });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { id: rawId } = await context.params;
  const colId = Number.parseInt(rawId, 10);
  if (!Number.isInteger(colId) || colId <= 0) {
    return NextResponse.json({ error: 'Collection not found' }, { status: 404 });
  }

  const { data: deleted, error } = await supabase
    .from('collections')
    .delete()
    .eq('id', colId)
    .eq('user_id', user.id)
    .select('id')
    .maybeSingle();

  if (error || !deleted) {
    return NextResponse.json({ error: 'Collection not found' }, { status: 404 });
  }

  return NextResponse.json({ deleted: true, id: colId });
}
