export interface IsbnBookMetadata {
  isbn: string;
  title: string;
  author: string | null;
  pageCount: number | null;
  year: number | null;
  coverUrl: string | null;
  source: 'Open Library' | 'Google Books';
}

interface OpenLibrarySearchDoc {
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  number_of_pages_median?: number;
}

interface OpenLibraryEdition {
  title?: string;
  number_of_pages?: number;
  publish_date?: string;
  covers?: number[];
  by_statement?: string;
}

interface GoogleBooksVolume {
  volumeInfo?: {
    title?: string;
    authors?: string[];
    pageCount?: number;
    publishedDate?: string;
    imageLinks?: {
      thumbnail?: string;
      smallThumbnail?: string;
    };
  };
}

function parseYear(raw?: string | number | null): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw)) return raw;
  if (typeof raw === 'string') {
    const match = /\b(1[5-9]\d{2}|20\d{2})\b/.exec(raw);
    if (match) return Number(match[1]);
  }
  return null;
}

async function lookupOpenLibrary(
  isbn: string
): Promise<IsbnBookMetadata | null> {
  try {
    const searchUrl =
      `https://openlibrary.org/search.json?isbn=${encodeURIComponent(isbn)}` +
      `&limit=1&fields=title,author_name,first_publish_year,cover_i,number_of_pages_median`;
    const searchRes = await fetch(searchUrl);
    if (searchRes.ok) {
      const payload = (await searchRes.json()) as {
        docs?: OpenLibrarySearchDoc[];
      };
      const doc = payload.docs?.[0];
      if (doc?.title?.trim()) {
        return {
          isbn,
          title: doc.title.trim(),
          author:
            Array.isArray(doc.author_name) && doc.author_name.length > 0
              ? doc.author_name.slice(0, 2).join(', ')
              : null,
          pageCount:
            typeof doc.number_of_pages_median === 'number' &&
            doc.number_of_pages_median > 0
              ? doc.number_of_pages_median
              : null,
          year: parseYear(doc.first_publish_year),
          coverUrl:
            typeof doc.cover_i === 'number'
              ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
              : `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(isbn)}-M.jpg?default=false`,
          source: 'Open Library',
        };
      }
    }

    // Fallback to Open Library direct edition JSON endpoint
    const editionRes = await fetch(
      `https://openlibrary.org/isbn/${encodeURIComponent(isbn)}.json`
    );
    if (editionRes.ok) {
      const edition = (await editionRes.json()) as OpenLibraryEdition;
      if (edition?.title?.trim()) {
        const coverId =
          Array.isArray(edition.covers) && edition.covers.length > 0
            ? edition.covers[0]
            : null;
        return {
          isbn,
          title: edition.title.trim(),
          author: edition.by_statement?.trim() || null,
          pageCount:
            typeof edition.number_of_pages === 'number' &&
            edition.number_of_pages > 0
              ? edition.number_of_pages
              : null,
          year: parseYear(edition.publish_date),
          coverUrl: coverId
            ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg`
            : null,
          source: 'Open Library',
        };
      }
    }
  } catch {
    // Fall through to Google Books
  }

  return null;
}

async function lookupGoogleBooks(
  isbn: string
): Promise<IsbnBookMetadata | null> {
  try {
    const url = `https://www.googleapis.com/books/v1/volumes?q=isbn:${encodeURIComponent(isbn)}&maxResults=1`;
    const res = await fetch(url);
    if (!res.ok) return null;

    const payload = (await res.json()) as { items?: GoogleBooksVolume[] };
    const info = payload.items?.[0]?.volumeInfo;
    if (!info?.title?.trim()) return null;

    const rawThumb =
      info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail || null;
    const coverUrl = rawThumb
      ? rawThumb.replace(/^http:\/\//i, 'https://')
      : null;

    return {
      isbn,
      title: info.title.trim(),
      author:
        Array.isArray(info.authors) && info.authors.length > 0
          ? info.authors.slice(0, 2).join(', ')
          : null,
      pageCount:
        typeof info.pageCount === 'number' && info.pageCount > 0
          ? info.pageCount
          : null,
      year: parseYear(info.publishedDate),
      coverUrl,
      source: 'Google Books',
    };
  } catch {
    return null;
  }
}

/**
 * Looks up a scanned ISBN via Open Library first, falling back to Google Books
 * for broader Turkish & international book coverage.
 */
export async function lookupBookByIsbn(
  rawBarcode: string
): Promise<IsbnBookMetadata | null> {
  const isbn = rawBarcode.replace(/[^0-9Xx]/g, '').toUpperCase();
  if (isbn.length < 8) return null;

  const openLib = await lookupOpenLibrary(isbn);
  if (openLib) return openLib;

  return lookupGoogleBooks(isbn);
}
