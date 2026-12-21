import type {
  BookStatus,
  CreateBookInput,
  CreateQuoteInput,
  UpdateBookInput,
} from '../types';

export const VALID_BOOK_STATUSES: readonly BookStatus[] = [
  'Want to read',
  'Reading',
  'Finished',
];

export const MAX_NOTES_LENGTH = 2000;
export const MAX_QUOTE_LENGTH = 1000;
export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 8;
export const MAX_LIMIT = 100;

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Parses a positive integer from route params or query strings.
 */
export function parsePositiveInt(
  value: unknown,
  fieldName: string
): ValidationResult<number> {
  if (typeof value === 'number') {
    if (Number.isInteger(value) && value >= 1) {
      return { ok: true, data: value };
    }
    return { ok: false, error: `${fieldName} must be a positive integer` };
  }

  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (Number.isSafeInteger(parsed) && parsed >= 1) {
      return { ok: true, data: parsed };
    }
  }

  return { ok: false, error: `${fieldName} must be a positive integer` };
}

function validateTitle(value: unknown): ValidationResult<string> {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return { ok: false, error: 'title is required and must be a non-empty string' };
  }
  return { ok: true, data: value.trim() };
}

function validateStatus(value: unknown): ValidationResult<BookStatus> {
  if (
    typeof value === 'string' &&
    (VALID_BOOK_STATUSES as readonly string[]).includes(value)
  ) {
    return { ok: true, data: value as BookStatus };
  }
  return {
    ok: false,
    error: `status must be one of: ${VALID_BOOK_STATUSES.join(', ')}`,
  };
}

function validateRating(value: unknown): ValidationResult<number | null> {
  if (value === null) {
    return { ok: true, data: null };
  }
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5) {
    return { ok: true, data: value };
  }
  return {
    ok: false,
    error: 'rating must be an integer between 1 and 5, or null',
  };
}

function validateYear(value: unknown): ValidationResult<number | null> {
  if (value === null) {
    return { ok: true, data: null };
  }
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 9999) {
    return { ok: true, data: value };
  }
  return { ok: false, error: 'year must be a valid integer or null' };
}

function validateNullableString(
  value: unknown,
  fieldName: string,
  options: { trimToNull?: boolean; maxLength?: number } = {}
): ValidationResult<string | null> {
  if (value === null) {
    return { ok: true, data: null };
  }
  if (typeof value !== 'string') {
    return { ok: false, error: `${fieldName} must be a string or null` };
  }
  if (options.maxLength !== undefined && value.length > options.maxLength) {
    return {
      ok: false,
      error: `${fieldName} must be at most ${options.maxLength} characters`,
    };
  }
  if (options.trimToNull) {
    const trimmed = value.trim();
    return { ok: true, data: trimmed.length > 0 ? trimmed : null };
  }
  return { ok: true, data: value };
}

function validateIsoDate(
  value: unknown,
  fieldName: string
): ValidationResult<string | null> {
  if (value === null) {
    return { ok: true, data: null };
  }
  if (typeof value !== 'string') {
    return { ok: false, error: `${fieldName} must be a YYYY-MM-DD date string or null` };
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return { ok: true, data: null };
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    return { ok: false, error: `${fieldName} must be in YYYY-MM-DD format` };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return { ok: false, error: `${fieldName} must be a valid calendar date` };
  }
  return { ok: true, data: trimmed };
}

function validatePageCount(value: unknown): ValidationResult<number | null> {
  if (value === null) {
    return { ok: true, data: null };
  }
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1) {
    return { ok: true, data: value };
  }
  return { ok: false, error: 'page_count must be a positive integer or null' };
}

function validateCurrentPage(value: unknown): ValidationResult<number> {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
    return { ok: true, data: value };
  }
  return { ok: false, error: 'current_page must be a non-negative integer' };
}

