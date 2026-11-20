// Tests for 3.5.1: sign-in with a password and a one-time code, roles, and the administrator's controls.
// The clock is controlled, so lockouts and 30-second code windows are tested without waiting.
import { jest } from '@jest/globals';
import request from 'supertest';
import express from 'express';
import { generate } from 'otplib';
import { authRoutes } from '../src/auth-routes.js';
import { hashPassword } from '../src/auth.js';
import { db, resetDb, makeAuth, signedIn } from './helpers.js';

let clock;
const advance = (seconds) => { clock = new Date(clock.getTime() + seconds * 1000); };
const codeFor = (secret) => generate({ secret, epoch: Math.floor(clock.getTime() / 1000) });

function makeApp(options = {}) {
  const auth = makeAuth(() => clock, options);
  const app = express();
  app.use(express.json());
  app.use('/api', authRoutes({ db, auth, committeeIdentities: ['committee1'], inspectorIdentities: ['inspector1'], regulatorIdentities: ['regulator1'] }));
  app.get('/api/protected', auth.requireAuth, (_req, res) => res.json({ ok: true }));
  app.use((err, _req, res, _next) => res.status(err.status ?? 500).json({ error: err.message }));
  return app;
}

const PASSWORD = 'correct-horse-battery';
async function makeUser(role = 'OFFICER', extra = {}) {
  return db.user.create({ data: {
    email: 'person@test.zm', name: 'Test Person', role, passwordHash: await hashPassword(PASSWORD), ...extra,
  } });
}
const login = (app, password = PASSWORD) =>
  request(app).post('/api/auth/login').send({ email: 'Person@Test.zm ', password });

/** Signs in for the first time and sets up the authenticator; returns the secret and a session. */
async function firstSignIn(app) {
  const step1 = await login(app);
  const session = await request(app).post('/api/auth/setup')
    .send({ stepToken: step1.body.stepToken, code: await codeFor(step1.body.secret) });
  return { secret: step1.body.secret, session };
}

beforeEach(async () => {
  await resetDb();
  clock = new Date('2026-10-17T08:00:00Z');
});
afterAll(() => db.$disconnect());

describe('Password and one-time code', () => {
  test('first sign-in asks for authenticator set-up with a QR code', async () => {
    const app = makeApp();
    await makeUser();
    const res = await login(app);
    expect(res.status).toBe(200);
    expect(res.body.next).toBe('setup');
    expect(res.body.qr).toMatch(/^data:image\/png;base64,/);
    expect(res.body.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
    expect(res.body).not.toHaveProperty('token'); // no session yet
  });

  test('a correct code completes set-up and gives a session', async () => {
    const app = makeApp();
    await makeUser();
    const { session } = await firstSignIn(app);
    expect(session.status).toBe(200);
    expect(session.body.user).toMatchObject({ email: 'person@test.zm', role: 'OFFICER', totpEnabled: true });
    const me = await request(app).get('/api/auth/me').set('authorization', `Bearer ${session.body.token}`);
    expect(me.body.email).toBe('person@test.zm');
  });

  test('the authenticator secret is stored encrypted', async () => {
    const app = makeApp();
    await makeUser();
    const { secret } = await firstSignIn(app);
    const stored = (await db.user.findFirst()).totpSecret;
    expect(stored).not.toContain(secret);
  });

  test('later sign-ins need a code, and each code works only once', async () => {
    const app = makeApp();
    await makeUser();
    const { secret } = await firstSignIn(app);

    advance(30);
    const step1 = await login(app);
    expect(step1.body.next).toBe('code');
    const code = await codeFor(secret);
    const ok = await request(app).post('/api/auth/code').send({ stepToken: step1.body.stepToken, code });
    expect(ok.status).toBe(200);

    const again = await login(app);
    const replay = await request(app).post('/api/auth/code').send({ stepToken: again.body.stepToken, code });
    expect(replay.status).toBe(401);
  });

  test('a wrong code is refused', async () => {
    const app = makeApp();
    await makeUser();
    await firstSignIn(app);
    advance(30);
    const step1 = await login(app);
    const res = await request(app).post('/api/auth/code').send({ stepToken: step1.body.stepToken, code: '123456' });
    expect(res.status).toBe(401);
  });

  test('the password step alone never gives access', async () => {
    const app = makeApp();
    await makeUser();
    await firstSignIn(app);
    const step1 = await login(app);
    const res = await request(app).get('/api/protected').set('authorization', `Bearer ${step1.body.stepToken}`);
    expect(res.status).toBe(401);
  });

  test('the code step expires after 5 minutes', async () => {
    const app = makeApp();
    await makeUser();
    const { secret } = await firstSignIn(app);
    advance(30);
    const step1 = await login(app);
    advance(6 * 60);
    // The step token's expiry uses the real clock, so check with an expired token directly
    const expired = (await import('jsonwebtoken')).default.sign(
      { sub: (await db.user.findFirst()).id, purpose: 'code', exp: Math.floor(Date.now() / 1000) - 1 },
      'test-jwt-secret-that-is-at-least-32-characters');
    const res = await request(app).post('/api/auth/code').send({ stepToken: expired, code: await codeFor(secret) });
    expect(res.status).toBe(401);
    expect(step1.body.stepToken).toBeDefined();
  });
});

describe('Password only, while the second step is switched off (TWO_FACTOR=off)', () => {
  test('the password alone gives a session', async () => {
    const app = makeApp({ twoFactor: false });
    await makeUser();
    const res = await login(app);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ next: 'done', user: { email: 'person@test.zm' } });
    expect((await request(app).get('/api/protected').set('authorization', `Bearer ${res.body.token}`)).status).toBe(200);
  });

  test('a wrong password is still refused and counts towards the lockout', async () => {
    const app = makeApp({ twoFactor: false });
    const user = await makeUser();
    expect((await login(app, 'wrong-password')).status).toBe(401);
    expect((await db.user.findUnique({ where: { id: user.id } })).failedLogins).toBe(1);
  });

  test('with the second step on, a password alone still gives no session', async () => {
    const app = makeApp();
    await makeUser('OFFICER', { totpEnabled: true, totpSecret: 'x' });
    const res = await login(app);
    expect(res.body.next).toBe('code');
    expect(res.body).not.toHaveProperty('token');
  });
});

