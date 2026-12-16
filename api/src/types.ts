export interface UserRow {
  id: number;
  full_name: string | null;
  email: string;
  password_hash: string;
  created_at: string;
}

export interface PublicUser {
  id: number;
  full_name: string | null;
  email: string;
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
}
