import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';

interface OpenLibraryDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  first_sentence?: string | string[] | { value?: string };
  subtitle?: string;
}

function extractDescription(doc: OpenLibraryDoc): string | null {
  if (typeof doc.first_sentence === 'string' && doc.first_sentence.trim()) {
    return doc.first_sentence.trim();
  }
  if (Array.isArray(doc.first_sentence) && typeof doc.first_sentence[0] === 'string') {
    const trimmed = doc.first_sentence[0].trim();
    if (trimmed) return trimmed;
  }
  if (
    typeof doc.first_sentence === 'object' &&
    doc.first_sentence !== null &&
    !Array.isArray(doc.first_sentence) &&
    typeof doc.first_sentence.value === 'string' &&
    doc.first_sentence.value.trim()
  ) {
    return doc.first_sentence.value.trim();
  }
  if (typeof doc.subtitle === 'string' && doc.subtitle.trim()) {
    return doc.subtitle.trim();
  }
  return null;
}

export async function GET(request: NextRequest) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const q = request.nextUrl.searchParams.get('q')?.trim() ?? '';
  if (!q) {
    return NextResponse.json(
      { error: 'Search query (q) is required' },
      { status: 400 }
    );
  }

  try {
    const url = new URL('https://openlibrary.org/search.json');
    url.searchParams.set('q', q);
    url.searchParams.set('limit', '10');
    url.searchParams.set(
      'fields',
      'key,title,author_name,first_publish_year,cover_i,first_sentence,subtitle'
    );

    const res = await fetch(url.toString(), {
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: 'Book search service is temporarily unavailable.' },
        { status: 502 }
      );
    }

    const payload = (await res.json()) as { docs?: OpenLibraryDoc[] };
    const docs = Array.isArray(payload.docs) ? payload.docs : [];

    const transformed = docs
      .filter((doc) => typeof doc.key === 'string' && typeof doc.title === 'string' && doc.title.trim())
      .map((doc) => ({
        google_id: doc.key!,
        title: doc.title!.trim(),
        author:
          Array.isArray(doc.author_name) && doc.author_name.length > 0
            ? doc.author_name.join(', ')
            : null,
        description: extractDescription(doc),
        cover_url:
          typeof doc.cover_i === 'number'
            ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
            : null,
        year:
          typeof doc.first_publish_year === 'number'
            ? doc.first_publish_year
            : null,
      }));

    const googleIds = transformed.map((b) => b.google_id);
    const { data: existing } =
      googleIds.length > 0
        ? await supabase
            .from('books')
            .select('google_id')
            .eq('user_id', user.id)
            .in('google_id', googleIds)
        : { data: [] };

    const onShelfSet = new Set(
      (existing ?? []).map((r) => String(r.google_id))
    );

    return NextResponse.json({
      books: transformed.map((b) => ({
        ...b,
        alreadyOnShelf: onShelfSet.has(b.google_id),
      })),
    });
  } catch {
    return NextResponse.json(
      { error: 'Could not reach book search service. Please try again.' },
      { status: 502 }
    );
  }
}
