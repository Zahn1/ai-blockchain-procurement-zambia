// Tests for Chapter 3, 3.5.6 Smart Contract Award and Milestone Payment.
// The fake ledger applies the chaincode's payment rules (inspector-only certification, amount check, high-risk hold);
// the chaincode itself is tested in chaincode/contracts and on the live network. IFMIS is the stand-in, over HTTP.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { dbStore } from '../src/store.js';
import { ifmisStandIn } from '../src/standins/services.js';
import { ifmisClient } from '../src/ifmis.js';
import { awardIdFor } from '../src/reconcile.js';
import { db, resetDb, makeAuth, signedIn } from './helpers.js';

class LedgerError extends Error {}
const HIGH_RISK = 70;

function fakeLedger() {
  const awards = new Map();
  const milestones = new Map(); // `${award}/${ms}` -> milestone
  const payments = new Map();
  const alerts = [];
  const calls = [];
  let block = 100;
  const tx = (result = null) => ({ result, txId: `tx${++block}`, block });
  const flag = (a) => alerts.find((x) => [a.id, a.tenderId].includes(x.subjectId) && x.score >= HIGH_RISK && ['OPEN', 'REFERRED'].includes(x.status));
  function blocker(a, m, amount) {
    if (m.status !== 'COMPLETED') return `milestone ${m.id} is ${m.status}; payment is allowed only after an inspector certifies completion`;
    if (m.paid + amount > m.amount) return `payment would bring milestone ${m.id} above its amount`;
    const f = flag(a);
    return f ? `${f.subjectType} ${f.subjectId} is flagged as high risk (alert ${f.id}, score ${f.score}, ${f.status})` : '';
  }
  return {
    calls, alerts,
    async submit(identity, fn, ...args) {
      calls.push({ identity, fn, args });
      if (fn === 'AwardContract:MakeAward') {
        const [id, tenderId, bidId, amount, evalHash] = args;
        if ([...awards.values()].some((a) => a.tenderId === tenderId)) throw new LedgerError(`tender ${tenderId} is AWARDED and cannot be awarded`);
        const at = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
        awards.set(id, { id, tenderId, bidId, amount, evalHash, status: 'AWARDED', awardedAt: at, standstillEnds: at, contractValue: amount, paidTotal: 0 });
        return tx();
      }
      if (fn === 'AwardContract:SignContract') {
        const a = awards.get(args[0]);
        if (a.status !== 'AWARDED') throw new LedgerError(`award ${args[0]} is already ${a.status}`);
        Object.assign(a, { status: 'SIGNED', contractHash: args[1] });
        return tx();
      }
      if (fn === 'MilestoneContract:AddMilestone') {
        const [award, ms, amount, due] = args;
        if (milestones.has(`${award}/${ms}`)) throw new LedgerError(`milestone ${ms} already exists`);
        milestones.set(`${award}/${ms}`, { id: ms, amount, due, status: 'PENDING', paid: 0 });
        return tx();
      }
      if (fn === 'MilestoneContract:CompleteMilestone') {
        if (!identity?.startsWith('inspector')) throw new LedgerError(`access denied: role "${identity}" may not perform this action`);
        const [award, ms, , amount] = args;
        const m = milestones.get(`${award}/${ms}`);
        if (amount !== m.amount) throw new LedgerError(`the certificate certifies ${amount} ngwee, but milestone ${ms} is for ${m.amount} ngwee`);
        m.status = 'COMPLETED';
        m.evidenceHash = args[2];
        return tx();
      }
      if (fn === 'MilestoneContract:RecordPayment') {
        const [award, ms, , amount] = args;
        const a = awards.get(award);
        const m = milestones.get(`${award}/${ms}`);
        const reason = blocker(a, m, amount);
        if (reason) throw new LedgerError(reason);
        m.paid += amount;
        a.paidTotal += amount;
        const done = tx();
        payments.set(args[2], { id: args[2], amount, ifmisRef: args[4], txId: done.txId, paidAt: new Date().toISOString() });
        return done;
      }
      throw new Error(`unexpected ${fn}`);
    },
    async evaluate(_identity, fn, ...args) {
      if (fn === 'AwardContract:ReadAward') {
        if (!awards.has(args[0])) throw new LedgerError(`award ${args[0]} does not exist`);
        return awards.get(args[0]);
      }
      if (fn === 'MilestoneContract:GetMilestones') {
        return [...milestones.entries()].filter(([k]) => k.startsWith(`${args[0]}/`))
          .map(([, m]) => ({ id: m.id, amount: m.amount, dueDate: m.due, status: m.status, evidenceHash: m.evidenceHash }));
      }
      if (fn === 'MilestoneContract:ReadPayment') {
        if (!payments.has(args[0])) throw new LedgerError(`payment ${args[0]} does not exist`);
        return payments.get(args[0]);
      }
      if (fn === 'TenderContract:GetTenderHistory') return [{ txId: 'tx-award', tender: { status: 'AWARDED' } }];
      if (fn === 'AlertContract:GetAlertsForSubject') return alerts.filter((x) => x.subjectId === args[0]);
      if (fn === 'MilestoneContract:CheckPayable') {
        const [award, ms, amount] = args;
        const reason = blocker(awards.get(award), milestones.get(`${award}/${ms}`), amount);
        return { payable: !reason, reason };
      }
      throw new Error(`unexpected ${fn}`);
    },
  };
}

