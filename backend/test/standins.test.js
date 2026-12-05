// Audit S3: the stand-in IFMIS, SMS, PACRA and ZRA services answer only the back end, which sends STANDIN_KEY.
import express from 'express';
import request from 'supertest';
import { standInRegisters, pacraStandIn, zraStandIn, ifmisStandIn, smsStandIn, STANDIN_HEADER } from '../src/standins/services.js';
import { ifmisClient } from '../src/ifmis.js';
import { smsClient } from '../src/notify.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registryClients, verifySupplier } from '../src/registries.js';
import { registryStore } from '../src/standins/registry-store.js';
import { db, resetDb, makeAuth, signedIn } from './helpers.js';

const KEY = 'k'.repeat(64);
function services({ demoMode = false } = {}) {
  const app = express();
  app.use('/pacra', pacraStandIn({ key: KEY }));
  app.use('/zra', zraStandIn({ key: KEY }));
  app.use('/ifmis', ifmisStandIn({ key: KEY }));
  app.use('/sms', smsStandIn({ key: KEY, demoMode }));
  return app;
}
const instruction = { paymentId: 'PAY-1', contractRef: 'AWD-1', milestoneRef: 'MS-1', amountNgwee: 100, payeeRef: 'SUP-A' };

test.each([
  ['GET', '/sms/api/messages'], ['POST', '/sms/api/messages'], ['POST', '/ifmis/api/payment-instructions'],
  ['GET', '/pacra/api/companies/120260000101'], ['GET', '/zra/api/taxpayers/1000000101'],
])('%s %s without the key is refused', async (method, path) => {
  const res = await request(services())[method.toLowerCase()](path).send({});
  expect(res.status).toBe(401);
});

test('a wrong key is refused, the right one is answered', async () => {
  const app = services();
  expect((await request(app).get('/sms/api/messages').set(STANDIN_HEADER, 'x'.repeat(64))).status).toBe(401);
  expect((await request(app).get('/sms/api/messages').set(STANDIN_HEADER, KEY)).status).toBe(200);
  expect((await request(app).post('/ifmis/api/payment-instructions').set(STANDIN_HEADER, KEY).send(instruction)).status).toBe(201);
});

test('in presentation mode the SMS inbox can be read without the key, but nothing can be sent', async () => {
  const app = services({ demoMode: true });
  expect((await request(app).get('/sms/api/messages')).status).toBe(200);
  expect((await request(app).post('/sms/api/messages').send({ to: '+260971234567', message: 'x' })).status).toBe(401);
});

test('the back end\'s own clients send the key', async () => {
  const server = services().listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = { [STANDIN_HEADER]: KEY };
  try {
    expect((await ifmisClient({ url: `${base}/ifmis`, headers }).instruct(instruction)).ifmisRef).toMatch(/^IFMIS-/);
    expect(await smsClient({ url: `${base}/sms`, headers }).send('+260971234567', 'Test')).toMatch(/^SMS-/);
    const reg = registryClients({ pacraUrl: `${base}/pacra`, zraUrl: `${base}/zra`, headers });
    expect((await reg.company('120260000101')).registrationNumber).toBe('120260000101');
    await expect(ifmisClient({ url: `${base}/ifmis` }).instruct(instruction)).rejects.toThrow(/refused/);
  } finally {
    server.close();
  }
});

describe('the demonstration view of the PACRA and ZRA stand-in registers', () => {
  const viewer = () => { const app = express(); app.use('/api/stand-ins', standInRegisters()); return app; };

  test('lists the fictional companies, and searches by number or name, without the key', async () => {
    const all = await request(viewer()).get('/api/stand-ins/pacra/companies');
    expect(all.status).toBe(200);
    expect(all.body.length).toBeGreaterThanOrEqual(8);
    expect(all.body[0]).toMatchObject({ registrationNumber: '120260000101', name: 'Alpha Computers Limited', status: 'ACTIVE' });
    const byName = await request(viewer()).get('/api/stand-ins/pacra/companies').query({ q: 'delta' });
    expect(byName.body).toEqual([expect.objectContaining({ registrationNumber: '120260000104', status: 'DEREGISTERED' })]);
  });

  test('lists taxpayers with the company name and tax clearance, and searches by TPIN', async () => {
    const res = await request(viewer()).get('/api/stand-ins/zra/taxpayers').query({ q: '1000000105' });
    expect(res.body).toEqual([{ tpin: '1000000105', registrationNumber: '120260000105', name: 'Echo Medical Supplies Limited',
      clearance: { number: 'TCC-2025-0105', status: 'EXPIRED', expiry: '2026-06-30' } }]);
  });

  test('is read-only: nothing can be added or changed', async () => {
    expect((await request(viewer()).post('/api/stand-ins/pacra/companies').send({})).status).toBe(404);
  });
});

