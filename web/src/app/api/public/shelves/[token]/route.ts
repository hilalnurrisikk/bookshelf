import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token: rawToken } = await context.params;
  const token = rawToken?.trim() ?? '';
  if (!token || token.length < 8) {
    return NextResponse.json({ error: 'Shelf not found' }, { status: 404 });
  }

  const statusParam = request.nextUrl.searchParams.get('status');
  const supabase = await createClient();

  const { data, error } = await supabase.rpc('get_public_shelf', {
    p_token: token,
    p_status: statusParam && statusParam.trim() ? statusParam.trim() : null,
  });

  if (error) {
    if (error.code === '22023') {
      return NextResponse.json({ error: 'Invalid status filter' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Shelf not found' }, { status: 404 });
  }

  if (!data) {
    return NextResponse.json({ error: 'Shelf not found' }, { status: 404 });
  }

  return NextResponse.json(data, { status: 200 });
}
