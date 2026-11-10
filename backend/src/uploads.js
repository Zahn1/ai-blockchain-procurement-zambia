// File uploads (audit S5): at most 10 MB, one file, and only the document types procurement uses.
import path from 'node:path';
import multer from 'multer';
import { AuthError } from './auth.js';

export const MAX_UPLOAD_MB = 10;
export const ALLOWED_TYPES = ['.pdf', '.docx', '.xlsx', '.zip', '.txt'];

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter(_req, file, done) {
    const ext = path.extname(file.originalname ?? '').toLowerCase();
    if (ALLOWED_TYPES.includes(ext)) return done(null, true);
    return done(new AuthError(415, `This type of file cannot be uploaded. Use one of: ${ALLOWED_TYPES.map((t) => t.slice(1).toUpperCase()).join(', ')}.`));
  },
});

/** The status and wording for a rejected upload or request body, or null if the error is something else. */
export function requestError(err) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return [413, `The file is larger than ${MAX_UPLOAD_MB} MB.`];
    return [400, 'Attach one file only, in the field the form expects.'];
  }
  if (err?.type === 'entity.parse.failed') return [400, 'The request could not be read: it is not valid JSON.'];
  if (err?.type === 'entity.too.large') return [413, 'The request is too large.'];
  return null;
}
