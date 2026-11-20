// Presentation mode (off by default; DEMO_MODE=on). For a live presentation of the prototype, an administrator who has
// logged in normally (password and one-time code) can log in the named demo accounts in one step, instead of typing
// seven passwords and codes. It never applies to other accounts, and every session it issues is in the audit log.
import express from 'express';
import { AuthError } from './auth.js';
import { wrap } from './http.js';

export const DEMO_ACCOUNTS = ['officer@moh.test', 'grace@alpha.test', 'peter@bravo.test', 'member1@moh.test',
  'member2@moh.test', 'inspector@moh.test', 'regulator@zppa.test'];


export function demoRoutes({ db, auth, demoMode = false, accounts = DEMO_ACCOUNTS }) {
  const r = express.Router();
  // Signed-in users only (audit S8): an outsider is not told that presentation mode is on
  r.get('/demo', auth.requireAuth, (_req, res) => res.json({ demoMode }));
  r.post('/demo/sessions', auth.requireAuth, auth.requireRole('ADMIN'), wrap(async (req, res) => {
    if (!demoMode) throw new AuthError(404, 'Presentation mode is off.');
    const users = await db.user.findMany({ where: { email: { in: accounts }, status: 'ACTIVE' }, include: { supplier: true } });
    const byEmail = new Map(users.map((u) => [u.email, u]));
    const sessions = [];
    for (const email of accounts) if (byEmail.has(email)) sessions.push(await auth.presenterSession(byEmail.get(email), req.user.id, req.ip));
    res.json({ sessions });
  }));
  return r;
}
