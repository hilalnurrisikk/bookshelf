import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';
import {
  isValidDateString,
  normalizeStatus,
  todayIsoDate,
} from '@/lib/server/booksHelpers';
import type { Book, BookCollectionRef, BookTagRef } from '@/lib/api';

function attachRelations(
  books: Book[],
  bookCollections: Array<{ book_id: number; collections: BookCollectionRef | null }>,
  bookTags: Array<{ book_id: number; tags: BookTagRef | null }>
): Book[] {
  const colMap = new Map<number, BookCollectionRef[]>();
  for (const row of bookCollections) {
    if (!row.collections) continue;
    const list = colMap.get(row.book_id) ?? [];
    list.push(row.collections);
    colMap.set(row.book_id, list);
  }

  const tagMap = new Map<number, BookTagRef[]>();
  for (const row of bookTags) {
    if (!row.tags) continue;
    const list = tagMap.get(row.book_id) ?? [];
    list.push(row.tags);
    tagMap.set(row.book_id, list);
  }

  return books.map((b) => ({
    ...b,
    collections: colMap.get(b.id) ?? [],
    tags: tagMap.get(b.id) ?? [],
  }));
}

export async function GET(request: NextRequest) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const sp = request.nextUrl.searchParams;
  const statusParam = sp.get('status');
  const search = sp.get('search')?.trim() ?? '';
  const collectionIdParam = sp.get('collection_id');
  const tagIdParam = sp.get('tag_id');
  const tagParam = sp.get('tag')?.trim().toLowerCase() ?? '';
  const page = Math.max(1, Number.parseInt(sp.get('page') ?? '1', 10) || 1);
  const limit = Math.min(
    50,
    Math.max(1, Number.parseInt(sp.get('limit') ?? '8', 10) || 8)
  );

  let statusFilter: string | null = null;
  if (statusParam && statusParam.trim().length > 0) {
    statusFilter = normalizeStatus(statusParam);
    if (!statusFilter) {
      return NextResponse.json({ error: 'Invalid status filter' }, { status: 400 });
    }
  }

  let allowedBookIds: number[] | null = null;

  if (collectionIdParam) {
    const colId = Number.parseInt(collectionIdParam, 10);
    if (!Number.isInteger(colId) || colId <= 0) {
      return NextResponse.json({ error: 'Invalid collection_id' }, { status: 400 });
    }
    const { data: bcRows } = await supabase
      .from('book_collections')
      .select('book_id')
      .eq('collection_id', colId);
    allowedBookIds = (bcRows ?? []).map((r) => Number(r.book_id));
  }

  if (tagIdParam || tagParam) {
    let resolvedTagId: number | null = null;
    if (tagIdParam) {
      const tid = Number.parseInt(tagIdParam, 10);
      if (!Number.isInteger(tid) || tid <= 0) {
        return NextResponse.json({ error: 'Invalid tag_id' }, { status: 400 });
      }
      resolvedTagId = tid;
    } else if (tagParam) {
      const { data: tagRow } = await supabase
        .from('tags')
        .select('id')
        .eq('user_id', user.id)
        .eq('name', tagParam)
        .maybeSingle();
      resolvedTagId = tagRow ? Number(tagRow.id) : -1;
    }

    const { data: btRows } =
      resolvedTagId && resolvedTagId > 0
        ? await supabase
            .from('book_tags')
            .select('book_id')
            .eq('tag_id', resolvedTagId)
        : { data: [] };

    const tagBookIds = new Set((btRows ?? []).map((r) => Number(r.book_id)));
    allowedBookIds =
      allowedBookIds === null
        ? Array.from(tagBookIds)
        : allowedBookIds.filter((id) => tagBookIds.has(id));
  }

  if (allowedBookIds !== null && allowedBookIds.length === 0) {
    return NextResponse.json({
      books: [],
      total: 0,
      page,
      limit,
      totalPages: 0,
    });
  }

  let query = supabase
    .from('books')
    .select('*', { count: 'exact' })
    .eq('user_id', user.id);

  if (statusFilter) {
    query = query.eq('status', statusFilter);
  }
  if (search) {
    query = query.ilike('title', `%${search}%`);
  }
  if (allowedBookIds !== null) {
    query = query.in('id', allowedBookIds);
  }

  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const { data: rows, count, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, to);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const books = (rows ?? []) as Book[];
  const total = count ?? 0;

  if (books.length === 0) {
    return NextResponse.json({
      books: [],
      total,
      page,
      limit,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    });
  }

  const bookIds = books.map((b) => b.id);
  const [{ data: bcData }, { data: btData }] = await Promise.all([
    supabase
      .from('book_collections')
      .select('book_id, collections(id, name)')
      .in('book_id', bookIds),
    supabase
      .from('book_tags')
      .select('book_id, tags(id, name)')
      .in('book_id', bookIds),
  ]);

  const enriched = attachRelations(
    books,
    (bcData ?? []) as unknown as Array<{
      book_id: number;
      collections: BookCollectionRef | null;
    }>,
    (btData ?? []) as unknown as Array<{
      book_id: number;
      tags: BookTagRef | null;
    }>
  );

  return NextResponse.json({
    books: enriched,
    total,
    page,
    limit,
    totalPages: total === 0 ? 0 : Math.ceil(total / limit),
  });
}

