import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';
import { env } from '../config/env.js';
import { AppError, badRequest } from '../lib/errors.js';
import { sha256Hex } from '../lib/security.js';
import { logger } from '../lib/logger.js';

const SLIP_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const STATEMENT_MIME_TO_EXT: Record<string, string> = {
  'application/pdf': '.pdf',
  'text/csv': '.csv',
  'text/plain': '.csv',
  'application/csv': '.csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-excel': '.xlsx',
};

function memoryUploader(maxBytes: number, allowed: string[], field = 'file') {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1, fields: 20 },
    fileFilter: (_req, file, cb) => {
      if (!allowed.includes(file.mimetype)) {
        cb(new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', `Unsupported MIME type: ${file.mimetype}`));
        return;
      }
      cb(null, true);
    },
  }).single(field);
}

export const slipUpload = memoryUploader(env.maxSlipBytes, Object.keys(SLIP_MIME_TO_EXT));
export const statementUpload = memoryUploader(
  env.maxStatementBytes,
  Object.keys(STATEMENT_MIME_TO_EXT),
);

export interface StoredFile {
  absolutePath: string;
  relativePath: string;
  mime: string;
  size: number;
  sha256: string;
  originalName: string;
}

function safeExtension(originalName: string): string {
  const ext = path.extname(originalName).toLowerCase();
  return /^\.[a-z0-9]{1,6}$/.test(ext) ? ext : '';
}

/**
 * Validates the real file content (magic bytes), then writes it to disk with a
 * random UUID name. The user-supplied filename is never used as a path, which
 * removes any path-traversal surface.
 */
export async function persistUpload(
  file: Express.Multer.File,
  kind: 'slip' | 'statement',
): Promise<StoredFile> {
  if (!file || !file.buffer?.length) throw badRequest('No file received (expected multipart field "file")');

  const mimeMap = kind === 'slip' ? SLIP_MIME_TO_EXT : STATEMENT_MIME_TO_EXT;
  let mime = file.mimetype;
  let ext = mimeMap[mime] ?? '';

  const sniffed = await fileTypeFromBuffer(file.buffer).catch(() => undefined);

  if (kind === 'slip') {
    if (!sniffed || !['image/jpeg', 'image/png', 'image/webp'].includes(sniffed.mime)) {
      throw new AppError(
        415,
        'UNSUPPORTED_MEDIA_TYPE',
        'File content is not a valid JPG, PNG or WebP image',
      );
    }
    mime = sniffed.mime;
    ext = SLIP_MIME_TO_EXT[mime]!;
  } else {
    if (sniffed?.mime === 'application/pdf') {
      mime = 'application/pdf';
      ext = '.pdf';
    } else if (
      sniffed?.mime === 'application/zip' ||
      sniffed?.mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ) {
      mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      ext = '.xlsx';
    } else if (!sniffed) {
      // Plain-text CSV has no magic bytes: require CSV/plain mime + text content.
      const looksText = !file.buffer.subarray(0, 512).includes(0);
      const declared = mimeMap[mime];
      if (!looksText || !declared) {
        throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'File is not a readable CSV, XLSX or PDF');
      }
      mime = 'text/csv';
      ext = '.csv';
    } else {
      throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'File is not a readable CSV, XLSX or PDF');
    }
  }

  if (!ext) ext = safeExtension(file.originalname) || '.bin';

  const dir = path.resolve(env.UPLOAD_DIR, kind === 'slip' ? 'slips' : 'statements');
  await fs.mkdir(dir, { recursive: true });

  const filename = `${crypto.randomUUID()}${ext}`;
  const absolutePath = path.join(dir, filename);
  if (!absolutePath.startsWith(dir + path.sep)) {
    throw badRequest('Invalid upload path');
  }

  await fs.writeFile(absolutePath, file.buffer, { mode: 0o640 });

  const sha256 = sha256Hex(file.buffer);
  logger.info({ kind, mime, size: file.buffer.length, sha256 }, 'file stored');

  return {
    absolutePath,
    relativePath: `${kind === 'slip' ? 'slips' : 'statements'}/${filename}`,
    mime,
    size: file.buffer.length,
    sha256,
    originalName: path.basename(file.originalname).slice(0, 200),
  };
}

/** Resolves a stored relative path safely inside UPLOAD_DIR (path-traversal guard). */
export function resolveStoredPath(relativePath: string): string {
  const root = path.resolve(env.UPLOAD_DIR);
  const target = path.resolve(root, relativePath);
  if (target !== root && !target.startsWith(root + path.sep)) {
    throw badRequest('Invalid file path');
  }
  return target;
}
