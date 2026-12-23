import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { requireSupabaseUser } from '@/lib/server/auth';
import {
  MAX_COVER_BYTES,
  detectImageType,
  extractBookCoverStoragePath,
} from '@/lib/server/booksHelpers';
import type { Book } from '@/lib/api';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { supabase, user, unauthorizedResponse } = await requireSupabaseUser();
  if (unauthorizedResponse || !user) return unauthorizedResponse!;

  const { id: rawId } = await context.params;
  const bookId = Number.parseInt(rawId, 10);
  if (!Number.isInteger(bookId) || bookId <= 0) {
    return NextResponse.json({ error: 'Book not found' }, { status: 404 });
  }

  const { data: existing } = await supabase
    .from('books')
    .select('id, cover_url')
    .eq('id', bookId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: 'Book not found' }, { status: 404 });
  }

  const formData = await request.formData().catch(() => null);
  const file = formData?.get('cover');
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: 'Please attach a cover image file.' },
      { status: 400 }
    );
  }

  if (file.size === 0 || file.size > MAX_COVER_BYTES) {
    return NextResponse.json(
      { error: 'Cover image must be 2 MB or smaller.' },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const detected = detectImageType(buffer);
  if (!detected) {
    return NextResponse.json(
      { error: 'Only valid JPEG, PNG, and WebP images are supported.' },
      { status: 400 }
    );
  }

  const storagePath = `${user.id}/${crypto.randomUUID()}.${detected.ext}`;
  const { error: uploadError } = await supabase.storage
    .from('book-covers')
    .upload(storagePath, buffer, {
      contentType: detected.mime,
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json(
      { error: uploadError.message || 'Could not upload cover image.' },
      { status: 500 }
    );
  }

  const { data: publicUrlData } = supabase.storage
    .from('book-covers')
    .getPublicUrl(storagePath);

  const { data: updated, error: updateError } = await supabase
    .from('books')
    .update({ cover_url: publicUrlData.publicUrl })
    .eq('id', bookId)
    .eq('user_id', user.id)
    .select('*')
    .single();

  if (updateError || !updated) {
    await supabase.storage.from('book-covers').remove([storagePath]);
    return NextResponse.json(
      { error: updateError?.message ?? 'Could not save cover URL.' },
      { status: 500 }
    );
  }

  // Clean up previous uploaded cover from Supabase Storage
  const oldStoragePath = extractBookCoverStoragePath(existing.cover_url);
  if (oldStoragePath && oldStoragePath !== storagePath) {
    await supabase.storage.from('book-covers').remove([oldStoragePath]);
  }

  return NextResponse.json({ book: updated as Book }, { status: 200 });
}
