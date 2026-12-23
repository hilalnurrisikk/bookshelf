import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';

export async function GET() {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { data: cols, error } = await supabase
    .from('collections')
    .select('id, user_id, name, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const colList = cols ?? [];
  if (colList.length === 0) {
    return NextResponse.json({ collections: [] });
  }

  const colIds = colList.map((c) => c.id);
  const { data: bcRows } = await supabase
    .from('book_collections')
    .select('collection_id, books(cover_url)')
    .in('collection_id', colIds);

  const countMap = new Map<number, number>();
  const coverMap = new Map<number, string[]>();

  for (const row of bcRows ?? []) {
    const cid = Number(row.collection_id);
    countMap.set(cid, (countMap.get(cid) ?? 0) + 1);
    const cover = (row as unknown as { books: { cover_url: string | null } | null })
      .books?.cover_url;
    if (cover) {
      const list = coverMap.get(cid) ?? [];
      if (list.length < 3) {
        list.push(cover);
        coverMap.set(cid, list);
      }
    }
  }

  return NextResponse.json({
    collections: colList.map((c) => ({
      ...c,
      book_count: countMap.get(Number(c.id)) ?? 0,
      cover_urls: coverMap.get(Number(c.id)) ?? [],
    })),
  });
}

export async function POST(request: NextRequest) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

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

  const { data: created, error } = await supabase
    .from('collections')
    .insert({ user_id: user.id, name })
    .select('id, user_id, name, created_at')
    .single();

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'A collection with this name already exists' },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(
    {
      collection: {
        ...created,
        book_count: 0,
        cover_urls: [],
      },
    },
    { status: 201 }
  );
}