const OPTIONAL_FIELD_VALIDATORS: {
  [K in Exclude<keyof UpdateBookInput, 'title'>]: (
    value: unknown
  ) => ValidationResult<UpdateBookInput[K]>;
} = {
  google_id: (v) => validateNullableString(v, 'google_id', { trimToNull: true }),
  author: (v) => validateNullableString(v, 'author', { trimToNull: true }),
  description: (v) => validateNullableString(v, 'description'),
  cover_url: (v) => validateNullableString(v, 'cover_url', { trimToNull: true }),
  year: validateYear,
  status: validateStatus,
  rating: validateRating,
  notes: (v) => validateNullableString(v, 'notes', { maxLength: MAX_NOTES_LENGTH }),
  started_at: (v) => validateIsoDate(v, 'started_at'),
  finished_at: (v) => validateIsoDate(v, 'finished_at'),
  page_count: validatePageCount,
  current_page: validateCurrentPage,
};

/**
 * Validates payload for POST /api/books.
 */
export function validateCreateBook(body: unknown): ValidationResult<CreateBookInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }

  const titleResult = validateTitle(body.title);
  if (!titleResult.ok) {
    return titleResult;
  }

  const data: CreateBookInput = {
    google_id: null,
    title: titleResult.data,
    author: null,
    description: null,
    cover_url: null,
    year: null,
    status: 'Want to read',
    rating: null,
    notes: null,
    started_at: null,
    finished_at: null,
    page_count: null,
    current_page: 0,
  };

  for (const key of Object.keys(OPTIONAL_FIELD_VALIDATORS) as Array<
    keyof typeof OPTIONAL_FIELD_VALIDATORS
  >) {
    if (body[key] === undefined) {
      continue;
    }
    const result = OPTIONAL_FIELD_VALIDATORS[key](body[key]);
    if (!result.ok) {
      return result;
    }
    (data as unknown as Record<string, unknown>)[key] = result.data;
  }

  if (data.page_count !== null && data.current_page > data.page_count) {
    return {
      ok: false,
      error: `current_page (${data.current_page}) cannot exceed page_count (${data.page_count})`,
    };
  }

  return { ok: true, data };
}

/**
 * Validates partial payload for PATCH /api/books/:id.
 */
export function validateUpdateBook(body: unknown): ValidationResult<UpdateBookInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }

  const data: UpdateBookInput = {};

  if (body.title !== undefined) {
    const titleResult = validateTitle(body.title);
    if (!titleResult.ok) {
      return titleResult;
    }
    data.title = titleResult.data;
  }

  for (const key of Object.keys(OPTIONAL_FIELD_VALIDATORS) as Array<
    keyof typeof OPTIONAL_FIELD_VALIDATORS
  >) {
    if (body[key] === undefined) {
      continue;
    }
    const result = OPTIONAL_FIELD_VALIDATORS[key](body[key]);
    if (!result.ok) {
      return result;
    }
    (data as unknown as Record<string, unknown>)[key] = result.data;
  }

  if (Object.keys(data).length === 0) {
    return { ok: false, error: 'At least one updatable field must be provided' };
  }

  return { ok: true, data };
}

export interface ListBooksQuery {
  status?: BookStatus;
  search?: string;
  collection_id?: number;
  tag_id?: number;
  tag?: string;
  page: number;
  limit: number;
}

/**
 * Validates query parameters for GET /api/books.
 */
