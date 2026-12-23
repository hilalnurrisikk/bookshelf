import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { fetchUserProfile, requireSupabaseUser } from '@/lib/server/auth';

function generateShareToken(): string {
  return crypto.randomBytes(12).toString('base64url');
}

export async function GET() {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const profile = await fetchUserProfile(supabase, user);
  return NextResponse.json({
    enabled: Boolean(profile.share_enabled),
    token: profile.share_token,
  });
}

export async function PATCH(request: NextRequest) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  if (typeof body.enabled !== 'boolean') {
    return NextResponse.json(
      { error: 'enabled must be a boolean' },
      { status: 400 }
    );
  }

  const profile = await fetchUserProfile(supabase, user);
  let token = profile.share_token;

  if (body.enabled && !token) {
    token = generateShareToken();
  }

  const { error } = await supabase
    .from('profiles')
    .upsert(
      {
        id: user.id,
        share_enabled: body.enabled,
        share_token: token,
      },
      { onConflict: 'id' }
    );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({
    enabled: body.enabled,
    token,
  });
}
