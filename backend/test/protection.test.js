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

  test('the count starts again after the window', async () => {
    let t = 0;
    const a = express().use(rateLimit({ max: 1, minutes: 15, message: 'Wait.', now: () => t })).get('/', (_req, res) => res.send('ok'));
    expect((await request(a).get('/')).status).toBe(200);
    expect((await request(a).get('/')).status).toBe(429);
    t += 15 * 60_000;
    expect((await request(a).get('/')).status).toBe(200);
  });
});
