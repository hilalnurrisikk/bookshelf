import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';

function parseYear(raw: string): number | null {
  if (!/^\d{4}$/.test(raw)) return null;
  const y = Number(raw);
  return y >= 1900 && y <= 2999 ? y : null;
}

function buildGoalResponse(
  year: number,
  targetBooks: number,
  finishedCount: number
) {
  const now = new Date();
  const currentYear = now.getFullYear();
  let expectedByNow = targetBooks;

  if (year > currentYear) {
    expectedByNow = 0;
  } else if (year === currentYear) {
    const startOfYear = new Date(year, 0, 1).getTime();
    const startOfNextYear = new Date(year + 1, 0, 1).getTime();
    const totalDays = (startOfNextYear - startOfYear) / (1000 * 60 * 60 * 24);
    const daysElapsed = Math.max(
      1,
      Math.floor((now.getTime() - startOfYear) / (1000 * 60 * 60 * 24)) + 1
    );
    expectedByNow = Math.floor(targetBooks * (daysElapsed / totalDays));
  }

  const remaining = Math.max(0, targetBooks - finishedCount);
  const onTrack = finishedCount >= expectedByNow;
  let statusMessage = 'You are on track for this year.';

  if (finishedCount >= targetBooks) {
    statusMessage = 'Goal reached! Great reading year.';
  } else if (!onTrack) {
    const behind = expectedByNow - finishedCount;
    statusMessage = `${behind} ${behind === 1 ? 'book' : 'books'} behind schedule — you can catch up!`;
  }

  return {
    year,
    target_books: targetBooks,
    finished_count: finishedCount,
    remaining,
    expected_by_now: expectedByNow,
    on_track: onTrack,
    status_message: statusMessage,
  };
}

async function countFinishedForYear(
  supabase: Awaited<ReturnType<typeof import('@/lib/supabase/server').createClient>>,
  userId: string,
  year: number
): Promise<number> {
  const { data } = await supabase
    .from('books')
    .select('finished_at, updated_at')
    .eq('user_id', userId)
    .eq('status', 'Finished');

  const yearStr = String(year);
  return (data ?? []).filter((b) => {
    const effective = b.finished_at || b.updated_at || '';
    return String(effective).slice(0, 4) === yearStr;
  }).length;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ year: string }> }
) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { year: rawYear } = await context.params;
  const year = parseYear(rawYear);
  if (!year) {
    return NextResponse.json({ error: 'Invalid year' }, { status: 400 });
  }

  const [{ data: goalRow }, finishedCount] = await Promise.all([
    supabase
      .from('reading_goals')
      .select('target_books')
      .eq('user_id', user.id)
      .eq('year', year)
      .maybeSingle(),
    countFinishedForYear(supabase, user.id, year),
  ]);

  const targetBooks = goalRow ? Number(goalRow.target_books) : 12;
  return NextResponse.json(buildGoalResponse(year, targetBooks, finishedCount));
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ year: string }> }
) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { year: rawYear } = await context.params;
  const year = parseYear(rawYear);
  if (!year) {
    return NextResponse.json({ error: 'Invalid year' }, { status: 400 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  const target = Number(body.target_books);
  if (!Number.isInteger(target) || target < 1 || target > 1000) {
    return NextResponse.json(
      { error: 'target_books must be an integer between 1 and 1000' },
      { status: 400 }
    );
  }

  const { error } = await supabase
    .from('reading_goals')
    .upsert(
      { user_id: user.id, year, target_books: target },
      { onConflict: 'user_id,year' }
    );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const finishedCount = await countFinishedForYear(supabase, user.id, year);
  return NextResponse.json(buildGoalResponse(year, target, finishedCount));
}
