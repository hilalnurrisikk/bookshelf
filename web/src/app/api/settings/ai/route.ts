import { NextResponse } from 'next/server';
import { fetchUserProfile, requireSupabaseUser } from '@/lib/server/auth';

export async function GET() {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const profile = await fetchUserProfile(supabase, user);
  const hasApiKey = Boolean(
    profile.openai_api_key_encrypted && profile.openai_api_key_last4
  );

  return NextResponse.json({
    chatgpt_connected: false,
    chatgpt_email: null,
    has_api_key: hasApiKey,
    api_key_last4: hasApiKey ? profile.openai_api_key_last4 : null,
    active_mode: hasApiKey ? 'api_key' : 'none',
  });
}
