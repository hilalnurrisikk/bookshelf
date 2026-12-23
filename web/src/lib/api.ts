export interface PublicUser {
  id: string | number;
  full_name: string | null;
  email: string;
  has_password?: boolean;
  chatgpt_linked?: boolean;
  chatgpt_email?: string | null;
}

export type User = PublicUser;

export interface UpdateProfilePayload {
  full_name?: string;
  current_password?: string;
  new_password?: string;
}

export type BookStatus = 'Want to read' | 'Reading' | 'Finished';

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
  user_id: string | number;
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

export interface Book {
  id: number;
  user_id: string | number;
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
  collections?: BookCollectionRef[];
  tags?: BookTagRef[];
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

export interface StatsPageResponse {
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
  collection_id?: number;
  tag_id?: number;
  tag?: string;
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
  page_count?: number | null;
  current_page?: number;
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
  page_count?: number | null;
  current_page?: number;
}

export interface BookQuote {
  id: number;
  book_id: number;
  user_id: string | number;
  content: string;
  page_number: number | null;
  created_at: string;
}

export interface CreateQuotePayload {
  content: string;
  page_number?: number | null;
}

export interface CsvImportFailure {
  row: number;
  reason: string;
}

export interface CsvImportSummary {
  added: number;
  duplicates: number;
  failed: CsvImportFailure[];
}

export interface ShareSettingsResponse {
  enabled: boolean;
  token: string | null;
}

export interface PublicShelfBook {
  title: string;
  author: string | null;
  cover_url: string | null;
  status: BookStatus;
}

export interface PublicShelfResponse {
  owner_name?: string;
  counts: {
    total: number;
    want_to_read: number;
    reading: number;
    finished: number;
  };
  books: PublicShelfBook[];
}

export type AiActiveMode = 'chatgpt' | 'api_key' | 'none';

export interface AiSettingsStatus {
  chatgpt_connected: boolean;
  chatgpt_email: string | null;
  has_api_key: boolean;
  api_key_last4: string | null;
  active_mode: AiActiveMode;
}

export interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  lookedUp?: string[];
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
  const isFormData =
    typeof FormData !== 'undefined' && init.body instanceof FormData;
  if (init.body !== undefined && !isFormData && !headers.has('Content-Type')) {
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

  changeEmail(
    email: string,
    current_password: string
  ): Promise<{ user: PublicUser }> {
    return apiRequest<{ user: PublicUser }>('/api/auth/email', {
      method: 'PATCH',
      body: JSON.stringify({ email, current_password }),
    });
  },

  changePassword(
    current_password: string,
    new_password: string
  ): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>('/api/auth/password', {
      method: 'PATCH',
      body: JSON.stringify({ current_password, new_password }),
    });
  },

  deleteAccount(
    confirmation: string,
    current_password: string
  ): Promise<{ deleted: boolean }> {
    return apiRequest<{ deleted: boolean }>('/api/auth/account', {
      method: 'DELETE',
      body: JSON.stringify({ confirmation, current_password }),
    });
  },

