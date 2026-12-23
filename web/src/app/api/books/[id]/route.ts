import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';
import {
  extractBookCoverStoragePath,
  isValidDateString,
  normalizeStatus,
  todayIsoDate,
} from '@/lib/server/booksHelpers';
import type { Book, BookCollectionRef, BookTagRef } from '@/lib/api';

function parseBookId(raw: string): number | null {
  const id = Number.parseInt(raw, 10);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { id: rawId } = await context.params;
  const bookId = parseBookId(rawId);
  if (!bookId) {
    return NextResponse.json({ error: 'Book not found' }, { status: 404 });
  }

  const { data: book, error } = await supabase
    .from('books')
    .select('*')
    .eq('id', bookId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (error || !book) {
    return NextResponse.json({ error: 'Book not found' }, { status: 404 });
  }

  const [{ data: bcRows }, { data: btRows }] = await Promise.all([
    supabase
      .from('book_collections')
      .select('collections(id, name)')
      .eq('book_id', bookId),
    supabase
      .from('book_tags')
      .select('tags(id, name)')
      .eq('book_id', bookId),
  ]);

  const collections = (bcRows ?? [])
    .map((r) => (r as unknown as { collections: BookCollectionRef | null }).collections)
    .filter((c): c is BookCollectionRef => Boolean(c));
  const tags = (btRows ?? [])
    .map((r) => (r as unknown as { tags: BookTagRef | null }).tags)
    .filter((t): t is BookTagRef => Boolean(t));

  return NextResponse.json({
    book: { ...(book as Book), collections, tags },
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { id: rawId } = await context.params;
  const bookId = parseBookId(rawId);
  if (!bookId) {
    return NextResponse.json({ error: 'Book not found' }, { status: 404 });
  }

  const { data: existing } = await supabase
    .from('books')
    .select('*')
    .eq('id', bookId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: 'Book not found' }, { status: 404 });
  }

  const current = existing as Book;
  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;

  const updates: Record<string, unknown> = {};

  if (body.title !== undefined) {
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title) {
      return NextResponse.json({ error: 'Title cannot be empty' }, { status: 400 });
    }
    updates.title = title;
  }

  if (body.author !== undefined) {
    updates.author =
      typeof body.author === 'string' && body.author.trim()
        ? body.author.trim()
        : null;
  }

  if (body.description !== undefined) {
    updates.description =
      typeof body.description === 'string' && body.description.trim()
        ? body.description.trim()
        : null;
  }

  if (body.cover_url !== undefined) {
    updates.cover_url =
      typeof body.cover_url === 'string' && body.cover_url.trim()
        ? body.cover_url.trim()
        : null;
  }

  if (body.year !== undefined) {
    updates.year =
      body.year === null || body.year === '' ? null : Number(body.year);
  }

  if (body.rating !== undefined) {
    if (body.rating === null || body.rating === '') {
      updates.rating = null;
    } else {
      const r = Number(body.rating);
      if (!Number.isInteger(r) || r < 1 || r > 5) {
        return NextResponse.json(
          { error: 'Rating must be an integer between 1 and 5' },
          { status: 400 }
        );
      }
      updates.rating = r;
    }
  }

  if (body.notes !== undefined) {
    if (body.notes === null) {
      updates.notes = null;
    } else if (typeof body.notes === 'string') {
      if (body.notes.length > 2000) {
        return NextResponse.json(
          { error: 'Notes must be at most 2000 characters' },
          { status: 400 }
        );
      }
      updates.notes = body.notes;
    }
  }

  let nextPageCount = current.page_count;
  if (body.page_count !== undefined) {
    if (body.page_count === null || body.page_count === '') {
      nextPageCount = null;
    } else {
      const pc = Number(body.page_count);
      if (!Number.isInteger(pc) || pc < 1) {
        return NextResponse.json(
          { error: 'page_count must be a positive integer' },
          { status: 400 }
        );
      }
      nextPageCount = pc;
    }
    updates.page_count = nextPageCount;
  }

  let nextCurrentPage = current.current_page;
  const hasExplicitCurrentPage = body.current_page !== undefined;
  if (hasExplicitCurrentPage) {
    const cp = Number(body.current_page);
    if (!Number.isInteger(cp) || cp < 0) {
      return NextResponse.json(
        { error: 'current_page must be a non-negative integer' },
        { status: 400 }
      );
    }
    nextCurrentPage = cp;
    updates.current_page = nextCurrentPage;
  }

  let nextStartedAt = current.started_at;
  const hasExplicitStartedAt = body.started_at !== undefined;
  if (hasExplicitStartedAt) {
    if (body.started_at === null || body.started_at === '') {
      nextStartedAt = null;
    } else if (
      typeof body.started_at === 'string' &&
      isValidDateString(body.started_at.trim())
    ) {
      nextStartedAt = body.started_at.trim();
    } else {
      return NextResponse.json(
        { error: 'started_at must be YYYY-MM-DD' },
        { status: 400 }
      );
    }
    updates.started_at = nextStartedAt;
  }

  let nextFinishedAt = current.finished_at;
  const hasExplicitFinishedAt = body.finished_at !== undefined;
  if (hasExplicitFinishedAt) {
    if (body.finished_at === null || body.finished_at === '') {
      nextFinishedAt = null;
    } else if (
      typeof body.finished_at === 'string' &&
      isValidDateString(body.finished_at.trim())
    ) {
      nextFinishedAt = body.finished_at.trim();
    } else {
      return NextResponse.json(
        { error: 'finished_at must be YYYY-MM-DD' },
        { status: 400 }
      );
    }
    updates.finished_at = nextFinishedAt;
  }

  if (body.status !== undefined) {
    const nextStatus = normalizeStatus(body.status);
    if (!nextStatus) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }
    updates.status = nextStatus;

    if (nextStatus === 'Want to read') {
      if (!hasExplicitCurrentPage) {
        nextCurrentPage = 0;
        updates.current_page = 0;
      }
      if (!hasExplicitFinishedAt) {
        nextFinishedAt = null;
        updates.finished_at = null;
      }
    } else if (nextStatus === 'Reading') {
      if (!hasExplicitStartedAt && !nextStartedAt) {
        nextStartedAt = todayIsoDate();
        updates.started_at = nextStartedAt;
      }
      if (!hasExplicitFinishedAt) {
        nextFinishedAt = null;
        updates.finished_at = null;
      }
    } else if (nextStatus === 'Finished') {
      if (!hasExplicitFinishedAt && !nextFinishedAt) {
        nextFinishedAt = todayIsoDate();
        updates.finished_at = nextFinishedAt;
      }
      if (!hasExplicitStartedAt && !nextStartedAt) {
        nextStartedAt = nextFinishedAt ?? todayIsoDate();
        updates.started_at = nextStartedAt;
      }
      if (!hasExplicitCurrentPage && nextPageCount !== null) {
        nextCurrentPage = nextPageCount;
        updates.current_page = nextPageCount;
      }
    }
  }

  if (nextPageCount !== null && nextCurrentPage > nextPageCount) {
    return NextResponse.json(
      { error: `current_page cannot exceed page_count (${nextPageCount})` },
      { status: 400 }
    );
  }

  const { data: updated, error } = await supabase
    .from('books')
    .update(updates)
    .eq('id', bookId)
    .eq('user_id', user.id)
    .select('*')
    .single();

  if (error || !updated) {
    return NextResponse.json(
      { error: error?.message ?? 'Could not update book' },
      { status: 400 }
    );
  }

  const [{ data: bcRows }, { data: btRows }] = await Promise.all([
    supabase
      .from('book_collections')
      .select('collections(id, name)')
      .eq('book_id', bookId),
    supabase
      .from('book_tags')
      .select('tags(id, name)')
      .eq('book_id', bookId),
  ]);

  const collections = (bcRows ?? [])
    .map((r) => (r as unknown as { collections: BookCollectionRef | null }).collections)
    .filter((c): c is BookCollectionRef => Boolean(c));
  const tags = (btRows ?? [])
    .map((r) => (r as unknown as { tags: BookTagRef | null }).tags)
    .filter((t): t is BookTagRef => Boolean(t));

  return NextResponse.json({
    book: { ...(updated as Book), collections, tags },
  });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { id: rawId } = await context.params;
  const bookId = parseBookId(rawId);
  if (!bookId) {
    return NextResponse.json({ error: 'Book not found' }, { status: 404 });
  }

  const { data: existing } = await supabase
    .from('books')
    .select('id, cover_url')
    .eq('id', bookId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: 'Book not found' }, { status: 404 });
  }

  const { error } = await supabase
    .from('books')
    .delete()
    .eq('id', bookId)
    .eq('user_id', user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const storagePath = extractBookCoverStoragePath(existing.cover_url);
  if (storagePath) {
    await supabase.storage.from('book-covers').remove([storagePath]);
  }

  return NextResponse.json({ deleted: true, id: bookId });
}
