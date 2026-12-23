import { NextResponse } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';

export async function POST() {
  const { unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse) return unauthorizedResponse;
  return NextResponse.json({ ok: true }, { status: 200 });
}
