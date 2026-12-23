-- ============================================================================
-- Bookshelf — Supabase (PostgreSQL + Auth + RLS + Storage) Schema
-- Run this entire script in the Supabase SQL Editor.
-- Safe to re-run (uses IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Helper Trigger Function: updated_at
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. Profiles (extends auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  share_enabled boolean not null default false,
  share_token text,
  openai_api_key_encrypted text,
  openai_api_key_last4 text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_profiles_share_token
  on public.profiles (share_token)
  where share_token is not null;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Automatically create a profile row whenever a new user signs up in Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 3. Books
-- ----------------------------------------------------------------------------
create table if not exists public.books (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  google_id text,
  title text not null check (length(trim(title)) > 0),
  author text,
  description text,
  cover_url text,
  year integer,
  status text not null default 'Want to read'
    check (status in ('Want to read', 'Reading', 'Finished')),
  rating integer
    check (rating is null or (rating >= 1 and rating <= 5)),
  notes text
    check (notes is null or char_length(notes) <= 2000),
  started_at date,
  finished_at date,
  page_count integer check (page_count is null or page_count >= 1),
  current_page integer not null default 0 check (current_page >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_books_current_page_lte_page_count
    check (page_count is null or current_page <= page_count)
);

create unique index if not exists idx_books_user_google
  on public.books (user_id, google_id)
  where google_id is not null;

create index if not exists idx_books_user_status
  on public.books (user_id, status);

create index if not exists idx_books_user_created
  on public.books (user_id, created_at desc, id desc);

drop trigger if exists trg_books_updated_at on public.books;
create trigger trg_books_updated_at
  before update on public.books
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Book Quotes
-- ----------------------------------------------------------------------------
create table if not exists public.book_quotes (
  id bigint generated always as identity primary key,
  book_id bigint not null references public.books(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null
    check (length(trim(content)) > 0 and char_length(content) <= 1000),
  page_number integer check (page_number is null or page_number >= 1),
  created_at timestamptz not null default now()
);

create index if not exists idx_book_quotes_book_user
  on public.book_quotes (book_id, user_id, created_at desc, id desc);

-- ----------------------------------------------------------------------------
-- 5. Collections & Book-Collections Join Table
-- ----------------------------------------------------------------------------
create table if not exists public.collections (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default now()
);

create unique index if not exists idx_collections_user_name_lower
  on public.collections (user_id, lower(name));

create index if not exists idx_collections_user
  on public.collections (user_id);

create table if not exists public.book_collections (
  book_id bigint not null references public.books(id) on delete cascade,
  collection_id bigint not null references public.collections(id) on delete cascade,
  primary key (book_id, collection_id)
);

create index if not exists idx_book_collections_collection
  on public.book_collections (collection_id);

-- ----------------------------------------------------------------------------
-- 6. Tags & Book-Tags Join Table
-- ----------------------------------------------------------------------------
create table if not exists public.tags (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  unique (user_id, name)
);

create index if not exists idx_tags_user
  on public.tags (user_id);

create table if not exists public.book_tags (
  book_id bigint not null references public.books(id) on delete cascade,
  tag_id bigint not null references public.tags(id) on delete cascade,
  primary key (book_id, tag_id)
);

create index if not exists idx_book_tags_tag
  on public.book_tags (tag_id);

-- ----------------------------------------------------------------------------
-- 7. Reading Goals
-- ----------------------------------------------------------------------------
create table if not exists public.reading_goals (
  user_id uuid not null references auth.users(id) on delete cascade,
  year integer not null check (year >= 1900 and year <= 2999),
  target_books integer not null default 12 check (target_books >= 1 and target_books <= 1000),
  primary key (user_id, year)
);

-- ----------------------------------------------------------------------------
-- 8. Row Level Security (RLS) Policies
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.books enable row level security;
alter table public.book_quotes enable row level security;
alter table public.collections enable row level security;
alter table public.book_collections enable row level security;
alter table public.tags enable row level security;
alter table public.book_tags enable row level security;
alter table public.reading_goals enable row level security;

-- Profiles: users can only read/update their own profile
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Books: full CRUD only for own rows
drop policy if exists "books_select_own" on public.books;
create policy "books_select_own"
  on public.books for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "books_insert_own" on public.books;
create policy "books_insert_own"
  on public.books for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "books_update_own" on public.books;
create policy "books_update_own"
  on public.books for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "books_delete_own" on public.books;
create policy "books_delete_own"
  on public.books for delete
  to authenticated
  using (auth.uid() = user_id);

-- Book Quotes: full CRUD only for own quotes on own books
drop policy if exists "book_quotes_select_own" on public.book_quotes;
create policy "book_quotes_select_own"
  on public.book_quotes for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "book_quotes_insert_own" on public.book_quotes;
create policy "book_quotes_insert_own"
  on public.book_quotes for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "book_quotes_delete_own" on public.book_quotes;
create policy "book_quotes_delete_own"
  on public.book_quotes for delete
  to authenticated
  using (auth.uid() = user_id);

-- Collections: full CRUD only for own collections
drop policy if exists "collections_select_own" on public.collections;
create policy "collections_select_own"
  on public.collections for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "collections_insert_own" on public.collections;
create policy "collections_insert_own"
  on public.collections for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "collections_update_own" on public.collections;
create policy "collections_update_own"
  on public.collections for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "collections_delete_own" on public.collections;
create policy "collections_delete_own"
  on public.collections for delete
  to authenticated
  using (auth.uid() = user_id);

-- Book-Collections Join Table: enforce ownership of BOTH book and collection
drop policy if exists "book_collections_select_own" on public.book_collections;
create policy "book_collections_select_own"
  on public.book_collections for select
  to authenticated
  using (
    exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "book_collections_insert_own" on public.book_collections;
create policy "book_collections_insert_own"
  on public.book_collections for insert
  to authenticated
  with check (
    exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
    and exists (
      select 1 from public.collections c
      where c.id = collection_id and c.user_id = auth.uid()
    )
  );

drop policy if exists "book_collections_delete_own" on public.book_collections;
create policy "book_collections_delete_own"
  on public.book_collections for delete
  to authenticated
  using (
    exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

-- Tags: full CRUD only for own tags
drop policy if exists "tags_select_own" on public.tags;
create policy "tags_select_own"
  on public.tags for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "tags_insert_own" on public.tags;
create policy "tags_insert_own"
  on public.tags for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "tags_delete_own" on public.tags;
create policy "tags_delete_own"
  on public.tags for delete
  to authenticated
  using (auth.uid() = user_id);

-- Book-Tags Join Table: enforce ownership of BOTH book and tag
drop policy if exists "book_tags_select_own" on public.book_tags;
create policy "book_tags_select_own"
  on public.book_tags for select
  to authenticated
  using (
    exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

drop policy if exists "book_tags_insert_own" on public.book_tags;
create policy "book_tags_insert_own"
  on public.book_tags for insert
  to authenticated
  with check (
    exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
    and exists (
      select 1 from public.tags t
      where t.id = tag_id and t.user_id = auth.uid()
    )
  );

drop policy if exists "book_tags_delete_own" on public.book_tags;
create policy "book_tags_delete_own"
  on public.book_tags for delete
  to authenticated
  using (
    exists (
      select 1 from public.books b
      where b.id = book_id and b.user_id = auth.uid()
    )
  );

-- Reading Goals: full CRUD only for own goals
drop policy if exists "reading_goals_select_own" on public.reading_goals;
create policy "reading_goals_select_own"
  on public.reading_goals for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "reading_goals_insert_own" on public.reading_goals;
create policy "reading_goals_insert_own"
  on public.reading_goals for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "reading_goals_update_own" on public.reading_goals;
create policy "reading_goals_update_own"
  on public.reading_goals for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "reading_goals_delete_own" on public.reading_goals;
create policy "reading_goals_delete_own"
  on public.reading_goals for delete
  to authenticated
  using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 9. Public Shelf Sharing (Token-gated, Read-Only, Privacy-Preserving RPC)
--    Instead of opening SELECT on public.books to `anon` (which could expose
--    private columns like notes, rating, or user_id), this SECURITY DEFINER
--    function validates the share token and projects ONLY:
--      title, author, cover_url, status + status counts.
--    Returns NULL if the token is invalid or sharing is disabled.
-- ----------------------------------------------------------------------------
create or replace function public.get_public_shelf(
  p_token text,
  p_status text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_id uuid;
  v_normalized_status text;
  v_counts jsonb;
  v_books jsonb;
begin
  if p_token is null or length(trim(p_token)) < 8 then
    return null;
  end if;

  select id
    into v_owner_id
  from public.profiles
  where share_token = trim(p_token)
    and share_enabled = true;

  if v_owner_id is null then
    return null;
  end if;

  if p_status is not null and length(trim(p_status)) > 0 then
    case lower(trim(p_status))
      when 'all' then v_normalized_status := null;
      when 'want to read' then v_normalized_status := 'Want to read';
      when 'want_to_read' then v_normalized_status := 'Want to read';
      when 'reading' then v_normalized_status := 'Reading';
      when 'finished' then v_normalized_status := 'Finished';
      else
        raise exception 'Invalid status filter' using errcode = '22023';
    end case;
  end if;

  select jsonb_build_object(
    'total', count(*),
    'want_to_read', count(*) filter (where status = 'Want to read'),
    'reading', count(*) filter (where status = 'Reading'),
    'finished', count(*) filter (where status = 'Finished')
  )
    into v_counts
  from public.books
  where user_id = v_owner_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'title', b.title,
        'author', b.author,
        'cover_url', b.cover_url,
        'status', b.status
      )
      order by b.created_at desc, b.id desc
    ),
    '[]'::jsonb
  )
    into v_books
  from public.books b
  where b.user_id = v_owner_id
    and (v_normalized_status is null or b.status = v_normalized_status);

  return jsonb_build_object(
    'counts', v_counts,
    'books', v_books
  );
end;
$$;

revoke all on function public.get_public_shelf(text, text) from public;
grant execute on function public.get_public_shelf(text, text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 10. Supabase Storage: Book Covers Bucket + RLS Policies
--     Files are stored under `<user_id>/<uuid>.<ext>`.
--     Public read is allowed so covers render on shared shelves, while
--     insert/update/delete are strictly restricted to the owning user's folder.
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'book-covers',
  'book-covers',
  true,
  2097152, -- 2 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "book_covers_public_read" on storage.objects;
create policy "book_covers_public_read"
  on storage.objects for select
  to public
  using (bucket_id = 'book-covers');

drop policy if exists "book_covers_insert_own" on storage.objects;
create policy "book_covers_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'book-covers'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "book_covers_update_own" on storage.objects;
create policy "book_covers_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'book-covers'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'book-covers'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "book_covers_delete_own" on storage.objects;
create policy "book_covers_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'book-covers'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