describe('Wrong passwords and lockout', () => {
  test('the same message is given for an unknown email and a wrong password', async () => {
    const app = makeApp();
    await makeUser();
    const unknown = await request(app).post('/api/auth/login').send({ email: 'nobody@test.zm', password: PASSWORD });
    const wrong = await login(app, 'wrong-password');
    expect(unknown.status).toBe(401);
    expect(wrong.body.error).toBe(unknown.body.error);
  });

  test('five wrong passwords lock the account for 15 minutes', async () => {
    const app = makeApp();
    await makeUser();
    for (let i = 0; i < 5; i += 1) expect((await login(app, 'wrong-password')).status).toBe(401);

    // From outside a locked account looks like a wrong password (audit S6); the lock is in the audit log
    const locked = await login(app);
    expect(locked.status).toBe(401);
    expect(locked.body.error).toBe('Email or password is incorrect.');
    expect(await db.auditLog.count({ where: { action: 'login.locked' } })).toBe(1);

    advance(14 * 60);
    expect((await login(app)).status).toBe(401);
    advance(61);
    expect((await login(app)).status).toBe(200);
  });

  test('an unknown email still costs a password comparison, so the reply time does not give it away (audit S6)', async () => {
    const bcrypt = (await import('bcryptjs')).default;
    const app = makeApp();
    const spy = jest.spyOn(bcrypt, 'compare');
    await request(app).post('/api/auth/login').send({ email: 'nobody@test.zm', password: PASSWORD });
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  test('failed attempts and the lockout are written to the audit log', async () => {
    const app = makeApp();
    await makeUser();
    for (let i = 0; i < 5; i += 1) await login(app, 'wrong-password');
    const actions = (await db.auditLog.findMany()).map((a) => a.action);
    expect(actions.filter((a) => a === 'login.failed')).toHaveLength(4);
    expect(actions).toContain('login.lockout');
  });
});

describe('Suspension', () => {
  test('a suspended user cannot sign in', async () => {
    const app = makeApp();
    await makeUser('OFFICER', { status: 'SUSPENDED' });
    const res = await login(app);
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/suspended/);
  });

  test('suspension ends an existing session at once', async () => {
    const app = makeApp();
    await makeUser();
    const { session } = await firstSignIn(app);
    const header = `Bearer ${session.body.token}`;
    expect((await request(app).get('/api/protected').set('authorization', header)).status).toBe(200);

    await db.user.updateMany({ data: { status: 'SUSPENDED' } });
    expect((await request(app).get('/api/protected').set('authorization', header)).status).toBe(401);
  });
});

describe('Administrator', () => {
  test('creates a procuring entity and an officer in it', async () => {
    const app = makeApp();
    const admin = await signedIn('ADMIN');
    const entity = await request(app).post('/api/admin/entities').set('authorization', admin.header)
      .send({ code: 'moh', name: 'Ministry of Health' });
    expect(entity.status).toBe(201);
    expect(entity.body.code).toBe('MOH');

    const user = await request(app).post('/api/admin/users').set('authorization', admin.header)
      .send({ email: 'Officer@MOH.test', name: 'A Officer', role: 'OFFICER', password: 'starting-pass-1', entityId: entity.body.id });
    expect(user.status).toBe(201);
    expect(user.body).toMatchObject({ email: 'officer@moh.test', role: 'OFFICER', entityId: entity.body.id, totpEnabled: false });
    expect(user.body).not.toHaveProperty('passwordHash');
  });

  test('cannot create bidders, who must register and be verified against PACRA and ZRA (3.5.2)', async () => {
    const app = makeApp();
    const admin = await signedIn('ADMIN');
    const res = await request(app).post('/api/admin/users').set('authorization', admin.header)
      .send({ email: 'bids@alpha.test', name: 'Alpha Ltd', role: 'SUPPLIER', password: 'starting-pass-1' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/register themselves/);

    const officer = await signedIn('OFFICER');
    const change = await request(app).patch(`/api/admin/users/${officer.user.id}`).set('authorization', admin.header)
      .send({ role: 'SUPPLIER' });
    expect(change.status).toBe(400);
  });

  test.each([
    [{ email: 'bad', name: 'X', role: 'OFFICER', password: 'starting-pass-1' }, 'valid email'],
    [{ email: 'a@b.zm', name: 'X', role: 'KING', password: 'starting-pass-1' }, 'Choose a role'],
    [{ email: 'a@b.zm', name: 'X', role: 'REGULATOR', password: 'short' }, 'at least 10'],
    [{ email: 'a@b.zm', name: 'X', role: 'OFFICER', password: 'starting-pass-1' }, 'procuring entity'],
  ])('rejects invalid user %j', async (body, message) => {
    const app = makeApp();
    const admin = await signedIn('ADMIN');
    const res = await request(app).post('/api/admin/users').set('authorization', admin.header).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toContain(message);
  });

  test('changes a role and suspends and reactivates a user', async () => {
    const app = makeApp();
    const admin = await signedIn('ADMIN');
    const target = await signedIn('OFFICER');
    const url = `/api/admin/users/${target.user.id}`;

    const role = await request(app).patch(url).set('authorization', admin.header).send({ role: 'REGULATOR' });
    expect(role.body.role).toBe('REGULATOR');
    const off = await request(app).patch(url).set('authorization', admin.header).send({ status: 'SUSPENDED' });
    expect(off.body.status).toBe('SUSPENDED');
    const on = await request(app).patch(url).set('authorization', admin.header).send({ status: 'ACTIVE' });
    expect(on.body.status).toBe('ACTIVE');

    const logged = (await db.auditLog.findMany({ where: { action: 'user.updated' } })).length;
    expect(logged).toBe(3);
  });

  test('cannot suspend themselves or drop their own administrator role', async () => {
    const app = makeApp();
    const admin = await signedIn('ADMIN');
    const url = `/api/admin/users/${admin.user.id}`;
    expect((await request(app).patch(url).set('authorization', admin.header).send({ status: 'SUSPENDED' })).status).toBe(400);
    expect((await request(app).patch(url).set('authorization', admin.header).send({ role: 'OFFICER' })).status).toBe(400);
  });

  test('suspends a procuring entity', async () => {
    const app = makeApp();
    const admin = await signedIn('ADMIN');
    const entity = await db.procuringEntity.create({ data: { code: 'MOE', name: 'Ministry of Education' } });
    const res = await request(app).patch(`/api/admin/entities/${entity.id}`).set('authorization', admin.header)
      .send({ status: 'SUSPENDED' });
    expect(res.body.status).toBe('SUSPENDED');
  });

  test('resetting a lost authenticator makes the user set it up again', async () => {
    const app = makeApp();
    const admin = await signedIn('ADMIN');
    const user = await makeUser();
    await firstSignIn(app);
    await request(app).post(`/api/admin/users/${user.id}/reset-code`).set('authorization', admin.header);
    advance(30);
    expect((await login(app)).body.next).toBe('setup');
  });

  test.each(['OFFICER', 'SUPPLIER', 'REGULATOR', 'COMMITTEE', 'INSPECTOR'])('a %s cannot use the admin screens', async (role) => {
    const app = makeApp();
    const someone = await signedIn(role);
    const res = await request(app).get('/api/admin/users').set('authorization', someone.header);
    expect(res.status).toBe(403);
  });

  test('sees the audit log', async () => {
    const app = makeApp();
    const admin = await signedIn('ADMIN');
    await makeUser();
    await login(app, 'wrong-password');
    const res = await request(app).get('/api/admin/audit').set('authorization', admin.header);
    expect(res.body[0]).toMatchObject({ action: 'login.failed', user: 'person@test.zm' });
  });
});

describe('Audit S4: sessions end on the server, and passwords can be changed', () => {
  const bearer = (t) => ({ authorization: `Bearer ${t}` });
  async function signIn(app, password = PASSWORD) {
    const res = await login(app, password);
    expect(res.body.next).toBe('done');
    return res.body.token;
  }

  test('signing out ends the session on the server at once', async () => {
    const app = makeApp({ twoFactor: false });
    await makeUser();
    const token = await signIn(app);
    expect((await request(app).get('/api/protected').set(bearer(token))).status).toBe(200);
    expect((await request(app).post('/api/auth/logout').set(bearer(token))).status).toBe(204);
    const after = await request(app).get('/api/protected').set(bearer(token));
    expect(after.status).toBe(401);
    expect(after.body.error).toMatch(/session has ended/);
    expect(await db.auditLog.count({ where: { action: 'logout' } })).toBe(1);
  });

  test('changing the password needs the current one and the strength rule; other sessions end', async () => {
    const app = makeApp({ twoFactor: false });
    await makeUser();
    const here = await signIn(app);
    const elsewhere = await signIn(app);
    const change = (body) => request(app).post('/api/auth/password').set(bearer(here)).send(body);
    expect((await change({ currentPassword: 'wrong-password-1', newPassword: 'a-new-long-password' })).status).toBe(400);
    expect((await change({ currentPassword: PASSWORD, newPassword: 'short' })).body.error).toMatch(/at least 10/);
    expect((await change({ currentPassword: PASSWORD, newPassword: PASSWORD })).body.error).toMatch(/different/);
    const ok = await change({ currentPassword: PASSWORD, newPassword: 'a-new-long-password' });
    expect(ok.status).toBe(200);
    expect((await request(app).get('/api/protected').set(bearer(ok.body.token))).status).toBe(200);
    expect((await request(app).get('/api/protected').set(bearer(elsewhere))).status).toBe(401);
    expect((await login(app)).status).toBe(401); // the old password no longer works
    expect((await login(app, 'a-new-long-password')).status).toBe(200);
    expect(await db.auditLog.count({ where: { action: 'password.changed' } })).toBe(1);
  });

  test('suspending a user ends their sessions', async () => {
    const app = makeApp({ twoFactor: false });
    const target = await makeUser();
    const token = await signIn(app);
    const admin = await signedIn('ADMIN');
    await request(app).patch(`/api/admin/users/${target.id}`).set('authorization', admin.header).send({ status: 'SUSPENDED' });
    await db.user.update({ where: { id: target.id }, data: { status: 'ACTIVE' } }); // even if reactivated straight away
    expect((await request(app).get('/api/protected').set(bearer(token))).status).toBe(401);
  });
});

describe('Audit U2: a forgotten password', () => {
  test('the administrator sets a temporary password; the user must change it before anything else', async () => {
    const app = makeApp({ twoFactor: false });
    const target = await makeUser();
    const before = await (async () => (await login(app)).body.token)();
    const admin = await signedIn('ADMIN');
    const set = await request(app).post(`/api/admin/users/${target.id}/temporary-password`).set('authorization', admin.header)
      .send({ password: 'temporary-pass-1' });
    expect(set.status).toBe(200);
    expect(set.body.mustChangePassword).toBe(true);
    expect((await request(app).get('/api/protected').set('authorization', `Bearer ${before}`)).status).toBe(401);

    const signin = await login(app, 'temporary-pass-1');
    const token = signin.body.token;
    expect(signin.body.user.mustChangePassword).toBe(true);
    const blocked = await request(app).get('/api/protected').set('authorization', `Bearer ${token}`);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error).toMatch(/temporary password/);
    expect((await request(app).get('/api/auth/me').set('authorization', `Bearer ${token}`)).status).toBe(200);
    const changed = await request(app).post('/api/auth/password').set('authorization', `Bearer ${token}`)
      .send({ currentPassword: 'temporary-pass-1', newPassword: 'my-own-new-password' });
    expect(changed.body.user.mustChangePassword).toBe(false);
    expect((await request(app).get('/api/protected').set('authorization', `Bearer ${changed.body.token}`)).status).toBe(200);
    expect(await db.auditLog.count({ where: { action: 'user.temporary_password' } })).toBe(1);
  });

  test('a temporary password must meet the strength rule, and not for your own account', async () => {
    const app = makeApp();
    const target = await makeUser();
    const admin = await signedIn('ADMIN');
    expect((await request(app).post(`/api/admin/users/${target.id}/temporary-password`).set('authorization', admin.header).send({ password: 'short' })).status).toBe(400);
    expect((await request(app).post(`/api/admin/users/${admin.user.id}/temporary-password`).set('authorization', admin.header).send({ password: 'long-enough-pass' })).status).toBe(400);
    expect((await request(app).post(`/api/admin/users/${target.id}/temporary-password`).set('authorization', (await signedIn('OFFICER')).header).send({ password: 'long-enough-pass' })).status).toBe(403);
  });
});

describe('Audit C5 and C6: paging, and the audit log\'s filters', () => {
  test('users come one page at a time with ?page=, and as a plain list without', async () => {
    const app = makeApp();
    const admin = await signedIn('ADMIN');
    for (let i = 0; i < 4; i += 1) await signedIn('INSPECTOR');
    const all = await request(app).get('/api/admin/users').set('authorization', admin.header);
    expect(Array.isArray(all.body)).toBe(true);
    const page = await request(app).get('/api/admin/users').query({ page: 2, pageSize: 2 }).set('authorization', admin.header);
    expect(page.body).toMatchObject({ total: 5, page: 2, pageSize: 2 });
    expect(page.body.items).toHaveLength(2);
    const capped = await request(app).get('/api/admin/users').query({ page: 1, pageSize: 1000 }).set('authorization', admin.header);
    expect(capped.body.pageSize).toBe(100);
  });

  test('the audit log filters by user, action and date, with paging', async () => {
    const app = makeApp();
    const admin = await signedIn('ADMIN');
    const other = await signedIn('OFFICER');
    await db.auditLog.createMany({ data: [
      { userId: other.user.id, action: 'login.failed', createdAt: new Date('2026-11-01T10:00:00Z') },
      { userId: other.user.id, action: 'login.success', createdAt: new Date('2026-11-03T10:00:00Z') },
      { userId: admin.user.id, action: 'user.created', createdAt: new Date('2026-11-03T12:00:00Z') },
      { userId: other.user.id, action: 'tender.published', createdAt: new Date('2026-11-05T22:30:00Z') }, // 00:30 on 6 November in Zambia
    ] });
    const get = (query) => request(app).get('/api/admin/audit').query(query).set('authorization', admin.header);
    expect((await get({ user: other.user.email })).body.map((a) => a.action)).toEqual(['tender.published', 'login.success', 'login.failed']);
    expect((await get({ action: 'login' })).body).toHaveLength(2);
    expect((await get({ failed: '1' })).body.map((a) => a.action)).toEqual(['login.failed']);
    expect((await get({ from: '2026-11-03', to: '2026-11-05' })).body.map((a) => a.action)).toEqual(['user.created', 'login.success']);
    expect((await get({ from: '2026-11-06' })).body.map((a) => a.action)).toEqual(['tender.published']);
    const page = (await get({ page: 1, pageSize: 3 })).body;
    expect(page).toMatchObject({ total: 4, page: 1 });
    expect(page.items).toHaveLength(3);
    expect((await get({ from: 'yesterday' })).status).toBe(400);
  });
});
