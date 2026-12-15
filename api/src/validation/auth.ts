import type { ValidationResult } from './books';

export const MIN_PASSWORD_LENGTH = 8;
const MAX_EMAIL_LENGTH = 254;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AuthCredentials {
  email: string;
  password: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeEmail(value: unknown): ValidationResult<string> {
  if (typeof value !== 'string') {
    return { ok: false, error: 'A valid email address is required' };
  }
  const normalized = value.trim().toLowerCase();
  if (
    normalized.length === 0 ||
    normalized.length > MAX_EMAIL_LENGTH ||
    !EMAIL_REGEX.test(normalized)
  ) {
    return { ok: false, error: 'A valid email address is required' };
  }
  return { ok: true, data: normalized };
}

/**
 * Validates payload for POST /api/auth/signup.
 */
export function validateSignupInput(
  body: unknown
): ValidationResult<AuthCredentials> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }

  const emailResult = normalizeEmail(body.email);
  if (!emailResult.ok) {
    return emailResult;
  }

  if (typeof body.password !== 'string' || body.password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    };
  }

  return {
    ok: true,
    data: {
      email: emailResult.data,
      password: body.password,
    },
  };
}

/**
 * Validates payload for POST /api/auth/login.
 */
export function validateLoginInput(
  body: unknown
): ValidationResult<AuthCredentials> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }

  const emailResult = normalizeEmail(body.email);
  if (!emailResult.ok) {
    return emailResult;
  }

  if (typeof body.password !== 'string' || body.password.length === 0) {
    return { ok: false, error: 'Password is required' };
  }

  return {
    ok: true,
    data: {
      email: emailResult.data,
      password: body.password,
    },
  };
}