  disconnectChatGpt(mode?: 'plan_only'): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>('/api/auth/chatgpt/disconnect', {
      method: 'POST',
      body: JSON.stringify(mode ? { mode } : {}),
    });
  },

  forgotPassword(email: string): Promise<{ message: string }> {
    return apiRequest<{ message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  resetPassword(
    token: string,
    newPassword: string
  ): Promise<{ ok: boolean; message: string }> {
    return apiRequest<{ ok: boolean; message: string }>(
      '/api/auth/reset-password',
      {
        method: 'POST',
        body: JSON.stringify({ token, newPassword }),
      }
    );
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
    if (params.collection_id !== undefined) {
      searchParams.set('collection_id', String(params.collection_id));
    }
    if (params.tag_id !== undefined) {
      searchParams.set('tag_id', String(params.tag_id));
    }
    if (params.tag && params.tag.trim().length > 0) {
      searchParams.set('tag', params.tag.trim().toLowerCase());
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

  setCollections(
    bookId: number,
    collection_ids: number[]
  ): Promise<{ collections: BookCollectionRef[] }> {
    return apiRequest<{ collections: BookCollectionRef[] }>(
      `/api/books/${bookId}/collections`,
      {
        method: 'PUT',
        body: JSON.stringify({ collection_ids }),
      }
    );
  },

  addTag(
    bookId: number,
    name: string
  ): Promise<{ tag: BookTagRef; tags: BookTagRef[] }> {
    return apiRequest<{ tag: BookTagRef; tags: BookTagRef[] }>(
      `/api/books/${bookId}/tags`,
      {
        method: 'POST',
        body: JSON.stringify({ name }),
      }
    );
  },

  removeTag(
    bookId: number,
    tagId: number
  ): Promise<{ deleted: boolean; id: number }> {
    return apiRequest<{ deleted: boolean; id: number }>(
      `/api/books/${bookId}/tags/${tagId}`,
      { method: 'DELETE' }
    );
  },

  uploadCover(bookId: number, file: File): Promise<{ book: Book }> {
    const formData = new FormData();
    formData.append('cover', file);
    return apiRequest<{ book: Book }>(`/api/books/${bookId}/cover`, {
      method: 'POST',
      body: formData,
    });
  },

  importCsv(file: File): Promise<CsvImportSummary> {
    const formData = new FormData();
    formData.append('file', file);
    return apiRequest<CsvImportSummary>('/api/books/import', {
      method: 'POST',
      body: formData,
    });
  },

  exportCsvUrl: '/api/books/export',
};

export const collectionsApi = {
  list(): Promise<{ collections: CollectionSummary[] }> {
    return apiRequest<{ collections: CollectionSummary[] }>('/api/collections', {
      method: 'GET',
    });
  },

  create(name: string): Promise<{ collection: CollectionSummary }> {
    return apiRequest<{ collection: CollectionSummary }>('/api/collections', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },

  rename(id: number, name: string): Promise<{ collection: CollectionSummary }> {
    return apiRequest<{ collection: CollectionSummary }>(
      `/api/collections/${id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      }
    );
  },

  remove(id: number): Promise<{ deleted: boolean; id: number }> {
    return apiRequest<{ deleted: boolean; id: number }>(
      `/api/collections/${id}`,
      { method: 'DELETE' }
    );
  },
};

export const tagsApi = {
  list(): Promise<{ tags: TagSummary[] }> {
    return apiRequest<{ tags: TagSummary[] }>('/api/tags', {
      method: 'GET',
    });
  },
};

export const goalsApi = {
  get(year: number): Promise<ReadingGoalResponse> {
    return apiRequest<ReadingGoalResponse>(`/api/goals/${year}`, {
      method: 'GET',
    });
  },

  update(year: number, target_books: number): Promise<ReadingGoalResponse> {
    return apiRequest<ReadingGoalResponse>(`/api/goals/${year}`, {
      method: 'PUT',
      body: JSON.stringify({ target_books }),
    });
  },
};

export const statsApi = {
  get(year?: number): Promise<StatsPageResponse> {
    const url = year !== undefined ? `/api/stats?year=${year}` : '/api/stats';
    return apiRequest<StatsPageResponse>(url, { method: 'GET' });
  },
};

export const shareApi = {
  get(): Promise<ShareSettingsResponse> {
    return apiRequest<ShareSettingsResponse>('/api/settings/public-shelf', {
      method: 'GET',
    });
  },

  setEnabled(enabled: boolean): Promise<ShareSettingsResponse> {
    return apiRequest<ShareSettingsResponse>('/api/settings/public-shelf', {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    });
  },

  regenerate(): Promise<ShareSettingsResponse> {
    return apiRequest<ShareSettingsResponse>(
      '/api/settings/public-shelf/regenerate',
      {
        method: 'POST',
      }
    );
  },
};

export const publicShelfApi = {
  get(token: string, status?: BookStatus): Promise<PublicShelfResponse> {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    return apiRequest<PublicShelfResponse>(
      `/api/public/shelves/${encodeURIComponent(token)}${qs}`,
      { method: 'GET' }
    );
  },
};

export const aiSettingsApi = {
  get(): Promise<AiSettingsStatus> {
    return apiRequest<AiSettingsStatus>('/api/settings/ai', {
      method: 'GET',
    });
  },

  saveKey(api_key: string): Promise<AiSettingsStatus> {
    return apiRequest<AiSettingsStatus>('/api/settings/ai/key', {
      method: 'PUT',
      body: JSON.stringify({ api_key }),
    });
  },

  removeKey(): Promise<AiSettingsStatus> {
    return apiRequest<AiSettingsStatus>('/api/settings/ai/key', {
      method: 'DELETE',
    });
  },
};
