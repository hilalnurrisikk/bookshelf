import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';
import {
  MAX_CSV_BYTES,
  isValidDateString,
  normalizeStatus,
  parseCsvRecords,
} from '@/lib/server/booksHelpers';

function pickField(row: Record<string, string>, keys: string[]): string {
  const map = new Map<string, string>();
  for (const [k, v] of Object.entries(row)) {
    map.set(k.trim().toLowerCase(), v);
  }
  for (const key of keys) {
    const val = map.get(key.toLowerCase());
    if (val !== undefined && val.trim() !== '') {
      return val.trim();
    }
  }
  return '';
}

function normalizeDate(raw: string): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/\//g, '-');
  if (isValidDateString(cleaned)) return cleaned;
  return null;
}

export async function POST(request: NextRequest) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const formData = await request.formData().catch(() => null);
  const file = formData?.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: 'Please attach a CSV file.' },
      { status: 400 }
    );
  }
  if (file.size === 0 || file.size > MAX_CSV_BYTES) {
    return NextResponse.json(
      { error: 'CSV file must be 2 MB or smaller.' },
      { status: 400 }
    );
  }

  const text = await file.text();
  const records = parseCsvRecords(text);

  const { data: existingBooks } = await supabase
    .from('books')
    .select('title, author')
    .eq('user_id', user.id);

  const seenKeys = new Set<string>(
    (existingBooks ?? []).map(
      (b) =>
        `${String(b.title ?? '').trim().toLowerCase()}||${String(b.author ?? '').trim().toLowerCase()}`
    )
  );

  let added = 0;
  let duplicates = 0;
  const failed: Array<{ row: number; reason: string }> = [];

  for (let i = 0; i < records.length; i += 1) {
    const rowNumber = i + 2;
    const rec = records[i];

    const title = pickField(rec, ['title']);
    if (!title) {
      failed.push({ row: rowNumber, reason: 'Title is required' });
      continue;
    }

    const author = pickField(rec, ['author']) || null;
    const dedupeKey = `${title.toLowerCase()}||${(author ?? '').toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) {
      duplicates += 1;
      continue;
    }

    const rawStatus = pickField(rec, ['status', 'exclusive shelf']);
    const status = rawStatus ? normalizeStatus(rawStatus) : 'Want to read';
    if (!status) {
      failed.push({ row: rowNumber, reason: `Invalid status "${rawStatus}"` });
      continue;
    }

    const rawRating = pickField(rec, ['rating', 'my rating']);
    let rating: number | null = null;
    if (rawRating) {
      const parsed = Number(rawRating);
      if (parsed === 0) {
        rating = null;
      } else if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5) {
        failed.push({ row: rowNumber, reason: `Invalid rating "${rawRating}"` });
        continue;
      } else {
        rating = parsed;
      }
    }

    const rawPages = pickField(rec, ['page_count', 'number of pages']);
    let pageCount: number | null = null;
    if (rawPages) {
      const parsed = Number(rawPages);
      if (Number.isInteger(parsed) && parsed >= 1) {
        pageCount = parsed;
      }
    }

    const rawCurrentPage = pickField(rec, ['current_page']);
    let currentPage = 0;
    if (rawCurrentPage) {
      const parsed = Number(rawCurrentPage);
      if (Number.isInteger(parsed) && parsed >= 0) {
        currentPage =
          pageCount !== null ? Math.min(parsed, pageCount) : parsed;
      }
    } else if (status === 'Finished' && pageCount !== null) {
      currentPage = pageCount;
    }

    const rawYear = pickField(rec, [
      'published_year',
      'year published',
      'original publication year',
      'year',
    ]);
    let year: number | null = null;
    if (rawYear) {
      const parsed = Number(rawYear.slice(0, 4));
      if (Number.isInteger(parsed)) year = parsed;
    }

    const startedAt = normalizeDate(pickField(rec, ['started_at']));
    const finishedAt = normalizeDate(pickField(rec, ['finished_at', 'date read']));
    const rawNotes = pickField(rec, ['notes', 'my review']);
    const notes = rawNotes ? rawNotes.slice(0, 2000) : null;

    const { error } = await supabase.from('books').insert({
      user_id: user.id,
      title,
      author,
      year,
      status,
      rating,
      page_count: pageCount,
      current_page: currentPage,
      started_at: startedAt,
      finished_at: finishedAt,
      notes,
    });

    if (error) {
      failed.push({ row: rowNumber, reason: error.message });
    } else {
      seenKeys.add(dedupeKey);
      added += 1;
    }
  }

  return NextResponse.json({ added, duplicates, failed });
}