let ifmisServer;
let ifmisUrl;
beforeAll(() => {
  const s = express();
  s.use('/ifmis', ifmisStandIn());
  ifmisServer = s.listen(0);
  ifmisUrl = `http://127.0.0.1:${ifmisServer.address().port}/ifmis`;
});
afterAll(async () => { ifmisServer.close(); await db.$disconnect(); });

function makeApp(risk) {
  const ledger = fakeLedger();
  const instructions = [];
  const real = ifmisClient({ url: ifmisUrl });
  const ifmis = { async instruct(i) { instructions.push(i); return real.instruct(i); } };
  const files = new Map();
  const ipfs = { async add(b) { const cid = `bafy${files.size}x${Math.random()}`; files.set(cid, b); return cid; }, async cat(c) { return files.get(c); } };
  const app = createApp({ ledger, ipfs, store: dbStore(db), keys: {}, receiptSigner: async () => [], db, auth: makeAuth(),
    ifmis, inspectorIdentities: ['inspector1', 'inspector2'], ...(risk ? { risk } : {}) });
  return { app, ledger, instructions };
}

const REF = 'ZPPA/MOH/2026/0601';
let officer;
let inspectors;
let bidder;
const as = (who) => ({ authorization: who.header });
const today = new Date();
const inDays = (n) => new Date(today.getTime() + n * 86_400_000).toISOString().slice(0, 10);

/** A tender evaluated and recommended (3.5.5), ready to award: bid price K140,000. */
async function recommendedTender() {
  await db.tender.create({ data: { reference: REF, title: 'Laptops', fileName: 't.pdf', docHash: 'a'.repeat(64), cid: 'bafyT',
    closingTime: new Date(), txId: 'tx1', block: 1, publishedById: officer.user.id } });
  await db.bid.create({ data: { bidId: 'BID-A', tenderRef: REF, supplierId: bidder.supplier.pacraNumber, supplierRef: bidder.supplier.supplierRef,
    fileName: 'b.pdf', cid: 'bafyB', cipherHash: 'b'.repeat(64), txId: 'tx2', submittedAt: new Date(), integrity: 'MATCH',
    plainHash: 'c'.repeat(64), openedAt: new Date(), priceNgwee: 14_000_000n } });
  await db.recommendation.create({ data: { tenderRef: REF, bidId: 'BID-A', recommendedBidId: 'BID-A', report: {},
    reportHash: 'd'.repeat(64), decidedById: officer.user.id } });
}

const schedule = [
  { description: 'Delivery of 20 laptops', amountKwacha: 60000, dueDate: inDays(30) },
  { description: 'Delivery of 20 laptops and installation', amountKwacha: 80000, dueDate: inDays(60) },
];

async function signed(app, ledger) {
  const award = await request(app).post('/api/contracts/award').set(as(officer)).send({ reference: REF });
  const res = await request(app).post('/api/contracts/sign').set(as(officer)).field('awardId', award.body.awardId)
    .field('inspectorId', inspectors[0].user.id).field('milestones', JSON.stringify(schedule))
    .attach('contract', Buffer.from('signed contract'), 'contract.pdf');
  expect(res.status).toBe(200);
  return award.body.awardId;
}

