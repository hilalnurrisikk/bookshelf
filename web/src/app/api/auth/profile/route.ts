import { NextResponse, type NextRequest } from 'next/server';
import {
  buildPublicUser,
  fetchUserProfile,
  requireSupabaseUser,
} from '@/lib/server/auth';

export async function PATCH(request: NextRequest) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;

  const hasFullName = body.full_name !== undefined;
  const hasNewPassword =
    typeof body.new_password === 'string' && body.new_password.length > 0;

  if (!hasFullName && !hasNewPassword) {
    return NextResponse.json(
      { error: 'No profile changes provided' },
      { status: 400 }
    );
  }

  let updatedFullName: string | undefined;
  if (hasFullName) {
    const trimmed =
      typeof body.full_name === 'string' ? body.full_name.trim() : '';
    if (!trimmed) {
      return NextResponse.json(
        { error: 'Full name cannot be empty' },
        { status: 400 }
      );
    }
    updatedFullName = trimmed;
  }

  if (hasNewPassword) {
    const currentPassword =
      typeof body.current_password === 'string' ? body.current_password : '';
    const newPassword = String(body.new_password);

    if (!currentPassword) {
      return NextResponse.json(
        { error: 'Current password is required to set a new password' },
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

    const { error: pwErr } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (pwErr) {
      return NextResponse.json({ error: pwErr.message }, { status: 400 });
    }
  }

  if (updatedFullName !== undefined) {
    await supabase
      .from('profiles')
      .upsert(
        { id: user.id, full_name: updatedFullName },
        { onConflict: 'id' }
      );
    await supabase.auth.updateUser({ data: { full_name: updatedFullName } });
  }

  const profile = await fetchUserProfile(supabase, user);
  return NextResponse.json(
    {
      user: buildPublicUser(user, {
        ...profile,
        full_name: updatedFullName ?? profile.full_name,
      }),
    },
    { status: 200 }
  );
}