export function validateListBooksQuery(
  query: Record<string, unknown>
): ValidationResult<ListBooksQuery> {
  let status: BookStatus | undefined;
  if (query.status !== undefined && query.status !== '') {
    const statusResult = validateStatus(query.status);
    if (!statusResult.ok) {
      return statusResult;
    }
    status = statusResult.data;
  }

  let search: string | undefined;
  if (query.search !== undefined) {
    if (typeof query.search !== 'string') {
      return { ok: false, error: 'search must be a string' };
    }
    const trimmed = query.search.trim();
    if (trimmed.length > 0) {
      search = trimmed;
    }
  }

  let collectionId: number | undefined;
  if (query.collection_id !== undefined && query.collection_id !== '') {
    const colResult = parsePositiveInt(query.collection_id, 'collection_id');
    if (!colResult.ok) {
      return colResult;
    }
    collectionId = colResult.data;
  }

  let tagId: number | undefined;
  if (query.tag_id !== undefined && query.tag_id !== '') {
    const tagIdResult = parsePositiveInt(query.tag_id, 'tag_id');
    if (!tagIdResult.ok) {
      return tagIdResult;
    }
    tagId = tagIdResult.data;
  }

  let tag: string | undefined;
  if (query.tag !== undefined) {
    if (typeof query.tag !== 'string') {
      return { ok: false, error: 'tag must be a string' };
    }
    const normalized = query.tag.trim().toLowerCase();
    if (normalized.length > 0) {
      tag = normalized;
    }
  }

  let page = DEFAULT_PAGE;
  if (query.page !== undefined && query.page !== '') {
    const pageResult = parsePositiveInt(query.page, 'page');
    if (!pageResult.ok) {
      return pageResult;
    }
    page = pageResult.data;
  }

  let limit = DEFAULT_LIMIT;
  if (query.limit !== undefined && query.limit !== '') {
    const limitResult = parsePositiveInt(query.limit, 'limit');
    if (!limitResult.ok) {
      return limitResult;
    }
    if (limitResult.data > MAX_LIMIT) {
      return { ok: false, error: `limit must be at most ${MAX_LIMIT}` };
    }
    limit = limitResult.data;
  }

  return {
    ok: true,
    data: {
      status,
      search,
      collection_id: collectionId,
      tag_id: tagId,
      tag,
      page,
      limit,
    },
  };
}

/**
 * Validates payload for POST /api/books/:id/quotes.
 */
export function validateCreateQuote(
  body: unknown
): ValidationResult<CreateQuoteInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }

  if (typeof body.content !== 'string' || body.content.trim().length === 0) {
    return { ok: false, error: 'content is required and must be a non-empty string' };
  }

  const trimmedContent = body.content.trim();
  if (trimmedContent.length > MAX_QUOTE_LENGTH) {
    return {
      ok: false,
      error: `content must be at most ${MAX_QUOTE_LENGTH} characters`,
    };
  }

  let pageNumber: number | null = null;
  if (body.page_number !== undefined && body.page_number !== null && body.page_number !== '') {
    const pageResult = parsePositiveInt(body.page_number, 'page_number');
    if (!pageResult.ok) {
      return pageResult;
    }
    pageNumber = pageResult.data;
  }

  return {
    ok: true,
    data: {
      content: trimmedContent,
      page_number: pageNumber,
    },
  };
}

const MAX_TAG_LENGTH = 50;

/**
 * Validates payload for PUT /api/books/:id/collections.
 */
export function validateSetBookCollections(
  body: unknown
): ValidationResult<number[]> {
  if (!isPlainObject(body) || !Array.isArray(body.collection_ids)) {
    return { ok: false, error: 'collection_ids must be an array of integers' };
  }

  const ids: number[] = [];
  for (const item of body.collection_ids) {
    const parsed = parsePositiveInt(item, 'collection_ids');
    if (!parsed.ok) {
      return { ok: false, error: 'collection_ids must contain positive integers' };
    }
    ids.push(parsed.data);
  }

  return { ok: true, data: Array.from(new Set(ids)) };
}

/**
 * Validates payload for POST /api/books/:id/tags.
 */
export function validateAddTag(body: unknown): ValidationResult<string> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }
  if (typeof body.name !== 'string' || body.name.trim().length === 0) {
    return { ok: false, error: 'Tag name is required' };
  }
  const normalized = body.name.trim().toLowerCase();
  if (normalized.length > MAX_TAG_LENGTH) {
    return {
      ok: false,
      error: `Tag name must be at most ${MAX_TAG_LENGTH} characters`,
    };
  }
  return { ok: true, data: normalized };
}
