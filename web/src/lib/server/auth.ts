import { NextResponse } from 'next/server';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

export interface ProfileRow {
  id: string;
  full_name: string | null;
  share_enabled: boolean;
  share_token: string | null;
  openai_api_key_encrypted: string | null;
  openai_api_key_last4: string | null;
}

export async function requireSupabaseUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      supabase,
      user: null,
      unauthorizedResponse: NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      ),
    };
  }

  return { supabase, user, unauthorizedResponse: null };
}

export async function fetchUserProfile(
  supabase: Awaited<ReturnType<typeof createClient>>,
  user: SupabaseUser
): Promise<ProfileRow> {
  const { data } = await supabase
    .from('profiles')
    .select(
      'id, full_name, share_enabled, share_token, openai_api_key_encrypted, openai_api_key_last4'
    )
    .eq('id', user.id)
    .maybeSingle();

  if (data) {
    return data as ProfileRow;
  }

  const metaName =
    typeof user.user_metadata?.full_name === 'string' &&
    user.user_metadata.full_name.trim().length > 0
      ? user.user_metadata.full_name.trim()
      : null;

  await supabase
    .from('profiles')
    .upsert({ id: user.id, full_name: metaName }, { onConflict: 'id' });

  return {
    id: user.id,
    full_name: metaName,
    share_enabled: false,
    share_token: null,
    openai_api_key_encrypted: null,
    openai_api_key_last4: null,
  };
}

export function buildPublicUser(user: SupabaseUser, profile: ProfileRow) {
  const fallbackName =
    typeof user.user_metadata?.full_name === 'string' &&
    user.user_metadata.full_name.trim().length > 0
      ? user.user_metadata.full_name.trim()
      : null;

  return {
    id: user.id,
    full_name: profile.full_name ?? fallbackName,
    email: user.email ?? '',
    has_password: true,
    chatgpt_linked: false,
    chatgpt_email: null,
  };
}