const certify = (app, awardId, who = inspectors[0], milestoneId = 'MS-1') => request(app).post('/api/contracts/certify').set(as(who))
  .field('awardId', awardId).field('milestoneId', milestoneId).field('completionDate', inDays(0))
  .attach('certificate', Buffer.from('signed completion certificate'), 'certificate.pdf');

beforeEach(async () => {
  await resetDb();
  officer = await signedIn('OFFICER');
  inspectors = [await signedIn('INSPECTOR', { fabricIdentity: 'inspector1' }), await signedIn('INSPECTOR', { fabricIdentity: 'inspector2' })];
  bidder = await signedIn('SUPPLIER');
  await recommendedTender();
});

describe('Award', () => {
  test('awards the recommended bid, with the evaluation report hash on the ledger', async () => {
    const { app, ledger } = makeApp();
    const res = await request(app).post('/api/contracts/award').set(as(officer)).send({ reference: REF });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ bidId: 'BID-A', amountNgwee: 14_000_000, status: 'AWARDED' });
    const call = ledger.calls.find((c) => c.fn === 'AwardContract:MakeAward');
    expect(call.args.slice(1)).toEqual([REF, 'BID-A', 14_000_000, 'd'.repeat(64)]);
    expect((await request(app).post('/api/contracts/award').set(as(officer)).send({ reference: REF })).status).toBe(409);
  });

  test('only an officer can award', async () => {
    const { app } = makeApp();
    expect((await request(app).post('/api/contracts/award').set(as(inspectors[0])).send({ reference: REF })).status).toBe(403);
  });
});

describe('The smart contract encodes the milestones, amounts and payment schedule', () => {
  test('signing records the contract hash and each milestone with its amount and due date', async () => {
    const { app, ledger } = makeApp();
    const awardId = await signed(app, ledger);
    const added = ledger.calls.filter((c) => c.fn === 'MilestoneContract:AddMilestone').map((c) => c.args.slice(1, 3));
    expect(added).toEqual([['MS-1', 6_000_000], ['MS-2', 8_000_000]]);
    const detail = await request(app).get('/api/contracts/detail').query({ awardId }).set(as(officer));
    expect(detail.body.milestones.map((m) => m.description)).toEqual(schedule.map((m) => m.description));
    expect(detail.body.inspector.id).toBe(inspectors[0].user.id);
  });

  test.each([
    [[{ description: 'All', amountKwacha: 100000, dueDate: inDays(30) }], 'add up to K100,000, but the contract is for K140,000'],
    [[{ description: 'All', amountKwacha: 140000, dueDate: inDays(-2) }], 'due date from today onwards'],
    [[{ description: ' ', amountKwacha: 140000, dueDate: inDays(30) }], 'needs a description'],
    [[], 'between 1 and'],
  ])('rejects an invalid schedule %#', async (milestones, message) => {
    const { app } = makeApp();
    const award = await request(app).post('/api/contracts/award').set(as(officer)).send({ reference: REF });
    const res = await request(app).post('/api/contracts/sign').set(as(officer)).field('awardId', award.body.awardId)
      .field('inspectorId', inspectors[0].user.id).field('milestones', JSON.stringify(milestones))
      .attach('contract', Buffer.from('c'), 'c.pdf');
    expect(res.status).toBe(400);
    expect(res.body.error).toContain(message);
  });

  test('the inspector must be an active inspector', async () => {
    const { app } = makeApp();
    const award = await request(app).post('/api/contracts/award').set(as(officer)).send({ reference: REF });
    const res = await request(app).post('/api/contracts/sign').set(as(officer)).field('awardId', award.body.awardId)
      .field('inspectorId', officer.user.id).field('milestones', JSON.stringify(schedule)).attach('contract', Buffer.from('c'), 'c.pdf');
    expect(res.body.error).toMatch(/active inspector/);
  });
});

describe('An authorised inspector certifies completion', () => {
  test('the certificate is signed with the inspector\'s own ledger identity and checked against the milestone amount', async () => {
    const { app, ledger } = makeApp();
    const awardId = await signed(app, ledger);
    const res = await certify(app, awardId);
    expect(res.status).toBe(200);
    const call = ledger.calls.find((c) => c.fn === 'MilestoneContract:CompleteMilestone');
    expect(call.identity).toBe('inspector1');
    expect(call.args[3]).toBe(6_000_000);
    expect(call.args[2]).toMatch(/^[0-9a-f]{64}$/); // certificate hash
  });

  test('only the inspector assigned to the contract can certify', async () => {
    const { app, ledger } = makeApp();
    const awardId = await signed(app, ledger);
    expect((await certify(app, awardId, inspectors[1])).status).toBe(403);
    expect((await certify(app, awardId, officer)).status).toBe(403);
  });

  test('a milestone is certified once', async () => {
    const { app, ledger } = makeApp();
    const awardId = await signed(app, ledger);
    await certify(app, awardId);
    expect((await certify(app, awardId)).status).toBe(409);
  });
});

