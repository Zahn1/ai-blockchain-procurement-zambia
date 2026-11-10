// Who may act on which tender (audit S2). Procurement officers work only on tenders published by their own
// procuring entity; regulators read across entities but cannot change anything.
import { AuthError } from './auth.js';

/** Throws 403 unless an officer belongs to the procuring entity that published the tender. Other roles pass. */
export function requireOwnEntity(user, tender) {
  if (user?.role !== 'OFFICER') return;
  const publisher = tender?.publishedBy?.entityId ?? null;
  if (!user.entityId || user.entityId !== publisher) {
    throw new AuthError(403, 'This tender belongs to another procuring entity.');
  }
}

/** Prisma filter: the tenders an officer's procuring entity published. */
export const ownEntityTenders = (user) => ({ publishedBy: { entityId: user.entityId ?? '__none__' } });
