// Small helpers shared by every routes file (audit C5).
import { AuthError } from './auth.js';

/** Lets an async route handler pass its errors to Express's error handler. */
export const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);

/** An error with an HTTP status and a message the user can act on. */
export const fail = (status, message) => new AuthError(status, message);

/** Paging (audit C5): `?page=` (from 1) and `?pageSize=` (default 25, at most 100). Null when no page is asked for,
 *  so callers that want the whole list keep getting a plain array. */
export function paging(query) {
  if (query.page === undefined) return null;
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const pageSize = Math.min(100, Math.max(1, Math.floor(Number(query.pageSize)) || 25));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

/** The response for one page: `{ items, total, page, pageSize }`. */
export const pageOf = (items, total, p) => ({ items, total, page: p.page, pageSize: p.pageSize });