describe('test companies added for a demonstration', () => {
  const NOW = new Date('2026-12-05T10:00:00Z');
  let dir;
  let store;
  let app;
  beforeEach(async () => {
    await resetDb();
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'registers-'));
    store = registryStore({ file: path.join(dir, 'registries.json'), now: () => NOW });
    app = express();
    app.use('/api/stand-ins', standInRegisters({ store, auth: makeAuth() }));
    app.use('/pacra', pacraStandIn({ key: KEY, store }));
    app.use('/zra', zraStandIn({ key: KEY, store }));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
  afterAll(() => db.$disconnect());

  test('an administrator adds one; it gets the next PACRA number and TPIN and a valid clearance for a year', async () => {
    const admin = await signedIn('ADMIN');
    const res = await request(app).post('/api/stand-ins/companies').set('Authorization', admin.header).send({ name: '  India   Paper Supplies Limited ' });
    expect(res.status).toBe(201);
    expect(res.body.company).toMatchObject({ registrationNumber: '120260000109', name: 'India Paper Supplies Limited', status: 'ACTIVE', addedForDemo: true });
    expect(res.body.taxpayer).toEqual({ tpin: '1000000109', registrationNumber: '120260000109', name: 'India Paper Supplies Limited',
      clearance: { number: 'TCC-2026-0109', status: 'VALID', expiry: '2027-12-05' } });
    const logged = await db.auditLog.findFirst({ where: { action: 'standin.company_added' } });
    expect(logged.detail).toMatchObject({ registrationNumber: '120260000109', clearance: 'VALID' });
  });

  test('the stand-ins answer for it, so it passes the registration check; an expired one is refused', async () => {
    const admin = await signedIn('ADMIN');
    await request(app).post('/api/stand-ins/companies').set('Authorization', admin.header).send({ name: 'India Paper Supplies Limited' });
    await request(app).post('/api/stand-ins/companies').set('Authorization', admin.header).send({ name: 'Juliet Foods Limited', clearance: 'EXPIRED' });
    const server = app.listen(0);
    const base = `http://127.0.0.1:${server.address().port}`;
    const reg = registryClients({ pacraUrl: `${base}/pacra`, zraUrl: `${base}/zra`, headers: { [STANDIN_HEADER]: KEY } });
    try {
      expect((await verifySupplier(reg, '120260000109', '1000000109', NOW)).ok).toBe(true);
      const expired = await verifySupplier(reg, '120260000110', '1000000110', NOW);
      expect(expired.ok).toBe(false);
      expect(expired.problems.join(' ')).toMatch(/tax clearance expired/);
    } finally { server.close(); }
  });

  test('a deregistered company or one with no clearance can be added too, to show a refusal', async () => {
    const admin = await signedIn('ADMIN');
    const res = await request(app).post('/api/stand-ins/companies').set('Authorization', admin.header)
      .send({ name: 'Kilo Builders Limited', status: 'DEREGISTERED', clearance: 'NONE' });
    expect(res.status).toBe(201);
    expect(res.body.company.status).toBe('DEREGISTERED');
    expect(res.body.taxpayer.clearance).toBeNull();
  });

  test('only an administrator may add one', async () => {
    expect((await request(app).post('/api/stand-ins/companies').send({ name: 'Lima Limited' })).status).toBe(401);
    for (const role of ['SUPPLIER', 'OFFICER', 'REGULATOR']) {
      const u = await signedIn(role);
      expect((await request(app).post('/api/stand-ins/companies').set('Authorization', u.header).send({ name: 'Lima Limited' })).status).toBe(403);
    }
    expect(store.companies().some((c) => c.name === 'Lima Limited')).toBe(false);
  });

  test.each([
    [{ name: 'AB' }, 400, /3 to 120 characters/],
    [{ name: 'Alpha Computers Limited' }, 409, /already on the register/],
    [{ name: 'Mike Limited', status: 'PENDING' }, 400, /active or deregistered/],
    [{ name: 'Mike Limited', clearance: 'MAYBE' }, 400, /valid, expired or none/],
  ])('refuses %j', async (body, status, message) => {
    const admin = await signedIn('ADMIN');
    const res = await request(app).post('/api/stand-ins/companies').set('Authorization', admin.header).send(body);
    expect(res.status).toBe(status);
    expect(res.body.error).toMatch(message);
  });

  test('added companies are kept in the file, so they are still there after a restart', async () => {
    const admin = await signedIn('ADMIN');
    await request(app).post('/api/stand-ins/companies').set('Authorization', admin.header).send({ name: 'November Traders Limited' });
    const again = registryStore({ file: path.join(dir, 'registries.json'), now: () => NOW });
    expect(again.company('120260000109')).toMatchObject({ name: 'November Traders Limited' });
    expect(again.taxpayer('1000000109')).toMatchObject({ registrationNumber: '120260000109' });
  });
});
