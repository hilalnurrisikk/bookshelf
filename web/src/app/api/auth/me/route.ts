import { NextResponse } from 'next/server';
import {
  buildPublicUser,
  fetchUserProfile,
  requireSupabaseUser,
} from '@/lib/server/auth';

export async function GET() {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const profile = await fetchUserProfile(supabase, user);
  return NextResponse.json(
    { user: buildPublicUser(user, profile) },
    { status: 200 }
  );
}
