import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';
import { encryptSecret } from '@/lib/server/encryption';

export async function PUT(request: NextRequest) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  const rawKey = typeof body.api_key === 'string' ? body.api_key.trim() : '';

  if (rawKey.length < 10 || /\s/.test(rawKey)) {
    return NextResponse.json(
      { error: 'Please enter a valid API key (at least 10 characters, no spaces).' },
      { status: 400 }
    );
  }

  const encrypted = encryptSecret(rawKey);
  const last4 = rawKey.slice(-4);

  const { error } = await supabase
    .from('profiles')
    .upsert(
      {
        id: user.id,
        openai_api_key_encrypted: encrypted,
        openai_api_key_last4: last4,
      },
      { onConflict: 'id' }
    );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({
    chatgpt_connected: false,
    chatgpt_email: null,
    has_api_key: true,
    api_key_last4: last4,
    active_mode: 'api_key',
  });
}

export async function DELETE() {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { error } = await supabase
    .from('profiles')
    .update({
      openai_api_key_encrypted: null,
      openai_api_key_last4: null,
    })
    .eq('id', user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({
    chatgpt_connected: false,
    chatgpt_email: null,
    has_api_key: false,
    api_key_last4: null,
    active_mode: 'none',
  });
}