export async function POST(request: NextRequest) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title) {
    return NextResponse.json({ error: 'Title is required' }, { status: 400 });
  }

  const status =
    body.status === undefined
      ? 'Want to read'
      : normalizeStatus(body.status);
  if (!status) {
    return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
  }

  let rating: number | null = null;
  if (body.rating !== undefined && body.rating !== null && body.rating !== '') {
    const r = Number(body.rating);
    if (!Number.isInteger(r) || r < 1 || r > 5) {
      return NextResponse.json(
        { error: 'Rating must be an integer between 1 and 5' },
        { status: 400 }
      );
    }
    rating = r;
  }

  let notes: string | null = null;
  if (typeof body.notes === 'string') {
    if (body.notes.length > 2000) {
      return NextResponse.json(
        { error: 'Notes must be at most 2000 characters' },
        { status: 400 }
      );
    }
    notes = body.notes;
  }

  let pageCount: number | null = null;
  if (
    body.page_count !== undefined &&
    body.page_count !== null &&
    body.page_count !== ''
  ) {
    const pc = Number(body.page_count);
    if (!Number.isInteger(pc) || pc < 1) {
      return NextResponse.json(
        { error: 'page_count must be a positive integer' },
        { status: 400 }
      );
    }
    pageCount = pc;
  }

  let currentPage = 0;
  if (
    body.current_page !== undefined &&
    body.current_page !== null &&
    body.current_page !== ''
  ) {
    const cp = Number(body.current_page);
    if (!Number.isInteger(cp) || cp < 0) {
      return NextResponse.json(
        { error: 'current_page must be a non-negative integer' },
        { status: 400 }
      );
    }
    currentPage = cp;
  }

  if (pageCount !== null && currentPage > pageCount) {
    return NextResponse.json(
      { error: `current_page cannot exceed page_count (${pageCount})` },
      { status: 400 }
    );
  }

  let startedAt: string | null = null;
  if (typeof body.started_at === 'string' && body.started_at.trim()) {
    if (!isValidDateString(body.started_at.trim())) {
      return NextResponse.json(
        { error: 'started_at must be YYYY-MM-DD' },
        { status: 400 }
      );
    }
    startedAt = body.started_at.trim();
  }

  let finishedAt: string | null = null;
  if (typeof body.finished_at === 'string' && body.finished_at.trim()) {
    if (!isValidDateString(body.finished_at.trim())) {
      return NextResponse.json(
        { error: 'finished_at must be YYYY-MM-DD' },
        { status: 400 }
      );
    }
    finishedAt = body.finished_at.trim();
  }

  // Apply consistent status transition defaults
  if (status === 'Reading') {
    if (!startedAt) startedAt = todayIsoDate();
    finishedAt = null;
  } else if (status === 'Finished') {
    if (!finishedAt) finishedAt = todayIsoDate();
    if (!startedAt) startedAt = finishedAt;
    if (pageCount !== null && currentPage === 0) currentPage = pageCount;
  }

  const googleId =
    typeof body.google_id === 'string' && body.google_id.trim()
      ? body.google_id.trim()
      : null;

  let year: number | null = null;
  if (body.year !== undefined && body.year !== null && body.year !== '') {
    const y = Number(body.year);
    if (Number.isInteger(y)) year = y;
  }

  const { data: inserted, error } = await supabase
    .from('books')
    .insert({
      user_id: user.id,
      google_id: googleId,
      title,
      author:
        typeof body.author === 'string' && body.author.trim()
          ? body.author.trim()
          : null,
      description:
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim()
          : null,
      cover_url:
        typeof body.cover_url === 'string' && body.cover_url.trim()
          ? body.cover_url.trim()
          : null,
      year,
      status,
      rating,
      notes,
      started_at: startedAt,
      finished_at: finishedAt,
      page_count: pageCount,
      current_page: currentPage,
    })
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'This book is already on your shelf' },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(
    { book: { ...(inserted as Book), collections: [], tags: [] } },
    { status: 201 }
  );
}
