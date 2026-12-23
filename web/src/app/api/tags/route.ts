import { NextResponse } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';

export async function GET() {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { data: tags, error } = await supabase
    .from('tags')
    .select('id, name')
    .eq('user_id', user.id)
    .order('name', { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const tagList = tags ?? [];
  if (tagList.length === 0) {
    return NextResponse.json({ tags: [] });
  }

  const { data: btRows } = await supabase
    .from('book_tags')
    .select('tag_id')
    .in(
      'tag_id',
      tagList.map((t) => t.id)
    );

  const countMap = new Map<number, number>();
  for (const row of btRows ?? []) {
    const tid = Number(row.tag_id);
    countMap.set(tid, (countMap.get(tid) ?? 0) + 1);
  }

  const result = tagList
    .map((t) => ({
      id: Number(t.id),
      name: t.name,
      book_count: countMap.get(Number(t.id)) ?? 0,
    }))
    .filter((t) => t.book_count > 0);

  return NextResponse.json({ tags: result });
}
