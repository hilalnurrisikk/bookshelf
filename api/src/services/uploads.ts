import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const MAX_COVER_BYTES = 2 * 1024 * 1024;
const LOCAL_UPLOAD_PREFIX = '/api/uploads/';
const SAFE_UPLOAD_FILENAME_REGEX = /^[0-9a-f-]{36}\.(jpg|png|webp)$/i;

export class InvalidCoverError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidCoverError';
  }
}

export interface DetectedImageType {
  ext: 'jpg' | 'png' | 'webp';
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
}

/**
 * Resolves and ensures the upload directory outside the source code directory.
 */
export function resolveUploadDir(customDir?: string): string {
  const dir =
    customDir ??
    process.env.UPLOAD_DIR ??
    path.resolve(process.cwd(), 'data', 'uploads');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Detects JPEG, PNG, or WebP strictly from magic bytes (never trusts filename or MIME header).
 */
export function detectImageType(buffer: Buffer): DetectedImageType | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }

  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  return null;
}

export function isValidUploadFilename(filename: string): boolean {
  return SAFE_UPLOAD_FILENAME_REGEX.test(filename);
}

export function getMimeForUploadFilename(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

/**
 * Validates magic bytes and persists a cover image under a UUID filename.
 */
export function saveCoverBuffer(
  buffer: Buffer,
  uploadDir: string
): { filename: string; coverUrl: string; mime: string } {
  if (buffer.length === 0) {
    throw new InvalidCoverError('Uploaded file is empty');
  }
  if (buffer.length > MAX_COVER_BYTES) {
    throw new InvalidCoverError('Cover image must be 2 MB or smaller');
  }

  const detected = detectImageType(buffer);
  if (!detected) {
    throw new InvalidCoverError(
      'Invalid image file. Only JPEG, PNG, and WebP images are allowed.'
    );
  }

  fs.mkdirSync(uploadDir, { recursive: true });
  const filename = `${crypto.randomUUID()}.${detected.ext}`;
  const fullPath = path.join(uploadDir, filename);
  fs.writeFileSync(fullPath, buffer);

  return {
    filename,
    coverUrl: `${LOCAL_UPLOAD_PREFIX}${filename}`,
    mime: detected.mime,
  };
}

export function extractLocalUploadFilename(
  coverUrl: string | null | undefined
): string | null {
  if (!coverUrl || !coverUrl.startsWith(LOCAL_UPLOAD_PREFIX)) {
    return null;
  }
  const filename = coverUrl.slice(LOCAL_UPLOAD_PREFIX.length);
  return isValidUploadFilename(filename) ? filename : null;
}

/**
 * Deletes a previously uploaded local cover file if present on disk.
 */
export function deleteLocalCoverIfPresent(
  coverUrl: string | null | undefined,
  uploadDir: string
): void {
  const filename = extractLocalUploadFilename(coverUrl);
  if (!filename) return;

  const fullPath = path.join(uploadDir, filename);
  try {
    fs.unlinkSync(fullPath);
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: unknown }).code === 'ENOENT'
    ) {
      return;
    }
    throw err;
  }
}
