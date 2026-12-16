const OPEN_LIBRARY_SEARCH_ENDPOINT = 'https://openlibrary.org/search.json';
const OPEN_LIBRARY_FIELDS =
  'key,title,author_name,first_publish_year,cover_i,first_sentence,subtitle';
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

interface RawOpenLibraryDoc {
  key?: unknown;
  title?: unknown;
  author_name?: unknown;
  first_publish_year?: unknown;
  cover_i?: unknown;
  first_sentence?: unknown;
  subtitle?: unknown;
}

function parseYear(firstPublishYear: unknown): number | null {
  if (
    typeof firstPublishYear === 'number' &&
    Number.isInteger(firstPublishYear) &&
    firstPublishYear >= 0 &&
    firstPublishYear <= 9999
  ) {
    return firstPublishYear;
  }
  if (typeof firstPublishYear === 'string') {
    const prefix = firstPublishYear.trim().slice(0, 4);
    if (/^\d{4}$/.test(prefix)) {
      return Number(prefix);
    }
  }
  return null;
}

function buildCoverUrl(coverId: unknown): string | null {
  if (typeof coverId === 'number' && Number.isInteger(coverId) && coverId > 0) {
    return `https://covers.openlibrary.org/b/id/${coverId}-M.jpg`;
  }
  return null;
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

function extractDescription(doc: RawOpenLibraryDoc): string | null {
  if (typeof doc.first_sentence === 'string' && doc.first_sentence.trim().length > 0) {
    return doc.first_sentence.trim();
  }
  if (Array.isArray(doc.first_sentence)) {
    const first = doc.first_sentence.find(
      (entry): entry is string => typeof entry === 'string' && entry.trim().length > 0
    );
    if (first) {
      return first.trim();
    }
  }
  if (typeof doc.subtitle === 'string' && doc.subtitle.trim().length > 0) {
    return doc.subtitle.trim();
  }
  return null;
}

function mapOpenLibraryDoc(doc: RawOpenLibraryDoc): GoogleBookSearchResult | null {
  if (typeof doc.key !== 'string' || doc.key.trim().length === 0) {
    return null;
  }

  if (typeof doc.title !== 'string' || doc.title.trim().length === 0) {
    return null;
  }

  return {
    google_id: doc.key.trim(),
    title: doc.title.trim(),
    author: normalizeAuthors(doc.author_name),
    description: extractDescription(doc),
    cover_url: buildCoverUrl(doc.cover_i),
    year: parseYear(doc.first_publish_year),
  };
}

/**
 * Searches Open Library Search API and normalizes results to the existing bookshelf contract.
 */
export async function searchGoogleBooks(
  query: string,
  options: SearchGoogleBooksOptions = {}
): Promise<GoogleBookSearchResult[]> {
  const url = new URL(OPEN_LIBRARY_SEARCH_ENDPOINT);
  url.searchParams.set('q', query);
  url.searchParams.set('limit', String(MAX_RESULTS));
  url.searchParams.set('fields', OPEN_LIBRARY_FIELDS);

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchFn = options.fetchFn ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchFn(url.toString(), { signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new GoogleBooksError('Book search request timed out');
    }
    throw new GoogleBooksError('Failed to reach Open Library API');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new GoogleBooksError(`Open Library API responded with status ${response.status}`);
  }

  let data: { docs?: unknown };
  try {
    data = (await response.json()) as { docs?: unknown };
  } catch {
    throw new GoogleBooksError('Invalid response received from Open Library API');
  }

  if (!Array.isArray(data.docs)) {
    return [];
  }

  return data.docs
    .map((doc) => mapOpenLibraryDoc((doc ?? {}) as RawOpenLibraryDoc))
    .filter((item): item is GoogleBookSearchResult => item !== null);
}
