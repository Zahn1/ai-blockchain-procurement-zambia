// Tests for live updates (live.js): who is told about which change, and the two streams.
import http from 'node:http';
import express from 'express';
import { createApp } from '../src/app.js';
import { createLive, audienceFor } from '../src/live.js';
import { dbStore } from '../src/store.js';
import { db, resetDb, makeAuth, signedIn } from './helpers.js';

/** Opens a stream and collects what arrives; resolves once the headers are in. */
function listen(base, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const got = { status: 0, headers: {}, text: '', req: null };
    got.req = http.get(`${base}${path}`, { headers }, (res) => {
      got.status = res.statusCode;
      got.headers = res.headers;
      res.setEncoding('utf8');
      res.on('data', (chunk) => { got.text += chunk; });
      resolve(got);
    });
    got.req.on('error', reject);
  });
}
const changes = (got) => (got.text.match(/event: change/g) ?? []).length;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

describe('who is told about a change', () => {
  test('reads and sign-in tell no one', () => {
    expect(audienceFor('GET', '/api/tenders')).toBeNull();
    expect(audienceFor('POST', '/api/auth/login')).toBeNull();
    expect(audienceFor('POST', '/api/auth/logout')).toBeNull();
    expect(audienceFor('POST', '/api/verify')).toBeNull();
    expect(audienceFor('POST', '/api/public/verify')).toBeNull();
    expect(audienceFor('POST', '/api/receipts/verify')).toBeNull();
    expect(audienceFor('POST', '/stand-in/ifmis/api/payment-instructions')).toBeNull();
  });

  test('a bid, evaluation, oversight and administration are told to staff only', () => {
    for (const path of ['/api/bids', '/api/evaluation/open', '/api/evaluation/score', '/api/oversight/alerts/decide',
      '/api/admin/users', '/api/register/supplier']) expect(audienceFor('POST', path)).toBe('staff');
  });

  test('tenders, contracts, payments and the stand-ins are told to everyone', () => {
    for (const path of ['/api/tenders', '/api/contracts/award', '/api/contracts/pay', '/api/stand-ins/pacra/companies'])
      expect(audienceFor('POST', path)).toBe('everyone');
    expect(audienceFor('DELETE', '/api/stand-ins/companies/120260000113')).toBe('everyone');
  });
});

describe('the streams', () => {
  let server;
  let base;
  let live;
  const open = [];
  const start = async (app) => {
    server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${server.address().port}`;
  };
  const stream = async (path, headers) => { const got = await listen(base, path, headers); open.push(got); return got; };

  beforeEach(async () => {
    await resetDb();
    live = createLive({ debounceMs: 20, heartbeatMs: 60_000 });
    const app = createApp({ ledger: {}, ipfs: {}, store: dbStore(db), keys: {}, receiptSigner: async () => [], db, auth: makeAuth(), live });
    // Two stand-in changes for the test, one of each audience
    app.post('/api/tenders-test', (_req, res) => res.status(201).json({}));
    await start(app);
  });
  afterEach(async () => {
    for (const got of open.splice(0)) got.req.destroy();
    live.close();
    await new Promise((r) => server.close(r));
  });

  test('the public stream needs no sign-in and is an event stream that proxies must not buffer', async () => {
    const got = await stream('/api/public/live');
    expect(got.status).toBe(200);
    expect(got.headers['content-type']).toBe('text/event-stream'); // exactly: the Cloudflare Tunnel streams only this
    expect(got.headers['x-accel-buffering']).toBe('no');
    expect(got.headers['cache-control']).toMatch(/no-cache/);
  });

  test('the signed-in stream refuses a caller without a session', async () => {
    const got = await stream('/api/live');
    expect(got.status).toBe(401);
  });

  test('staff hear every change; suppliers and the public hear only the changes everyone hears', async () => {
    const officer = await signedIn('OFFICER');
    const supplier = await signedIn('SUPPLIER');
    const staff = await stream('/api/live', { authorization: officer.header });
    const bidder = await stream('/api/live', { authorization: supplier.header });
    const anyone = await stream('/api/public/live');
    expect([staff.status, bidder.status, anyone.status]).toEqual([200, 200, 200]);
    expect(live.size).toBe(3);

    live.publish('staff'); // for example, a company submitted a bid
    await wait(80);
    expect([changes(staff), changes(bidder), changes(anyone)]).toEqual([1, 0, 0]);

    live.publish('everyone'); // for example, a contract was awarded
    await wait(80);
    expect([changes(staff), changes(bidder), changes(anyone)]).toEqual([2, 1, 1]);
  });

  test('the message says only that something changed', async () => {
    const anyone = await stream('/api/public/live');
    live.publish('everyone');
    await wait(80);
    expect(anyone.text).toContain('event: change\ndata: {}\n\n');
  });

  test('several changes close together become one message', async () => {
    const anyone = await stream('/api/public/live');
    live.publish('everyone');
    live.publish('everyone');
    live.publish('everyone');
    await wait(80);
    expect(changes(anyone)).toBe(1);
  });

  test('a successful change is announced; a refused one is not', async () => {
    const anyone = await stream('/api/public/live');
    await fetch(`${base}/api/tenders-test`, { method: 'POST' });
    await wait(80);
    expect(changes(anyone)).toBe(1);
    await fetch(`${base}/api/tenders`, { method: 'POST' }); // no session: refused, nothing changed
    await wait(80);
    expect(changes(anyone)).toBe(1);
  });

  test('a closed page is forgotten, and shutting down ends every stream', async () => {
    const a = await stream('/api/public/live');
    await stream('/api/public/live');
    expect(live.size).toBe(2);
    a.req.destroy();
    await wait(50);
    expect(live.size).toBe(1);
    live.close();
    expect(live.size).toBe(0);
  });
});

describe('limits', () => {
  test('beyond the connection limit a stream is refused, and the page still works without it', () => {
    const live = createLive({ maxClients: 0 });
    const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
    live.anonymous({ on() {} }, res);
    expect(res.code).toBe(503);
  });

  test('a signed-in stream ends after its session time, so a suspended account stops hearing changes', async () => {
    const live = createLive({ sessionMs: 30, heartbeatMs: 60_000 });
    const app = express();
    app.get('/s', (req, res) => { req.user = { role: 'OFFICER' }; live.signedIn(req, res); });
    const server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const ended = await new Promise((resolve) => {
      http.get(`http://127.0.0.1:${server.address().port}/s`, (res) => { res.resume(); res.on('end', () => resolve(true)); });
    });
    expect(ended).toBe(true);
    live.close();
    await new Promise((r) => server.close(r));
  });
});
