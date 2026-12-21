export interface UserRow {
  id: number;
  full_name: string | null;
  email: string;
  password_hash: string;
  has_password: number;
  token_version: number;
  openai_api_key_encrypted: string | null;
  openai_api_key_last4: string | null;
  created_at: string;
}

export interface PublicUser {
  id: number;
  full_name: string | null;
  email: string;
  has_password?: boolean;
  chatgpt_linked?: boolean;
  chatgpt_email?: string | null;
}

export type BookStatus = 'Want to read' | 'Reading' | 'Finished';

export interface Book {
  id: number;
  user_id: number;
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

export interface CreateBookInput {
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
}

export interface UpdateBookInput {
  google_id?: string | null;
  title?: string;
  author?: string | null;
  description?: string | null;
  cover_url?: string | null;
  year?: number | null;
  status?: BookStatus;
  rating?: number | null;
  notes?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
  page_count?: number | null;
  current_page?: number;
}

export interface ReadingGoalResponse {
  year: number;
  target_books: number;
  finished_count: number;
  remaining: number;
  expected_by_now: number;
  on_track: boolean;
  status_message: string;
}

export interface MonthlyStat {
  month: number;
  label: string;
  short: string;
  finished: number;
  added: number;
}

export interface AuthorStat {
  author: string;
  count: number;
}

export interface StatsResponse {
  year: number;
  total_books: number;
  books_finished: number;
  books_added: number;
  pages_read: number;
  average_rating: number | null;
  monthly: MonthlyStat[];
  by_status: {
    finished: number;
    reading: number;
    want_to_read: number;
  };
  top_authors: AuthorStat[];
  available_years: number[];
}

export interface BookQuote {
  id: number;
  book_id: number;
  user_id: number;
  content: string;
  page_number: number | null;
  created_at: string;
}

export interface CreateQuoteInput {
  content: string;
  page_number: number | null;
}

export interface BookCollectionRef {
  id: number;
  name: string;
}

export interface BookTagRef {
  id: number;
  name: string;
}

export interface CollectionSummary {
  id: number;
  user_id: number;
  name: string;
  created_at: string;
  book_count: number;
  cover_urls: string[];
}

export interface TagSummary {
  id: number;
  name: string;
  book_count: number;
}

export interface BookWithRelations extends Book {
  collections: BookCollectionRef[];
  tags: BookTagRef[];
}