describe('Payment through IFMIS', () => {
  test('a valid certificate on a contract not flagged as high risk is paid, and the IFMIS reference goes on the ledger', async () => {
    const { app, ledger, instructions } = makeApp();
    const awardId = await signed(app, ledger);
    const res = await certify(app, awardId);
    expect(res.body.payment).toMatchObject({ status: 'PAID', ifmisRef: expect.stringMatching(/^IFMIS-\d{4}-\d{6}$/) });
    expect(instructions).toEqual([{ paymentId: `PAY-${awardId}-MS-1`, contractRef: awardId, milestoneRef: 'MS-1',
      amountNgwee: 6_000_000, payeeRef: bidder.supplier.supplierRef }]);
    const recorded = ledger.calls.find((c) => c.fn === 'MilestoneContract:RecordPayment');
    expect(recorded.args).toEqual([awardId, 'MS-1', `PAY-${awardId}-MS-1`, 6_000_000, res.body.payment.ifmisRef]);
  });

  test('a contract flagged as high risk is not paid: no instruction goes to IFMIS', async () => {
    const { app, ledger, instructions } = makeApp();
    const awardId = await signed(app, ledger);
    ledger.alerts.push({ id: 'ALT-1', subjectType: 'contract', subjectId: awardId, score: 82, status: 'OPEN' });
    const res = await certify(app, awardId);
    expect(res.body.payment.status).toBe('HELD');
    expect(res.body.payment.reason).toMatch(/flagged as high risk \(alert ALT-1, score 82, OPEN\)/);
    expect(instructions).toHaveLength(0);
    expect(ledger.calls.some((c) => c.fn === 'MilestoneContract:RecordPayment')).toBe(false);
    const detail = await request(app).get('/api/contracts/detail').query({ awardId }).set(as(officer));
    expect(detail.body.milestones[0]).toMatchObject({ paymentStatus: 'HELD' });
  });

  test('a held payment goes through once the regulator decides to monitor or clear the alert', async () => {
    const { app, ledger, instructions } = makeApp();
    const awardId = await signed(app, ledger);
    ledger.alerts.push({ id: 'ALT-1', subjectType: 'contract', subjectId: awardId, score: 82, status: 'OPEN' });
    await certify(app, awardId);
    ledger.alerts[0].status = 'MONITOR';
    const res = await request(app).post('/api/contracts/pay').set(as(officer)).send({ awardId, milestoneId: 'MS-1' });
    expect(res.body.status).toBe('PAID');
    expect(instructions).toHaveLength(1);
  });

  test('an alert on the tender also holds payment; a low score does not', async () => {
    const { app, ledger } = makeApp();
    const awardId = await signed(app, ledger);
    ledger.alerts.push({ id: 'ALT-LOW', subjectType: 'contract', subjectId: awardId, score: 40, status: 'OPEN' });
    ledger.alerts.push({ id: 'ALT-T', subjectType: 'tender', subjectId: REF, score: 75, status: 'REFERRED' });
    const res = await certify(app, awardId);
    expect(res.body.payment.reason).toMatch(/tender .* flagged as high risk \(alert ALT-T/);
  });

  test('IFMIS gives the same reference if an instruction is sent twice', async () => {
    const client = ifmisClient({ url: ifmisUrl });
    const i = { paymentId: 'PAY-X-MS-1', contractRef: 'X', milestoneRef: 'MS-1', amountNgwee: 100, payeeRef: 'SUP-1' };
    const first = await client.instruct(i);
    const again = await client.instruct(i);
    expect(again.ifmisRef).toBe(first.ifmisRef);
    await expect(client.instruct({ ...i, amountNgwee: 200 })).rejects.toThrow(/different amount/);
  });

  test('a paid milestone cannot be paid again', async () => {
    const { app, ledger } = makeApp();
    const awardId = await signed(app, ledger);
    await certify(app, awardId);
    const res = await request(app).post('/api/contracts/pay').set(as(officer)).send({ awardId, milestoneId: 'MS-1' });
    expect(res.status).toBe(409);
  });
});

describe('IFMIS stand-in', () => {
  test('keeps its records, so payment references carry on after a restart instead of repeating', async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ifmis-')), 'ifmis.json');
    const pay = async (paymentId) => {
      const s = express().use(ifmisStandIn({ file })).listen(0);
      try {
        return (await request(s).post('/api/payment-instructions')
          .send({ paymentId, contractRef: 'AWD-1', milestoneRef: 'MS-1', amountNgwee: 100, payeeRef: 'SUP-A' })).body.ifmisRef;
      } finally { s.close(); }
    };
    const first = await pay('PAY-1');
    const afterRestart = await pay('PAY-2'); // a new stand-in reading the same file
    expect(afterRestart).not.toBe(first);
    expect(await pay('PAY-1')).toBe(first); // a retried instruction still gets its original reference
  });
});

