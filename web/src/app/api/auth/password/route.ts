import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';

export async function PATCH(request: NextRequest) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  const currentPassword =
    typeof body.current_password === 'string' ? body.current_password : '';
  const newPassword =
    typeof body.new_password === 'string' ? body.new_password : '';

  if (!currentPassword) {
    return NextResponse.json(
      { error: 'Current password is required' },
      { status: 400 }
    );
  }
  if (newPassword.length < 8) {
    return NextResponse.json(
      { error: 'New password must be at least 8 characters' },
      { status: 400 }
    );
  }

  const { error: verifyErr } = await supabase.auth.signInWithPassword({
    email: user.email!,
    password: currentPassword,
  });
  if (verifyErr) {
    return NextResponse.json(
      { error: 'Current password is incorrect' },
      { status: 401 }
    );
  }

  const { error: updateErr } = await supabase.auth.updateUser({
    password: newPassword,
  });
  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 400 });
  }

  // Sign out other devices/sessions while keeping current session active
  await supabase.auth.signOut({ scope: 'others' }).catch(() => {});

  return NextResponse.json({ ok: true }, { status: 200 });
}
