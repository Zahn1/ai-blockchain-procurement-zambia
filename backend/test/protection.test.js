// Security headers on every response, and per-address limits on sign-in and registration (protection.js).
import express from 'express';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { dbStore } from '../src/store.js';
import { rateLimit } from '../src/protection.js';
import { db, resetDb, makeAuth } from './helpers.js';

const app = (limits = { signIn: 3, register: 2 }) =>
  createApp({ ledger: {}, ipfs: {}, store: dbStore(db), keys: {}, receiptSigner: async () => [], db, auth: makeAuth(), limits });

beforeEach(resetDb);
afterAll(() => db.$disconnect());

describe('Security headers', () => {
  test('are sent on API responses and pages, and the server does not name itself', async () => {
    for (const path of ['/api/tenders', '/']) {
      const res = await request(app()).get(path);
      expect(res.headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
      expect(res.headers['x-powered-by']).toBeUndefined();
    }
  });

  test('a Content-Security-Policy allows only this site\'s own scripts (audit S4)', async () => {
    const csp = (await request(app()).get('/api/tenders')).headers['content-security-policy'];
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
  });

  test('the old prototype pages are served only in presentation mode, with their own policy (audit U6)', async () => {
    expect((await request(app()).get('/full.html')).status).toBe(404);
    expect((await request(app()).get('/')).status).toBe(404);
    const demo = createApp({ ledger: {}, ipfs: {}, store: dbStore(db), keys: {}, receiptSigner: async () => [], db, auth: makeAuth(), demoMode: true });
    const page = await request(demo).get('/full.html');
    expect(page.status).toBe(200);
    expect(page.headers['content-security-policy']).toMatch(/script-src 'self' 'unsafe-inline'/);
  });

  test('HSTS is only sent over HTTPS', async () => {
    expect((await request(app()).get('/api/tenders')).headers['strict-transport-security']).toBeUndefined();
  });
});

describe('Per-address limits', () => {
  const login = (a) => request(a).post('/api/auth/login').send({ email: 'nobody@moh.test', password: 'wrong-password' });

  test('sign-in attempts beyond the limit are refused with 429 and a wait time', async () => {
    const a = app();
    for (let i = 0; i < 3; i++) expect((await login(a)).status).toBe(401);
    const res = await login(a);
    expect(res.status).toBe(429);
    expect(res.body.error).toMatch(/Too many sign-in attempts/);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });

  test('registration has its own limit', async () => {
    const a = app();
    const register = () => request(a).post('/api/register/supplier').send({});
    for (let i = 0; i < 2; i++) expect((await register()).status).not.toBe(429);
    expect((await register()).status).toBe(429);
    expect((await login(a)).status).toBe(401); // the sign-in count is separate
  });

  test('expired entries are swept away, so the table does not grow for ever (audit S6)', async () => {
    let t = 0;
    const limiter = rateLimit({ max: 5, minutes: 15, message: 'Wait.', now: () => t });
    const a = express().use(limiter).get('/', (_req, res) => res.send('ok'));
    await request(a).get('/');
    expect(limiter.size()).toBe(1);
    t += 15 * 60_000;
    limiter.sweep();
    expect(limiter.size()).toBe(0);
  });

  test('behind a proxy, TRUST_PROXY makes each client count separately', async () => {
    const a = createApp({ ledger: {}, ipfs: {}, store: dbStore(db), keys: {}, receiptSigner: async () => [], db, auth: makeAuth(),
      limits: { signIn: 1, register: 1 }, trustProxy: true });
    const from = (ip) => request(a).post('/api/auth/login').set('x-forwarded-for', ip).send({ email: 'nobody@moh.test', password: 'x' });
    expect((await from('10.0.0.1')).status).toBe(401);
    expect((await from('10.0.0.1')).status).toBe(429);
    expect((await from('10.0.0.2')).status).toBe(401);
  });

  test('the count starts again after the window', async () => {
    let t = 0;
    const a = express().use(rateLimit({ max: 1, minutes: 15, message: 'Wait.', now: () => t })).get('/', (_req, res) => res.send('ok'));
    expect((await request(a).get('/')).status).toBe(200);
    expect((await request(a).get('/')).status).toBe(429);
    t += 15 * 60_000;
    expect((await request(a).get('/')).status).toBe(200);
  });
});