describe('3.5.7 AI scoring of contract events', () => {
  test('the tender is scored when it is awarded, and the contract is scored before any payment', async () => {
    const order = [];
    const risk = { async assess(kind, subject, event) { order.push(`assess ${kind} ${event}`); return { score: 12, alert: false }; } };
    const { app, ledger } = makeApp(risk);
    const realSubmit = ledger.submit.bind(ledger);
    ledger.submit = async (id, fn, ...args) => { order.push(fn); return realSubmit(id, fn, ...args); };
    const award = await request(app).post('/api/contracts/award').set(as(officer)).send({ reference: REF });
    expect(award.body.risk).toEqual({ score: 12, alert: false, alertId: null });
    const awardId = award.body.awardId;
    await request(app).post('/api/contracts/sign').set(as(officer)).field('awardId', awardId)
      .field('inspectorId', inspectors[0].user.id).field('milestones', JSON.stringify(schedule))
      .attach('contract', Buffer.from('signed contract'), 'contract.pdf');
    order.length = 0;
    await certify(app, awardId);
    expect(order).toEqual(['MilestoneContract:CompleteMilestone', 'assess contract MILESTONE_CERTIFIED', 'MilestoneContract:RecordPayment']);
  });

  test('an award still goes ahead if scoring fails', async () => {
    const { app } = makeApp({ async assess() { return null; } });
    const res = await request(app).post('/api/contracts/award').set(as(officer)).send({ reference: REF });
    expect(res.status).toBe(201);
    expect(res.body.risk).toBeNull();
  });
});

describe('Audit S2: officers act only on their own procuring entity\'s contracts', () => {
  let otherOfficer;
  beforeEach(async () => {
    const other = await db.procuringEntity.create({ data: { code: 'MOE', name: 'Ministry of Education' } });
    otherOfficer = await signedIn('OFFICER', { entityId: other.id });
  });

  test('another entity\'s officer cannot award, see, sign or pay', async () => {
    const { app, ledger } = makeApp();
    const award = await request(app).post('/api/contracts/award').set(as(otherOfficer)).send({ reference: REF });
    expect(award.status).toBe(403);
    expect(award.body.error).toMatch(/another procuring entity/);
    expect(ledger.calls).toHaveLength(0);
    expect((await request(app).get('/api/contracts/awardable').set(as(otherOfficer))).body).toEqual([]);

    const own = await request(app).post('/api/contracts/award').set(as(officer)).send({ reference: REF });
    const { awardId } = own.body;
    expect((await request(app).get('/api/contracts/detail').query({ awardId }).set(as(otherOfficer))).status).toBe(403);
    expect((await request(app).get('/api/contracts').set(as(otherOfficer))).body).toEqual([]);
    const sign = await request(app).post('/api/contracts/sign').set(as(otherOfficer)).field('awardId', awardId)
      .field('inspectorId', inspectors[0].user.id).field('milestones', JSON.stringify(schedule)).attach('contract', Buffer.from('c'), 'c.pdf');
    expect(sign.status).toBe(403);

    await request(app).post('/api/contracts/sign').set(as(officer)).field('awardId', awardId)
      .field('inspectorId', inspectors[0].user.id).field('milestones', JSON.stringify(schedule)).attach('contract', Buffer.from('c'), 'c.pdf');
    await certify(app, awardId);
    expect((await request(app).post('/api/contracts/pay').set(as(otherOfficer)).send({ awardId, milestoneId: 'MS-1' })).status).toBe(403);
  });

  test('a regulator, who has no procuring entity, stays read-only and cannot award', async () => {
    const regulator = await signedIn('REGULATOR');
    expect(regulator.user.entityId).toBeNull();
    const { app } = makeApp();
    expect((await request(app).post('/api/contracts/award').set(as(regulator)).send({ reference: REF })).status).toBe(403);
  });
});

