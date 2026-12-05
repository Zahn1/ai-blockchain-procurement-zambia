// Audit S3: the stand-in IFMIS, SMS, PACRA and ZRA services answer only the back end, which sends STANDIN_KEY.
import express from 'express';
import request from 'supertest';
import { standInRegisters, pacraStandIn, zraStandIn, ifmisStandIn, smsStandIn, STANDIN_HEADER } from '../src/standins/services.js';
import { ifmisClient } from '../src/ifmis.js';
import { smsClient } from '../src/notify.js';
import { registryClients } from '../src/registries.js';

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
