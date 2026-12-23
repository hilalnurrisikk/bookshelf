import { NextResponse, type NextRequest } from 'next/server';
import {
  buildPublicUser,
  fetchUserProfile,
  requireSupabaseUser,
} from '@/lib/server/auth';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function PATCH(request: NextRequest) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  const newEmail =
    typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const currentPassword =
    typeof body.current_password === 'string' ? body.current_password : '';

  if (!EMAIL_REGEX.test(newEmail)) {
    return NextResponse.json(
      { error: 'Please enter a valid email address' },
      { status: 400 }
    );
  }
  if (!currentPassword) {
    return NextResponse.json(
      { error: 'Current password is required' },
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

  const { data, error } = await supabase.auth.updateUser({ email: newEmail });
  if (error) {
    return NextResponse.json(
      { error: 'Could not update email with that address.' },
      { status: 400 }
    );
  }

  const profile = await fetchUserProfile(supabase, data.user ?? user);
  return NextResponse.json(
    { user: buildPublicUser(data.user ?? user, profile) },
    { status: 200 }
  );
}
