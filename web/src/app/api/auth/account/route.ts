import { NextResponse, type NextRequest } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { requireSupabaseUser } from '@/lib/server/auth';
import { extractBookCoverStoragePath } from '@/lib/server/booksHelpers';

export async function DELETE(request: NextRequest) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  const confirmation =
    typeof body.confirmation === 'string' ? body.confirmation : '';
  const currentPassword =
    typeof body.current_password === 'string' ? body.current_password : '';

  if (confirmation !== 'DELETE') {
    return NextResponse.json(
      { error: 'Please type DELETE to confirm account deletion' },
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

  // Delete user's uploaded cover images from Supabase Storage
  const { data: userBooks } = await supabase
    .from('books')
    .select('cover_url')
    .eq('user_id', user.id);

  const storagePaths = (userBooks ?? [])
    .map((b) => extractBookCoverStoragePath(b.cover_url))
    .filter((p): p is string => Boolean(p));

  if (storagePaths.length > 0) {
    await supabase.storage.from('book-covers').remove(storagePaths);
  }

  // Delete user-owned rows (RLS scoped)
  await supabase.from('reading_goals').delete().eq('user_id', user.id);
  await supabase.from('collections').delete().eq('user_id', user.id);
  await supabase.from('tags').delete().eq('user_id', user.id);
  await supabase.from('books').delete().eq('user_id', user.id);

  // If service role key is configured, permanently remove auth.users record too
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (serviceRoleKey && supabaseUrl) {
    const admin = createAdminClient(supabaseUrl, serviceRoleKey);
    await admin.auth.admin.deleteUser(user.id);
  }

  await supabase.auth.signOut();
  return NextResponse.json({ deleted: true }, { status: 200 });
}