describe('Audit S9: payments fail closed when the AI risk check is unavailable', () => {
  test('a certified milestone is held, not paid, and nothing goes to IFMIS', async () => {
    const { app, ledger, instructions } = makeApp({ async assess() { return null; } });
    const awardId = await signed(app, ledger);
    const res = await certify(app, awardId);
    expect(res.status).toBe(200);
    expect(res.body.payment).toMatchObject({ status: 'HELD', riskCheck: 'UNAVAILABLE', reason: expect.stringMatching(/Risk check unavailable/) });
    expect(instructions).toHaveLength(0);
    expect(ledger.calls.some((c) => c.fn === 'MilestoneContract:RecordPayment')).toBe(false);
    const m = await db.milestone.findUnique({ where: { awardId_milestoneId: { awardId, milestoneId: 'MS-1' } } });
    expect(m).toMatchObject({ paymentStatus: 'HELD', paymentNote: expect.stringMatching(/Risk check unavailable/) });
    expect(await db.auditLog.count({ where: { action: 'payment.held_risk_unavailable' } })).toBe(1);
  });

  test('the officer retries once the service is back: the contract is scored again and paid', async () => {
    let up = false;
    const scored = [];
    const { app, ledger } = makeApp({ async assess(kind, subject, event) { scored.push([kind, event]); return up ? { score: 10, alert: false } : null; } });
    const awardId = await signed(app, ledger);
    await certify(app, awardId);
    const stillDown = await request(app).post('/api/contracts/pay').set(as(officer)).send({ awardId, milestoneId: 'MS-1' });
    expect(stillDown.body.status).toBe('HELD');
    up = true;
    const retry = await request(app).post('/api/contracts/pay').set(as(officer)).send({ awardId, milestoneId: 'MS-1' });
    expect(retry.body.status).toBe('PAID');
    expect(scored.at(-1)).toEqual(['contract', 'PAYMENT_RETRY']);
  });

  test('a tender whose scoring failed at award is scored before payment', async () => {
    const scored = [];
    const { app, ledger } = makeApp({ async assess(kind, subject, event) { scored.push(kind); return { score: 10, alert: false }; } });
    const awardId = await signed(app, ledger);
    await db.auditLog.create({ data: { action: 'risk.scoring_failed', detail: { kind: 'tender', subjectId: REF, event: 'TENDER_AWARDED', error: 'timeout' } } });
    scored.length = 0;
    const res = await certify(app, awardId);
    expect(res.body.payment.status).toBe('PAID');
    expect(scored).toEqual(['contract', 'tender']);
  });
});

describe('Audit S5: uploads and request bodies', () => {
  test('a file type outside the allow-list is refused with 415', async () => {
    const { app } = makeApp();
    const award = await request(app).post('/api/contracts/award').set(as(officer)).send({ reference: REF });
    const res = await request(app).post('/api/contracts/sign').set(as(officer)).field('awardId', award.body.awardId)
      .field('inspectorId', inspectors[0].user.id).field('milestones', JSON.stringify(schedule))
      .attach('contract', Buffer.from('MZ'), 'contract.exe');
    expect(res.status).toBe(415);
    expect(res.body.error).toMatch(/PDF, DOCX, XLSX, ZIP, TXT/);
  });

  test('a file over 10 MB is refused with 413', async () => {
    const { app } = makeApp();
    const res = await request(app).post('/api/public/verify').field('kind', 'tender').field('reference', REF)
      .attach('document', Buffer.alloc(10 * 1024 * 1024 + 1), 'big.pdf');
    expect(res.status).toBe(413);
    expect(res.body.error).toMatch(/larger than 10 MB/);
  });

  test('broken JSON is a 400, not a server error, and a huge body is a 413', async () => {
    const { app } = makeApp();
    const broken = await request(app).post('/api/auth/login').set('content-type', 'application/json').send('{"email": ');
    expect(broken.status).toBe(400);
    expect(broken.body.error).toMatch(/not valid JSON/);
    const huge = await request(app).post('/api/auth/login').send({ email: 'x'.repeat(200 * 1024) });
    expect(huge.status).toBe(413);
  });
});

