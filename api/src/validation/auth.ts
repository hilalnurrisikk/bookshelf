import type { ValidationResult } from './books';

export const MIN_PASSWORD_LENGTH = 8;
const MAX_EMAIL_LENGTH = 254;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AuthCredentials {
  email: string;
  password: string;
}

export interface SignupInput extends AuthCredentials {
  full_name: string;
}

export interface UpdateProfileInput {
  full_name?: string;
  current_password?: string;
  new_password?: string;
}

export interface ChangeEmailInput {
  email: string;
  current_password: string;
}

export interface ChangePasswordInput {
  current_password: string;
  new_password: string;
}

export interface DeleteAccountInput {
  confirmation: string;
  current_password: string;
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
): ValidationResult<SignupInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }

  if (typeof body.full_name !== 'string' || body.full_name.trim().length === 0) {
    return { ok: false, error: 'Full name is required' };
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
      full_name: body.full_name.trim(),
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

/**
 * Validates payload for PATCH /api/auth/profile.
 */
export function validateUpdateProfileInput(
  body: unknown
): ValidationResult<UpdateProfileInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }

  const data: UpdateProfileInput = {};

  if (body.full_name !== undefined) {
    if (typeof body.full_name !== 'string' || body.full_name.trim().length === 0) {
      return { ok: false, error: 'Full name cannot be empty' };
    }
    data.full_name = body.full_name.trim();
  }

  const hasNewPassword =
    body.new_password !== undefined && body.new_password !== '';

  if (hasNewPassword) {
    if (
      typeof body.new_password !== 'string' ||
      body.new_password.length < MIN_PASSWORD_LENGTH
    ) {
      return {
        ok: false,
        error: `New password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      };
    }

    if (
      typeof body.current_password !== 'string' ||
      body.current_password.length === 0
    ) {
      return {
        ok: false,
        error: 'Current password is required to change your password',
      };
    }

    data.current_password = body.current_password;
    data.new_password = body.new_password;
  }

  if (data.full_name === undefined && data.new_password === undefined) {
    return { ok: false, error: 'At least one profile change must be provided' };
  }

  return { ok: true, data };
}

/**
 * Validates payload for PATCH /api/auth/email.
 */
export function validateChangeEmailInput(
  body: unknown
): ValidationResult<ChangeEmailInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }

  const emailResult = normalizeEmail(body.email);
  if (!emailResult.ok) {
    return emailResult;
  }

  if (
    typeof body.current_password !== 'string' ||
    body.current_password.length === 0
  ) {
    return { ok: false, error: 'Current password is required' };
  }

  return {
    ok: true,
    data: {
      email: emailResult.data,
      current_password: body.current_password,
    },
  };
}

/**
 * Validates payload for PATCH /api/auth/password.
 */
export function validateChangePasswordInput(
  body: unknown
): ValidationResult<ChangePasswordInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }

  if (
    typeof body.current_password !== 'string' ||
    body.current_password.length === 0
  ) {
    return { ok: false, error: 'Current password is required' };
  }

  if (
    typeof body.new_password !== 'string' ||
    body.new_password.length < MIN_PASSWORD_LENGTH
  ) {
    return {
      ok: false,
      error: `New password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    };
  }

  return {
    ok: true,
    data: {
      current_password: body.current_password,
      new_password: body.new_password,
    },
  };
}

/**
 * Validates payload for DELETE /api/auth/account.
 */
export function validateDeleteAccountInput(
  body: unknown
): ValidationResult<DeleteAccountInput> {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }

  if (body.confirmation !== 'DELETE') {
    return { ok: false, error: 'Please type DELETE to confirm account deletion' };
  }

  if (
    typeof body.current_password !== 'string' ||
    body.current_password.length === 0
  ) {
    return { ok: false, error: 'Current password is required' };
  }

  return {
    ok: true,
    data: {
      confirmation: 'DELETE',
      current_password: body.current_password,
    },
  };
}
