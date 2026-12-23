import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';

const WORK_KEY_REGEX = /^\/works\/[A-Za-z0-9_-]+$/;

export async function GET(request: NextRequest) {
  const { unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse) return unauthorizedResponse;

  const key = request.nextUrl.searchParams.get('key')?.trim() ?? '';
  if (!WORK_KEY_REGEX.test(key)) {
    return NextResponse.json({ error: 'Invalid work key' }, { status: 400 });
  }

  try {
    const res = await fetch(`https://openlibrary.org${key}.json`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return NextResponse.json({ description: null });
    }
    const data = (await res.json()) as {
      description?: string | { value?: string };
    };
    const description =
      typeof data.description === 'string'
        ? data.description.trim() || null
        : typeof data.description === 'object' &&
            data.description !== null &&
            typeof data.description.value === 'string'
          ? data.description.value.trim() || null
          : null;

    return NextResponse.json({ description });
  } catch {
    return NextResponse.json({ description: null });
  }
}
