// Routes for sign-in (3.5.1) and the administrator's user and procuring-entity management.
import express from 'express';
import { hashPassword, publicUser, MIN_PASSWORD, PHONE, AuthError } from './auth.js';
import { wrap, paging, pageOf } from './http.js';

// Chapter 3 roles: 3.5.1 (administrator, officer, bidder, regulator), 3.5.5 (committee), 3.5.6 (inspector).
// Bidders (SUPPLIER) are not created here: they register themselves and are verified against PACRA and ZRA (3.5.2).
const ROLES = ['ADMIN', 'OFFICER', 'COMMITTEE', 'INSPECTOR', 'REGULATOR'];
const STATUSES = ['ACTIVE', 'SUSPENDED'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE = /^[A-Z0-9]{2,12}$/;

const bad = (message) => new AuthError(400, message);

export function authRoutes({ db, auth, committeeIdentities = [], inspectorIdentities = [], regulatorIdentities = [] }) {
  // Committee members and inspectors each sign ledger transactions with their own enrolled identity
  const pools = { COMMITTEE: committeeIdentities, INSPECTOR: inspectorIdentities, REGULATOR: regulatorIdentities };
  const signsOwnTransactions = (role) => role in pools;
  async function freeIdentity(role) {
    const taken = new Set((await db.user.findMany({ where: { fabricIdentity: { not: null } } })).map((u) => u.fabricIdentity));
    const free = pools[role].find((id) => !taken.has(id));
    if (!free) throw bad(`Every enrolled ${role.toLowerCase()} ledger identity is in use. Enrol another with the certificate authority first.`);
    return free;
  }

  const r = express.Router();

  // Sign-in
  r.post('/auth/login', wrap(async (req, res) => {
    res.json(await auth.login(req.body.email, req.body.password, req.ip));
  }));
  r.post('/auth/setup', wrap(async (req, res) => {
    res.json(await auth.confirmSetup(req.body.stepToken, req.body.code, req.ip));
  }));
  r.post('/auth/code', wrap(async (req, res) => {
    res.json(await auth.verifyCode(req.body.stepToken, req.body.code, req.ip));
  }));
  r.get('/auth/me', auth.requireAuth, (req, res) => res.json(publicUser(req.user)));

  // Sign out: the session ends on the server too, on every device (audit S4)
  r.post('/auth/logout', auth.requireAuth, wrap(async (req, res) => {
    await auth.endSessions(req.user.id);
    await auth.audit(req.user.id, 'logout', null, req.ip);
    res.status(204).end();
  }));

  // Change your own password (audit S4, U2). Other sessions end; this one gets a new token.
  r.post('/auth/password', auth.requireAuth, wrap(async (req, res) => {
    res.json(await auth.changePassword(req.user, req.body.currentPassword, req.body.newPassword, req.ip));
  }));

  // Administrator only from here
  const admin = [auth.requireAuth, auth.requireRole('ADMIN')];

  r.get('/admin/users', admin, wrap(async (req, res) => {
    const p = paging(req.query); // ?page= gives { items, total } (audit C5)
    const users = await db.user.findMany({ orderBy: { createdAt: 'desc' }, include: { entity: true, supplier: true },
      ...(p ? { skip: p.skip, take: p.take } : {}) });
    const items = users.map((u) => ({ ...publicUser(u), entity: u.entity?.code ?? null }));
    res.json(p ? pageOf(items, await db.user.count(), p) : items);
  }));

  r.post('/admin/users', admin, wrap(async (req, res) => {
    const { email, name, role, password, entityId } = req.body;
    const phone = String(req.body.phone ?? '').replace(/\s/g, '') || null;
    if (phone && !PHONE.test(phone)) throw bad('Give the mobile number in international format, e.g. +260971234567.');
    const clean = String(email ?? '').trim().toLowerCase();
    if (!EMAIL.test(clean)) throw bad('Enter a valid email address.');
    if (!String(name ?? '').trim()) throw bad('Enter the person\'s name.');
    if (role === 'SUPPLIER') throw bad('Bidders register themselves so PACRA and ZRA can verify their company.');
    if (!ROLES.includes(role)) throw bad('Choose a role.');
    if (String(password ?? '').length < MIN_PASSWORD) throw bad(`The starting password must be at least ${MIN_PASSWORD} characters.`);
    if (role === 'OFFICER' && !entityId) throw bad('A procurement officer must belong to a procuring entity.');
    if (entityId && !(await db.procuringEntity.findUnique({ where: { id: entityId } }))) throw bad('Unknown procuring entity.');
    if (await db.user.findUnique({ where: { email: clean } })) throw new AuthError(409, 'A user with that email already exists.');

    const user = await db.user.create({ data: {
      email: clean, name: String(name).trim(), role, passwordHash: await hashPassword(password),
      entityId: entityId || null, phone, fabricIdentity: signsOwnTransactions(role) ? await freeIdentity(role) : null,
    } });
    await auth.audit(req.user.id, 'user.created', { userId: user.id, email: clean, role }, req.ip);
    res.status(201).json(publicUser(user));
  }));

  // Change role, suspend or reactivate, or move to another procuring entity
  r.patch('/admin/users/:id', admin, wrap(async (req, res) => {
    const target = await db.user.findUnique({ where: { id: req.params.id } });
    if (!target) throw new AuthError(404, 'User not found.');
    const { role, status, entityId } = req.body;
    if (role !== undefined && (role === 'SUPPLIER') !== (target.role === 'SUPPLIER')) {
      throw bad('Bidder accounts belong to a registered supplier, so they cannot be changed to or from another role.');
    }
    if (role !== undefined && role !== 'SUPPLIER' && !ROLES.includes(role)) throw bad('Unknown role.');
    if (status !== undefined && !STATUSES.includes(status)) throw bad('Status must be ACTIVE or SUSPENDED.');
    if (target.id === req.user.id && (status === 'SUSPENDED' || (role && role !== 'ADMIN'))) {
      throw bad('You cannot suspend yourself or remove your own administrator role.');
    }
    const data = {};
    if (role !== undefined) data.role = role;
    if (status !== undefined) data.status = status;
    if (entityId !== undefined) data.entityId = entityId || null;
    if (role !== undefined && role !== target.role) {
      data.fabricIdentity = signsOwnTransactions(role) ? await freeIdentity(role) : null;
    }
    if (data.status === 'SUSPENDED') data.tokenVersion = { increment: 1 }; // signed out everywhere at once (audit S4)
    const user = await db.user.update({ where: { id: target.id }, data, include: { supplier: true } });
    await auth.audit(req.user.id, 'user.updated', { userId: user.id, ...data, tokenVersion: undefined }, req.ip);
    res.json(publicUser(user));
  }));

  // Lost phone: the user sets up the authenticator again at their next sign-in
  r.post('/admin/users/:id/reset-code', admin, wrap(async (req, res) => {
    const user = await db.user.update({ where: { id: req.params.id },
      data: { totpEnabled: false, totpSecret: null, totpLastStep: null } }).catch(() => null);
    if (!user) throw new AuthError(404, 'User not found.');
    await auth.audit(req.user.id, 'user.code_reset', { userId: user.id }, req.ip);
    res.json(publicUser(user));
  }));

  // Forgotten password (audit U2): the administrator sets a temporary one, given to the user privately. Their sessions end,
  // and at their next sign-in (still with their authenticator code) they must choose a new password before anything else.
  r.post('/admin/users/:id/temporary-password', admin, wrap(async (req, res) => {
    if (req.params.id === req.user.id) throw bad('Change your own password from My account.');
    const password = String(req.body.password ?? '');
    if (password.length < MIN_PASSWORD) throw bad(`The temporary password must be at least ${MIN_PASSWORD} characters.`);
    const user = await db.user.update({ where: { id: req.params.id }, include: { supplier: true }, data: {
      passwordHash: await hashPassword(password), mustChangePassword: true, tokenVersion: { increment: 1 },
      failedLogins: 0, lockedUntil: null } }).catch(() => null);
    if (!user) throw new AuthError(404, 'User not found.');
    await auth.audit(req.user.id, 'user.temporary_password', { userId: user.id }, req.ip);
    res.json(publicUser(user));
  }));

  r.get('/admin/entities', admin, wrap(async (_req, res) => {
    res.json(await db.procuringEntity.findMany({ orderBy: { code: 'asc' } }));
  }));

  r.post('/admin/entities', admin, wrap(async (req, res) => {
    const code = String(req.body.code ?? '').trim().toUpperCase();
    const name = String(req.body.name ?? '').trim();
    if (!CODE.test(code)) throw bad('Code must be 2–12 letters or digits, e.g. MOH.');
    if (!name) throw bad('Enter the entity\'s name.');
    if (await db.procuringEntity.findUnique({ where: { code } })) throw new AuthError(409, 'That code is already used.');
    const entity = await db.procuringEntity.create({ data: { code, name } });
    await auth.audit(req.user.id, 'entity.created', { entityId: entity.id, code }, req.ip);
    res.status(201).json(entity);
  }));

  r.patch('/admin/entities/:id', admin, wrap(async (req, res) => {
    const { status, name } = req.body;
    if (status !== undefined && !STATUSES.includes(status)) throw bad('Status must be ACTIVE or SUSPENDED.');
    const entity = await db.procuringEntity.update({ where: { id: req.params.id },
      data: { ...(status ? { status } : {}), ...(name ? { name: String(name).trim() } : {}) } }).catch(() => null);
    if (!entity) throw new AuthError(404, 'Procuring entity not found.');
    await auth.audit(req.user.id, 'entity.updated', { entityId: entity.id, status, name }, req.ip);
    res.json(entity);
  }));

  // The audit log, newest first (audit C6): filter by user (email, or part of it), action (or its start, e.g. "login"),
  // a date range (?from=2026-11-01&to=2026-11-10, days in Zambian time) and ?failed=1 for failures only. With ?page= it gives { items, total };
  // without, the latest 100 entries, as before.
  r.get('/admin/audit', admin, wrap(async (req, res) => {
    const { user, action, from, to, failed } = req.query;
    const DAY = /^\d{4}-\d{2}-\d{2}$/;
    if ((from && !DAY.test(from)) || (to && !DAY.test(to))) throw bad('Give dates as YYYY-MM-DD.');
    const where = {
      ...(user ? { user: { email: { contains: String(user).trim().toLowerCase(), mode: 'insensitive' } } } : {}),
      ...(action ? { action: { startsWith: String(action).trim() } } : {}),
      // ?failed=1: refusals and failures only
      ...(failed ? { OR: ['failed', 'lockout', 'locked', 'refused', 'mismatch'].map((w) => ({ action: { contains: w } })) } : {}),
      ...(from || to ? { createdAt: { ...(from ? { gte: new Date(`${from}T00:00:00+02:00`) } : {}),
        ...(to ? { lte: new Date(`${to}T23:59:59.999+02:00`) } : {}) } } : {}),
    };
    const p = paging(req.query);
    const rows = await db.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, include: { user: true },
      skip: p?.skip ?? 0, take: p?.take ?? 100 });
    const items = rows.map((a) => ({ at: a.createdAt, action: a.action, user: a.user?.email ?? null, detail: a.detail, ip: a.ip }));
    res.json(p ? pageOf(items, await db.auditLog.count({ where }), p) : items);
  }));

  return r;
}
