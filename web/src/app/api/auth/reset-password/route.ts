import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  const newPassword =
    typeof body.newPassword === 'string'
      ? body.newPassword
      : typeof body.new_password === 'string'
        ? body.new_password
        : '';

  if (newPassword.length < 8) {
    return NextResponse.json(
      { error: 'New password must be at least 8 characters.' },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: 'This password reset link is invalid or has expired.' },
      { status: 400 }
    );
  }

  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) {
    return NextResponse.json(
      { error: 'This password reset link is invalid or has expired.' },
      { status: 400 }
    );
  }

  await supabase.auth.signOut({ scope: 'global' }).catch(() => {});

  return NextResponse.json(
    {
      ok: true,
      message: 'Your password has been updated. You can log in now.',
    },
    { status: 200 }
  );
}
