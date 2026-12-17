export interface PublicUser {
  id: number;
  full_name: string | null;
  email: string;
}

export type User = PublicUser;

export interface UpdateProfilePayload {
  full_name?: string;
  current_password?: string;
  new_password?: string;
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
  created_at: string;
  updated_at: string;
}

export interface BooksStatsResponse {
  totalCount: number;
  readingCount: number;
  finishedThisYearCount: number;
  readingBooks: Book[];
  recentBooks: Book[];
}

export interface BooksListResponse {
  books: Book[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ListBooksParams {
  status?: BookStatus;
  search?: string;
  page?: number;
  limit?: number;
}

export interface GoogleBookResult {
  google_id: string;
  title: string;
  author: string | null;
  description: string | null;
  cover_url: string | null;
  year: number | null;
  alreadyOnShelf: boolean;
}

export interface CreateBookPayload {
  google_id?: string | null;
  title: string;
  author?: string | null;
  description?: string | null;
  cover_url?: string | null;
  year?: number | null;
  status?: BookStatus;
  rating?: number | null;
  notes?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
}

export interface UpdateBookPayload {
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
}

export interface BookQuote {
  id: number;
  book_id: number;
  user_id: number;
  content: string;
  page_number: number | null;
  created_at: string;
}

export interface CreateQuotePayload {
  content: string;
  page_number?: number | null;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * Performs a credentialed request against the Next.js /api rewrite proxy.
 */
export async function apiRequest<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...init,
    credentials: 'include',
    headers,
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errorMessage =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof (payload as { error?: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : 'Something went wrong. Please try again.';

    throw new ApiError(errorMessage, response.status);
  }

  return payload as T;
}

export const authApi = {
  signup(
    full_name: string,
    email: string,
    password: string
  ): Promise<{ user: PublicUser }> {
    return apiRequest<{ user: PublicUser }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ full_name, email, password }),
    });
  },

  login(email: string, password: string): Promise<{ user: PublicUser }> {
    return apiRequest<{ user: PublicUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  logout(): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    });
  },

  me(): Promise<{ user: PublicUser }> {
    return apiRequest<{ user: PublicUser }>('/api/auth/me', {
      method: 'GET',
    });
  },

  updateProfile(payload: UpdateProfilePayload): Promise<{ user: PublicUser }> {
    return apiRequest<{ user: PublicUser }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
};

export const booksApi = {
  stats(): Promise<BooksStatsResponse> {
    return apiRequest<BooksStatsResponse>('/api/books/stats', {
      method: 'GET',
    });
  },

  list(params: ListBooksParams = {}): Promise<BooksListResponse> {
    const searchParams = new URLSearchParams();
    if (params.status) {
      searchParams.set('status', params.status);
    }
    if (params.search && params.search.trim().length > 0) {
      searchParams.set('search', params.search.trim());
    }
    if (params.page !== undefined) {
      searchParams.set('page', String(params.page));
    }
    if (params.limit !== undefined) {
      searchParams.set('limit', String(params.limit));
    }

    const qs = searchParams.toString();
    const url = qs ? `/api/books?${qs}` : '/api/books';
    return apiRequest<BooksListResponse>(url, { method: 'GET' });
  },

  searchGoogle(query: string): Promise<{ books: GoogleBookResult[] }> {
    return apiRequest<{ books: GoogleBookResult[] }>(
      `/api/books/search?q=${encodeURIComponent(query.trim())}`,
      { method: 'GET' }
    );
  },

  searchDetails(workKey: string): Promise<{ description: string | null }> {
    return apiRequest<{ description: string | null }>(
      `/api/books/search/details?key=${encodeURIComponent(workKey.trim())}`,
      { method: 'GET' }
    );
  },

  create(payload: CreateBookPayload): Promise<{ book: Book }> {
    return apiRequest<{ book: Book }>('/api/books', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  get(id: number): Promise<{ book: Book }> {
    return apiRequest<{ book: Book }>(`/api/books/${id}`, {
      method: 'GET',
    });
  },

  update(id: number, payload: UpdateBookPayload): Promise<{ book: Book }> {
    return apiRequest<{ book: Book }>(`/api/books/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  remove(id: number): Promise<{ deleted: boolean; id: number }> {
    return apiRequest<{ deleted: boolean; id: number }>(`/api/books/${id}`, {
      method: 'DELETE',
    });
  },

  getQuotes(bookId: number): Promise<{ quotes: BookQuote[] }> {
    return apiRequest<{ quotes: BookQuote[] }>(`/api/books/${bookId}/quotes`, {
      method: 'GET',
    });
  },

  addQuote(
    bookId: number,
    payload: CreateQuotePayload
  ): Promise<{ quote: BookQuote }> {
    return apiRequest<{ quote: BookQuote }>(`/api/books/${bookId}/quotes`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteQuote(
    bookId: number,
    quoteId: number
  ): Promise<{ deleted: boolean; id: number }> {
    return apiRequest<{ deleted: boolean; id: number }>(
      `/api/books/${bookId}/quotes/${quoteId}`,
      { method: 'DELETE' }
    );
  },
};