describe('Audit C3: awarding and signing are safe to repeat', () => {
  test('an award that reached the ledger but not the database is finished by trying again', async () => {
    const { app, ledger } = makeApp();
    const awardId = awardIdFor(REF);
    await ledger.submit('officer1', 'AwardContract:MakeAward', awardId, REF, 'BID-A', 14_000_000, 'd'.repeat(64)); // the half-done step
    const res = await request(app).post('/api/contracts/award').set(as(officer)).send({ reference: REF });
    expect(res.status).toBe(201);
    expect(res.body.awardId).toBe(awardId);
    expect(ledger.calls.filter((c) => c.fn === 'AwardContract:MakeAward')).toHaveLength(2); // the retry was refused, then matched
  });

  test('a different award already on the ledger is not taken over', async () => {
    const { app, ledger } = makeApp();
    await ledger.submit('officer1', 'AwardContract:MakeAward', awardIdFor(REF), REF, 'BID-A', 99, 'd'.repeat(64));
    expect((await request(app).post('/api/contracts/award').set(as(officer)).send({ reference: REF })).status).toBe(409);
    expect(await db.contract.count()).toBe(0);
  });

  test('signing again after a half-done signature adds only the missing milestones', async () => {
    const { app, ledger } = makeApp();
    const award = await request(app).post('/api/contracts/award').set(as(officer)).send({ reference: REF });
    const { awardId } = award.body;
    const doc = Buffer.from('signed contract');
    // The earlier attempt signed and added MS-1, then stopped
    await ledger.submit('officer1', 'AwardContract:SignContract', awardId, (await import('../src/sealed.js')).sha256(doc));
    const due = new Date(`${schedule[0].dueDate}T23:59:59+02:00`).toISOString().replace(/\.\d{3}Z$/, 'Z');
    await ledger.submit('officer1', 'MilestoneContract:AddMilestone', awardId, 'MS-1', 6_000_000, due);
    const sign = (file) => request(app).post('/api/contracts/sign').set(as(officer)).field('awardId', awardId)
      .field('inspectorId', inspectors[0].user.id).field('milestones', JSON.stringify(schedule)).attach('contract', file, 'contract.pdf');
    expect((await sign(Buffer.from('another contract'))).status).toBe(409);
    const res = await sign(doc);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('SIGNED');
    expect(res.body.milestones.map((m) => m.milestoneId)).toEqual(['MS-1', 'MS-2']);
    expect(ledger.calls.filter((c) => c.fn === 'MilestoneContract:AddMilestone').map((c) => c.args[1])).toEqual(['MS-1', 'MS-2']);
    expect(ledger.calls.filter((c) => c.fn === 'AwardContract:SignContract')).toHaveLength(1);
  });
});

describe('Audit C3: certifying and paying are safe to repeat', () => {
  test('a certificate already on the ledger, and a payment already recorded, are copied rather than refused', async () => {
    const { app, ledger, instructions } = makeApp();
    const awardId = await signed(app, ledger);
    const certificate = Buffer.from('signed completion certificate');
    const { sha256 } = await import('../src/sealed.js');
    await ledger.submit('inspector1', 'MilestoneContract:CompleteMilestone', awardId, 'MS-1', sha256(certificate), 6_000_000, new Date().toISOString());
    await ledger.submit('officer1', 'MilestoneContract:RecordPayment', awardId, 'MS-1', `PAY-${awardId}-MS-1`, 6_000_000, 'IFMIS-2026-009999');
    const res = await certify(app, awardId);
    expect(res.status).toBe(200);
    expect(res.body.payment).toMatchObject({ status: 'PAID', ifmisRef: 'IFMIS-2026-009999' });
    expect(instructions).toHaveLength(0); // nothing sent to IFMIS twice
    const m = await db.milestone.findUnique({ where: { awardId_milestoneId: { awardId, milestoneId: 'MS-1' } } });
    expect(m).toMatchObject({ paymentStatus: 'PAID', ifmisRef: 'IFMIS-2026-009999', certificateHash: sha256(certificate) });
  });
});
