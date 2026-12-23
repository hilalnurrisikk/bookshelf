import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GENERIC_MESSAGE =
  "If an account exists for that email, we've sent a password reset link.";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const email =
      typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (EMAIL_REGEX.test(email)) {
      const supabase = await createClient();
      const redirectTo = `${request.nextUrl.origin}/auth/callback?next=/reset-password`;
      await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    }
  } catch {
    // Always return generic 200 to prevent user enumeration
  }

  return NextResponse.json({ message: GENERIC_MESSAGE }, { status: 200 });
}
