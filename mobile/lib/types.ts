export type BookStatus = 'Want to read' | 'Reading' | 'Finished';

export const BOOK_STATUSES: readonly BookStatus[] = [
  'Want to read',
  'Reading',
  'Finished',
] as const;

export interface Profile {
  id: string;
  full_name: string | null;
  share_enabled: boolean;
  share_token: string | null;
  created_at: string;
  updated_at: string;
}

export interface Book {
  id: number;
  user_id: string;
  google_id: string | null;
  title: string;
  author: string | null;
  description: string | null;
  cover_url: string | null;
  year: number | null;
  status: BookStatus;
  rating: number | null;
  notes: string | null;
  started_at: string | null;
  finished_at: string | null;
  page_count: number | null;
  current_page: number;
  created_at: string;
  updated_at: string;
}

export interface ReadingGoal {
  user_id: string;
  year: number;
  target_books: number;
}

export interface BookQuote {
  id: number;
  book_id: number;
  user_id: string;
  content: string;
  page_number: number | null;
  created_at: string;
}

export interface Collection {
  id: number;
  user_id: string;
  name: string;
  created_at: string;
}

export interface Tag {
  id: number;
  user_id: string;
  name: string;
}

export interface BookCollectionRow {
  book_id: number;
  collection_id: number;
}

export interface BookTagRow {
  book_id: number;
  tag_id: number;
}
