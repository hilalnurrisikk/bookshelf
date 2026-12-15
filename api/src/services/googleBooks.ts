const GOOGLE_BOOKS_ENDPOINT = 'https://www.googleapis.com/books/v1/volumes';
const MAX_RESULTS = 10;
const DEFAULT_TIMEOUT_MS = 8000;

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit
) => Promise<Response>;

export interface GoogleBookSearchResult {
  google_id: string;
  title: string;
  author: string | null;
  description: string | null;
  cover_url: string | null;
  year: number | null;
}

export interface SearchGoogleBooksOptions {
  apiKey?: string;
  timeoutMs?: number;
  fetchFn?: FetchLike;
}

export class GoogleBooksError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleBooksError';
  }
}

interface RawGoogleVolume {
  id?: unknown;
  volumeInfo?: {
    title?: unknown;
    authors?: unknown;
    description?: unknown;
    publishedDate?: unknown;
    imageLinks?: {
      thumbnail?: unknown;
    };
  };
}

function parseYear(publishedDate: unknown): number | null {
  if (typeof publishedDate !== 'string') {
    return null;
  }
  const prefix = publishedDate.trim().slice(0, 4);
  if (!/^\d{4}$/.test(prefix)) {
    return null;
  }
  return Number(prefix);
}

function normalizeCoverUrl(thumbnail: unknown): string | null {
  if (typeof thumbnail !== 'string') {
    return null;
  }
  const trimmed = thumbnail.trim();
  if (trimmed.length === 0) {
    return null;
  }
  return trimmed.replace(/^http:\/\//i, 'https://');
}

function normalizeAuthors(authors: unknown): string | null {
  if (!Array.isArray(authors)) {
    return null;
  }
  const validAuthors = authors
    .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
    .map((a) => a.trim());
  return validAuthors.length > 0 ? validAuthors.join(', ') : null;
}

function mapVolumeItem(item: RawGoogleVolume): GoogleBookSearchResult | null {
  if (typeof item.id !== 'string' || item.id.trim().length === 0) {
    return null;
  }

  const info = item.volumeInfo;
  if (!info || typeof info.title !== 'string' || info.title.trim().length === 0) {
    return null;
  }

  const description =
    typeof info.description === 'string' && info.description.trim().length > 0
      ? info.description
      : null;

  return {
    google_id: item.id.trim(),
    title: info.title.trim(),
    author: normalizeAuthors(info.authors),
    description,
    cover_url: normalizeCoverUrl(info.imageLinks?.thumbnail),
    year: parseYear(info.publishedDate),
  };
}

/**
 * Searches Google Books Volumes API and normalizes results for the bookshelf client.
 */
export async function searchGoogleBooks(
  query: string,
  options: SearchGoogleBooksOptions = {}
): Promise<GoogleBookSearchResult[]> {
  const url = new URL(GOOGLE_BOOKS_ENDPOINT);
  url.searchParams.set('q', query);
  url.searchParams.set('maxResults', String(MAX_RESULTS));

  const apiKey = options.apiKey ?? process.env.GOOGLE_BOOKS_API_KEY;
  if (apiKey && apiKey.trim().length > 0) {
    url.searchParams.set('key', apiKey.trim());
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchFn = options.fetchFn ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchFn(url.toString(), { signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new GoogleBooksError('Google Books request timed out');
    }
    throw new GoogleBooksError('Failed to reach Google Books API');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new GoogleBooksError(`Google Books API responded with status ${response.status}`);
  }

  let data: { items?: unknown };
  try {
    data = (await response.json()) as { items?: unknown };
  } catch {
    throw new GoogleBooksError('Invalid response received from Google Books API');
  }

  if (!Array.isArray(data.items)) {
    return [];
  }

  return data.items
    .map((item) => mapVolumeItem((item ?? {}) as RawGoogleVolume))
    .filter((item): item is GoogleBookSearchResult => item !== null);
}
