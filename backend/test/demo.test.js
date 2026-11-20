// Presentation mode: an administrator logs in the demo accounts in one step. Off unless DEMO_MODE=on.
import request from 'supertest';
import { createApp } from '../src/app.js';
import { dbStore } from '../src/store.js';
import { db, resetDb, makeAuth, signedIn } from './helpers.js';

const app = (demoMode) => createApp({ ledger: {}, ipfs: {}, store: dbStore(db), keys: {}, receiptSigner: async () => [], db, auth: makeAuth(), demoMode });
let admin;
let officer;

beforeEach(async () => {
  await resetDb();
  admin = await signedIn('ADMIN');
  officer = await signedIn('OFFICER', { email: 'officer@moh.test' });
  await signedIn('REGULATOR', { email: 'regulator@zppa.test' });
  await signedIn('OFFICER', { email: 'someone-else@moh.test' });
});
afterAll(() => db.$disconnect());

const issue = (a, who) => request(a).post('/api/demo/sessions').set({ authorization: who.header });

describe('Presentation mode', () => {
  test('is off by default: nothing is issued', async () => {
    expect((await request(app(false)).get('/api/demo').set({ authorization: admin.header })).body).toEqual({ demoMode: false });
    expect((await issue(app(false), admin)).status).toBe(404);
  });

  test('an outsider is not told whether it is on (audit S8)', async () => {
    expect((await request(app(true)).get('/api/demo')).status).toBe(401);
    expect((await request(app(true)).get('/api/demo').set({ authorization: officer.header })).body).toEqual({ demoMode: true });
  });

  test('only an administrator who is logged in can use it', async () => {
    expect((await request(app(true)).post('/api/demo/sessions')).status).toBe(401);
    expect((await issue(app(true), officer)).status).toBe(403);
  });

  test('issues working sessions for the named demo accounts only, and audits each one', async () => {
    const a = app(true);
    const res = await issue(a, admin);
    expect(res.status).toBe(200);
    expect(res.body.sessions.map((s) => s.user.email)).toEqual(['officer@moh.test', 'regulator@zppa.test']);
    const me = await request(a).get('/api/auth/me').set({ authorization: `Bearer ${res.body.sessions[1].token}` });
    expect(me.body).toMatchObject({ email: 'regulator@zppa.test', role: 'REGULATOR' });
    const audit = await db.auditLog.findMany({ where: { action: 'demo.session_issued' } });
    expect(audit).toHaveLength(2);
    expect(audit.every((x) => x.userId === admin.user.id)).toBe(true);
  });

  test('a suspended demo account is not logged in', async () => {
    await db.user.update({ where: { email: 'officer@moh.test' }, data: { status: 'SUSPENDED' } });
    const res = await issue(app(true), admin);
    expect(res.body.sessions.map((s) => s.user.email)).toEqual(['regulator@zppa.test']);
  });
});
