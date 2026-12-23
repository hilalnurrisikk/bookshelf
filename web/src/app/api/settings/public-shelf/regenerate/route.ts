import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';

export async function POST() {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const newToken = crypto.randomBytes(12).toString('base64url');

  const { error } = await supabase
    .from('profiles')
    .upsert(
      {
        id: user.id,
        share_enabled: true,
        share_token: newToken,
      },
      { onConflict: 'id' }
    );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({
    enabled: true,
    token: newToken,
  });
}
