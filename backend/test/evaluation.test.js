// Tests for Chapter 3, 3.5.5 Bid Opening and Evaluation.
// The fake ledger applies the chaincode's rules (closing time, quorum of distinct signers, no opening without approval);
// the live chaincode itself is tested in chaincode/contracts and by the end-to-end scenario.
import request from 'supertest';
import { createApp } from '../src/app.js';
import { dbStore } from '../src/store.js';
import { bidKeyStore } from '../src/sealed.js';
import { rankBids, reportHash } from '../src/evaluation.js';
import { db, resetDb, makeAuth, signedIn } from './helpers.js';

class LedgerError extends Error {}

function fakeLedger() {
  const tenders = new Map();
  const bids = new Map(); // tender -> [bid]
  const calls = [];
  let block = 0;
  const tx = (result = null) => ({ result, txId: `tx${++block}`, block });
  return {
    calls, tenders,
    async submit(identity, fn, ...args) {
      calls.push({ identity, fn, args });
      const [ref] = args;
      if (fn === 'TenderContract:PublishTender') {
        if (tenders.has(ref)) throw new LedgerError(`tender ${ref} already exists`);
        tenders.set(ref, { id: ref, estValue: args[1], version: 1, closingTime: args[2], docHashes: JSON.parse(args[3]), quorum: args[4], approvals: [], openingApproved: false, status: 'PUBLISHED' });
        bids.set(ref, []);
        return tx();
      }
      const t = tenders.get(ref);
      const closed = new Date() >= new Date(t.closingTime);
      if (fn === 'BidContract:SubmitBid') {
        if (closed) throw new LedgerError(`bidding for tender ${ref} closed at ${t.closingTime}`);
        if (bids.get(ref).some((b) => b.supplierRef === args[2])) throw new LedgerError(`supplier ${args[2]} has already bid on tender ${ref}`);
        const done = tx({ submittedAt: new Date().toISOString() });
        bids.get(ref).push({ id: args[1], supplierRef: args[2], cipherHash: args[3], opened: false, txId: done.txId, submittedAt: done.result.submittedAt });
        return done;
      }
      if (fn === 'BidContract:ApproveOpening') {
        if (!closed) throw new LedgerError(`bids for tender ${ref} cannot be approved for opening before closing`);
        if (t.approvals.includes(identity)) throw new LedgerError('this committee member has already approved opening');
        t.approvals.push(identity);
        t.openingApproved = t.approvals.length >= t.quorum;
        return tx();
      }
      if (fn === 'BidContract:OpenBid') {
        if (!t.openingApproved) throw new LedgerError(`opening for tender ${ref} needs ${t.quorum} committee approvals`);
        const b = bids.get(ref).find((x) => x.id === args[1]);
        b.opened = true;
        b.plainHash = args[2];
        return tx();
      }
      throw new Error(`unexpected ${fn}`);
    },
    async evaluate(_identity, fn, ref) {
      if (fn === 'TenderContract:ReadTender') return tenders.get(ref);
      if (fn === 'BidContract:GetBidsForTender') return bids.get(ref);
      if (fn === 'TenderContract:GetTenderHistory') return [{ txId: 'tx1', timestamp: 'now', tender: tenders.get(ref) }];
      throw new Error(`unexpected ${fn}`);
    },
    closeTender(ref) { tenders.get(ref).closingTime = new Date(Date.now() - 1000).toISOString(); },
  };
}

function makeApp({ shamirOpening = false, keys: realKeys, store = dbStore(db) } = {}) {
  const ledger = fakeLedger();
  const files = new Map();
  const bidKeys = new Map();
  const flaky = new Set(); // CIDs whose next read fails, as when IPFS briefly times out
  const ipfs = {
    async add(bytes) { const cid = `bafy${files.size}x${Date.now()}`; files.set(cid, Buffer.from(bytes)); return cid; },
    async cat(cid) {
      if (flaky.delete(cid)) throw new Error('IPFS request timed out');
      return files.get(cid);
    },
  };
  const keys = {
    async storeBidKey(id, key) { bidKeys.set(id, key); },
    async loadBidKey(id) {
      if (!bidKeys.has(id)) throw new Error(`no key stored for bid ${id}`);
      return bidKeys.get(id);
    },
    async deleteBidKey(id) { bidKeys.delete(id); },
    async sealWithMaster(bytes) { return Buffer.from(bytes).toString('base64'); },
    async unsealWithMaster(text) { return Buffer.from(text, 'base64'); },
  };
  const receiptSigner = async () => {
    const crypto = await import('node:crypto');
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    return [privateKey, publicKey.export({ type: 'spki', format: 'pem' })];
  };
  const app = createApp({ ledger, ipfs, store, keys: realKeys ?? keys, receiptSigner, db, auth: makeAuth(),
    committeeIdentities: ['committee1', 'committee2', 'committee3'], shamirOpening });
  return { app, ledger, files, bidKeys, flaky };
}

const REF = 'ZPPA/MOH/2026/0501';
let officer;
let members;
let bidders;

beforeEach(async () => {
  await resetDb();
  officer = await signedIn('OFFICER');
  members = [await signedIn('COMMITTEE', { fabricIdentity: 'committee1' }), await signedIn('COMMITTEE', { fabricIdentity: 'committee2' })];
  bidders = [await signedIn('SUPPLIER'), await signedIn('SUPPLIER'), await signedIn('SUPPLIER')];
});
afterAll(() => db.$disconnect());

const as = (who) => ({ authorization: who.header });

async function publishAndBid(app) {
  await request(app).post('/api/tenders').set(as(officer)).field('reference', REF).field('title', 'Laptops')
    .field('estValueKwacha', '150000').field('closesInMinutes', '5').attach('document', Buffer.from('tender doc'), 't.txt');
  const ids = [];
  for (const [i, b] of bidders.entries()) {
    const res = await request(app).post('/api/bids').set(as(b)).field('tenderId', REF)
      .attach('bid', Buffer.from(`Bid ${i}: price K${130 + i * 5},000`), `bid${i}.txt`);
    ids.push(res.body.bidId);
  }
  return ids;
}

async function toOpened(app, ledger) {
  const ids = await publishAndBid(app);
  await request(app).post('/api/evaluation/committee').set(as(officer)).send({ reference: REF, memberIds: members.map((m) => m.user.id) });
  ledger.closeTender(REF);
  for (const m of members) await request(app).post('/api/evaluation/approve').set(as(m)).send({ reference: REF });
  await request(app).post('/api/evaluation/open').set(as(members[0])).send({ reference: REF });
  return ids;
}

/** Prices K130,000 / K135,000 / K140,000; technical scores chosen per test. */
async function scoreAll(app, ids, technical) {
  for (const [i, id] of ids.entries()) {
    // Entered by one member, confirmed by the other (audit C4)
    for (const m of members) await request(app).post('/api/evaluation/price').set(as(m)).send({ bidId: id, priceKwacha: 130000 + i * 5000 });
    for (const [j, m] of members.entries()) {
      await request(app).post('/api/evaluation/score').set(as(m)).send({ bidId: id, technicalScore: technical[i][j], comment: 'Meets the specification' });
    }
  }
}

describe('Scoring method', () => {
  test('averages technical scores, scores price against the lowest, and combines 70/30', () => {
    const { rows, recommendedBidId } = rankBids([
      { bidId: 'A', supplierRef: 'SUP-A', priceNgwee: 13_000_000, technicalScores: [70, 80] },
      { bidId: 'B', supplierRef: 'SUP-B', priceNgwee: 10_000_000, technicalScores: [90, 90] },
      { bidId: 'C', supplierRef: 'SUP-C', priceNgwee: 9_000_000, technicalScores: [50, 55] },
    ]);
    expect(recommendedBidId).toBe('B');
    expect(rows.map((r) => r.bidId)).toEqual(['B', 'A', 'C']);
    expect(rows[0]).toMatchObject({ technical: 90, financial: 100, combined: 93, eligible: true });
    expect(rows[1]).toMatchObject({ technical: 75, financial: 76.92, combined: 75.58 });
    expect(rows[2]).toMatchObject({ technical: 52.5, eligible: false, financial: null, combined: null });
  });

  test('a cheap bid below the pass mark does not set the financial benchmark', () => {
    const { rows } = rankBids([
      { bidId: 'A', priceNgwee: 100, technicalScores: [80] },
      { bidId: 'B', priceNgwee: 1, technicalScores: [10] },
    ]);
    expect(rows.find((r) => r.bidId === 'A').financial).toBe(100);
  });

  test('a bid exactly at the pass mark is eligible', () => {
    expect(rankBids([{ bidId: 'A', priceNgwee: 100, technicalScores: [60] }]).recommendedBidId).toBe('A');
  });

  test('no eligible bid means no recommendation', () => {
    expect(rankBids([{ bidId: 'A', priceNgwee: 100, technicalScores: [40] }]).recommendedBidId).toBeNull();
  });

  test('the report hash does not depend on key order', () => {
    expect(reportHash({ a: 1, b: { c: 2, d: [1, 2] } })).toBe(reportHash({ b: { d: [1, 2], c: 2 }, a: 1 }));
    expect(reportHash({ a: 1 })).not.toBe(reportHash({ a: 2 }));
  });
});

describe('Committee', () => {
  test('each committee user gets their own ledger identity, and no identity is shared', async () => {
    const { app } = makeApp();
    await resetDb();
    const admin = await signedIn('ADMIN');
    const create = (n) => request(app).post('/api/admin/users').set(as(admin))
      .send({ email: `member${n}@moh.test`, name: `Member ${n}`, role: 'COMMITTEE', password: 'starting-pass-1' });
    const got = [(await create(1)).body.fabricIdentity, (await create(2)).body.fabricIdentity, (await create(3)).body.fabricIdentity];
    expect(new Set(got).size).toBe(3);
    const fourth = await create(4);
    expect(fourth.status).toBe(400);
    expect(fourth.body.error).toMatch(/Enrol another/);
  });

  test('the officer must appoint at least the quorum of committee users', async () => {
    const { app } = makeApp();
    await publishAndBid(app);
    const one = await request(app).post('/api/evaluation/committee').set(as(officer)).send({ reference: REF, memberIds: [members[0].user.id] });
    expect(one.status).toBe(400);
    const wrongRole = await request(app).post('/api/evaluation/committee').set(as(officer)).send({ reference: REF, memberIds: [members[0].user.id, bidders[0].user.id] });
    expect(wrongRole.status).toBe(400);
  });

  test('only appointed members can see or act on the evaluation', async () => {
    const { app } = makeApp();
    await publishAndBid(app);
    await request(app).post('/api/evaluation/committee').set(as(officer)).send({ reference: REF, memberIds: members.map((m) => m.user.id) });
    const outsider = await signedIn('COMMITTEE', { fabricIdentity: 'committee3' });
    expect((await request(app).get('/api/evaluation').query({ reference: REF }).set(as(outsider))).status).toBe(403);
    expect((await request(app).get('/api/evaluation').query({ reference: REF }).set(as(bidders[0]))).status).toBe(403);
  });
});

describe('Tenders to evaluate', () => {
  test('a member sees only the tenders they are appointed to, with where each stands', async () => {
    const { app, ledger } = makeApp();
    await toOpened(app, ledger);
    await db.tender.update({ where: { reference: REF }, data: { closingTime: new Date(Date.now() - 1000) } }); // as closeTender did on the ledger
    const outsider = await signedIn('COMMITTEE', { fabricIdentity: 'committee3' });
    const [mine] = (await request(app).get('/api/evaluation/tenders').set(as(members[0]))).body;
    expect(mine).toMatchObject({ reference: REF, closed: true, committee: 2, approvals: 2, approvedByMe: true, bids: 3, opened: 3,
      recommended: false, awarded: false });
    expect((await request(app).get('/api/evaluation/tenders').set(as(outsider))).body).toEqual([]);
    expect((await request(app).get('/api/evaluation/tenders').set(as(officer))).body.map((t) => t.reference)).toEqual([REF]);
    expect((await request(app).get('/api/evaluation/tenders').set(as(bidders[0]))).status).toBe(403);
  });
});

describe('Opening: after closing, with the committee members\' digital signatures', () => {
  test('approval before the closing time is refused by the ledger', async () => {
    const { app } = makeApp();
    await publishAndBid(app);
    await request(app).post('/api/evaluation/committee').set(as(officer)).send({ reference: REF, memberIds: members.map((m) => m.user.id) });
    const res = await request(app).post('/api/evaluation/approve').set(as(members[0])).send({ reference: REF });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/before closing/);
  });

  test('each member signs the approval with their own ledger identity', async () => {
    const { app, ledger } = makeApp();
    await publishAndBid(app);
    await request(app).post('/api/evaluation/committee').set(as(officer)).send({ reference: REF, memberIds: members.map((m) => m.user.id) });
    ledger.closeTender(REF);
    for (const m of members) expect((await request(app).post('/api/evaluation/approve').set(as(m)).send({ reference: REF })).status).toBe(200);
    const signers = ledger.calls.filter((c) => c.fn === 'BidContract:ApproveOpening').map((c) => c.identity);
    expect(signers).toEqual(['committee1', 'committee2']);
    const again = await request(app).post('/api/evaluation/approve').set(as(members[0])).send({ reference: REF });
    expect(again.status).toBe(409);
  });

  test('bids cannot be opened until the quorum has signed', async () => {
    const { app, ledger } = makeApp();
    await publishAndBid(app);
    await request(app).post('/api/evaluation/committee').set(as(officer)).send({ reference: REF, memberIds: members.map((m) => m.user.id) });
    ledger.closeTender(REF);
    await request(app).post('/api/evaluation/approve').set(as(members[0])).send({ reference: REF });
    const res = await request(app).post('/api/evaluation/open').set(as(officer)).send({ reference: REF });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/needs 2 committee approvals on the ledger; it has 1/);
    expect(ledger.calls.some((c) => c.fn === 'BidContract:OpenBid')).toBe(false);
  });

  test('on opening, each bid is checked against its ledger hash and its opened hash is recorded', async () => {
    const { app, ledger } = makeApp();
    const ids = await toOpened(app, ledger);
    const opened = ledger.calls.filter((c) => c.fn === 'BidContract:OpenBid');
    expect(opened.map((c) => c.args[1]).sort()).toEqual([...ids].sort());
    expect(opened[0].identity).toBe('committee1'); // signed by the member who opened them
    const bids = await db.bid.findMany();
    expect(bids.every((b) => b.integrity === 'MATCH' && /^[0-9a-f]{64}$/.test(b.plainHash))).toBe(true);

    const file = await request(app).get('/api/evaluation/bid-file').query({ bidId: ids[0] }).set(as(members[1]));
    expect(file.status).toBe(200);
    expect(file.text ?? file.body.toString()).toContain('Bid 0');
  });

  test('a bid whose stored file was altered is not opened and is flagged', async () => {
    const { app, ledger, files } = makeApp();
    const ids = await publishAndBid(app);
    const tampered = await db.bid.findUnique({ where: { bidId: ids[1] } });
    const bytes = files.get(tampered.cid);
    bytes[bytes.length - 1] ^= 0xff; // change one byte of the encrypted file
    await request(app).post('/api/evaluation/committee').set(as(officer)).send({ reference: REF, memberIds: members.map((m) => m.user.id) });
    ledger.closeTender(REF);
    for (const m of members) await request(app).post('/api/evaluation/approve').set(as(m)).send({ reference: REF });
    const res = await request(app).post('/api/evaluation/open').set(as(officer)).send({ reference: REF });

    const result = res.body.results.find((r) => r.bidId === ids[1]);
    expect(result).toMatchObject({ integrity: 'MISMATCH', reason: expect.stringMatching(/does not match the hash recorded on the ledger/) });
    expect(ledger.calls.filter((c) => c.fn === 'BidContract:OpenBid').map((c) => c.args[1])).not.toContain(ids[1]);
    expect((await db.auditLog.findMany({ where: { action: 'bid.integrity_failed' } }))).toHaveLength(1);
  });
});

describe('Scores and the recommended award', () => {
  test('records each member\'s technical score and the bid price; the financial score is calculated', async () => {
    const { app, ledger } = makeApp();
    const ids = await toOpened(app, ledger);
    await scoreAll(app, ids, [[80, 70], [90, 90], [60, 50]]); // third bid averages 55, below the pass mark of 60
    const res = await request(app).get('/api/evaluation').query({ reference: REF }).set(as(officer));
    expect(res.body.ranking.recommendedBidId).toBe(ids[1]);
    const top = res.body.ranking.rows[0];
    expect(top).toMatchObject({ bidId: ids[1], technical: 90, financial: 96.3, combined: 91.89 });
    expect(res.body.ranking.rows.find((r) => r.bidId === ids[2])).toMatchObject({ technical: 55, eligible: false });
  });

  test.each([
    [{ technicalScore: 101, comment: 'x' }, 'whole number from 0 to 100'],
    [{ technicalScore: 7.5, comment: 'x' }, 'whole number'],
    [{ technicalScore: 70, comment: ' ' }, 'comment'],
  ])('rejects an invalid score %j', async (body, message) => {
    const { app, ledger } = makeApp();
    const ids = await toOpened(app, ledger);
    const res = await request(app).post('/api/evaluation/score').set(as(members[0])).send({ bidId: ids[0], ...body });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain(message);
  });

  test('a recommendation waits until every member has scored every bid', async () => {
    const { app, ledger } = makeApp();
    const ids = await toOpened(app, ledger);
    await request(app).post('/api/evaluation/price').set(as(members[0])).send({ bidId: ids[0], priceKwacha: 130000 });
    const res = await request(app).post('/api/evaluation/recommend').set(as(members[0])).send({ reference: REF, bidId: ids[0] });
    expect(res.status).toBe(409);
  });

  test('recommending the top-ranked bid needs no justification', async () => {
    const { app, ledger } = makeApp();
    const ids = await toOpened(app, ledger);
    await scoreAll(app, ids, [[80, 70], [90, 90], [70, 70]]);
    const first = await request(app).post('/api/evaluation/recommend').set(as(members[0])).send({ reference: REF, bidId: ids[1] });
    expect(first.status).toBe(202); // one vote of the quorum of two
    const res = await request(app).post('/api/evaluation/recommend').set(as(members[1])).send({ reference: REF, bidId: ids[1] });
    expect(res.status).toBe(201);
    expect(res.body.departsFromRecommendation).toBe(false);
  });

  test('departing from the recommended award requires a written justification', async () => {
    const { app, ledger } = makeApp();
    const ids = await toOpened(app, ledger);
    await scoreAll(app, ids, [[80, 70], [90, 90], [70, 70]]);

    const none = await request(app).post('/api/evaluation/recommend').set(as(members[0])).send({ reference: REF, bidId: ids[0] });
    expect(none.status).toBe(400);
    expect(none.body.error).toMatch(/departs from the recommended bid/);
    const short = await request(app).post('/api/evaluation/recommend').set(as(members[0])).send({ reference: REF, bidId: ids[0], justification: 'Better.' });
    expect(short.status).toBe(400);

    const why = 'The recommended supplier cannot deliver before the start of the school term; this bidder can deliver in 14 days.';
    expect((await request(app).post('/api/evaluation/recommend').set(as(members[0])).send({ reference: REF, bidId: ids[0], justification: why })).status).toBe(202);
    const ok = await request(app).post('/api/evaluation/recommend').set(as(members[1])).send({ reference: REF, bidId: ids[0] }); // relies on the justification given
    expect(ok.status).toBe(201);
    expect(ok.body.departsFromRecommendation).toBe(true);

    const saved = await db.recommendation.findUnique({ where: { tenderRef: REF } });
    expect(saved).toMatchObject({ bidId: ids[0], recommendedBidId: ids[1], justification: why });
    expect(saved.reportHash).toBe(reportHash(saved.report)); // the stored report is exactly what was hashed
  });

  test('a bid below the technical pass mark cannot be recommended', async () => {
    const { app, ledger } = makeApp();
    const ids = await toOpened(app, ledger);
    await scoreAll(app, ids, [[80, 70], [90, 90], [40, 50]]);
    const res = await request(app).post('/api/evaluation/recommend').set(as(members[0]))
      .send({ reference: REF, bidId: ids[2], justification: 'x'.repeat(60) });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/below the technical pass mark/);
  });

  test('after the recommendation, scores can no longer change', async () => {
    const { app, ledger } = makeApp();
    const ids = await toOpened(app, ledger);
    await scoreAll(app, ids, [[80, 70], [90, 90], [70, 70]]);
    for (const m of members) await request(app).post('/api/evaluation/recommend').set(as(m)).send({ reference: REF, bidId: ids[1] });
    const res = await request(app).post('/api/evaluation/score').set(as(members[1])).send({ bidId: ids[0], technicalScore: 100, comment: 'Changed my mind' });
    expect(res.status).toBe(409);
  });
});

describe('Key splitting among the committee (FR-BID-07, SHAMIR_OPENING=on)', () => {
  const appoint = (app) => request(app).post('/api/evaluation/committee').set(as(officer)).send({ reference: REF, memberIds: members.map((m) => m.user.id) });
  const collect = (app, m) => request(app).get('/api/evaluation/share').query({ reference: REF }).set(as(m));
  const provide = (app, m, share) => request(app).post('/api/evaluation/share').set(as(m)).send({ reference: REF, share });
  async function approveAll(app, ledger) {
    ledger.closeTender(REF);
    for (const m of members) await request(app).post('/api/evaluation/approve').set(as(m)).send({ reference: REF });
  }

  test('appointing the committee splits the opening key and removes the back end\'s copies of the bid keys', async () => {
    const { app, bidKeys } = makeApp({ shamirOpening: true });
    const ids = await publishAndBid(app);
    expect(ids.every((id) => bidKeys.has(id))).toBe(true);
    const res = await appoint(app);
    expect(res.body.keySplit).toEqual({ threshold: 2, shares: 2 });
    expect(ids.some((id) => bidKeys.has(id))).toBe(false);
    const bids = await db.bid.findMany({ where: { tenderRef: REF } });
    expect(bids.every((b) => b.wrappedKey)).toBe(true);
    expect((await db.tender.findUnique({ where: { reference: REF } })).openingMode).toBe('SHAMIR');
  });

  test('bids arriving after the split are wrapped for the committee too', async () => {
    const { app, bidKeys } = makeApp({ shamirOpening: true });
    await request(app).post('/api/tenders').set(as(officer)).field('reference', REF).field('title', 'Laptops')
      .field('estValueKwacha', '150000').field('closesInMinutes', '5').attach('document', Buffer.from('tender doc'), 't.txt');
    await appoint(app);
    const bid = await request(app).post('/api/bids').set(as(bidders[0])).field('tenderId', REF).attach('bid', Buffer.from('Bid: K130,000'), 'b.txt');
    expect(bidKeys.has(bid.body.bidId)).toBe(false);
    expect((await db.bid.findUnique({ where: { bidId: bid.body.bidId } })).wrappedKey).toBeTruthy();
  });

  test('each member collects their share once; it cannot be issued again', async () => {
    const { app } = makeApp({ shamirOpening: true });
    await publishAndBid(app);
    await appoint(app);
    const first = await collect(app, members[0]);
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ index: expect.any(Number), of: 2, share: expect.stringMatching(/^ZPPA-SHARE:/) });
    expect((await collect(app, members[0])).status).toBe(409);
    expect((await collect(app, bidders[0])).status).toBe(403);
  });

  test('the committee cannot be changed once the key is split', async () => {
    const { app } = makeApp({ shamirOpening: true });
    await publishAndBid(app);
    await appoint(app);
    const again = await appoint(app);
    expect(again.status).toBe(409);
    expect(again.body.error).toMatch(/split/);
  });

  test('approvals on the ledger are not enough: opening needs the quorum\'s key shares', async () => {
    const { app, ledger } = makeApp({ shamirOpening: true });
    await publishAndBid(app);
    await appoint(app);
    const shares = [(await collect(app, members[0])).body.share, (await collect(app, members[1])).body.share];
    await approveAll(app, ledger);
    const none = await request(app).post('/api/evaluation/open').set(as(officer)).send({ reference: REF });
    expect(none.status).toBe(409);
    expect(none.body.error).toMatch(/needs 2 committee key shares; 0 provided/);
    expect((await provide(app, members[0], shares[0])).body).toEqual({ provided: 1, needed: 2 });
    expect((await request(app).post('/api/evaluation/open').set(as(officer)).send({ reference: REF })).body.error).toMatch(/1 provided/);
  });

  test('a share must be the member\'s own, given after they approved', async () => {
    const { app, ledger } = makeApp({ shamirOpening: true });
    await publishAndBid(app);
    await appoint(app);
    const shares = [(await collect(app, members[0])).body.share, (await collect(app, members[1])).body.share];
    expect((await provide(app, members[0], shares[0])).status).toBe(409); // not approved yet
    await approveAll(app, ledger);
    expect((await provide(app, members[0], shares[1])).status).toBe(400); // someone else's share
    expect((await provide(app, members[0], 'not a share')).status).toBe(400);
  });

  test('with the quorum\'s shares the bids open, can be read, and the shares are dropped', async () => {
    const { app, ledger } = makeApp({ shamirOpening: true });
    const ids = await publishAndBid(app);
    await appoint(app);
    const shares = [(await collect(app, members[0])).body.share, (await collect(app, members[1])).body.share];
    await approveAll(app, ledger);
    for (const [i, m] of members.entries()) await provide(app, m, shares[i]);
    const opened = await request(app).post('/api/evaluation/open').set(as(members[0])).send({ reference: REF });
    expect(opened.status).toBe(200);
    expect(opened.body.results.map((r) => r.integrity)).toEqual(['MATCH', 'MATCH', 'MATCH']);
    const file = await request(app).get('/api/evaluation/bid-file').query({ bidId: ids[0] }).set(as(members[1]));
    expect(file.text).toMatch(/^Bid 0: price/);
    const committee = await db.committeeMember.findMany({ where: { tenderRef: REF } });
    expect(committee.every((m) => m.sharePending === null && m.shareSealed === null)).toBe(true);
    const view = await request(app).get('/api/evaluation').query({ reference: REF }).set(as(members[0]));
    expect(view.body.opening).toMatchObject({ mode: 'SHAMIR', threshold: 2, shares: 2, collected: 2, provided: 0 });
  });

  test('with the setting off, nothing changes: the back end opens with its own key', async () => {
    const { app, ledger, bidKeys } = makeApp();
    const ids = await toOpened(app, ledger);
    expect(ids.every((id) => bidKeys.has(id))).toBe(true);
    const view = await request(app).get('/api/evaluation').query({ reference: REF }).set(as(members[0]));
    expect(view.body.opening).toEqual({ mode: 'SERVER' });
    expect(view.body.bids.every((b) => b.integrity === 'MATCH')).toBe(true);
  });
});

describe('Audit S1: the bid list stays private', () => {
  const view = (app, who) => {
    const req = request(app).get('/api/tender').query({ id: REF });
    return who ? req.set(as(who)) : req;
  };

  test('before closing, the public and bidders see no bid list and no count; a bidder sees only its own bid', async () => {
    const { app } = makeApp();
    await publishAndBid(app);
    const anon = await view(app);
    expect(anon.status).toBe(200);
    expect(anon.body).toMatchObject({ bids: null, bidCount: null, myBid: null });
    const mine = await view(app, bidders[0]);
    expect(mine.body).toMatchObject({ bids: null, bidCount: null });
    expect(mine.body.myBid.supplierRef).toBe(bidders[0].supplier.supplierRef);
    expect(JSON.stringify(mine.body)).not.toContain(bidders[1].supplier.supplierRef);
  });

  test('after closing, the public sees only how many bids came in', async () => {
    const { app, ledger } = makeApp();
    await publishAndBid(app);
    ledger.closeTender(REF);
    const anon = await view(app);
    expect(anon.body).toMatchObject({ bids: null, bidCount: 3 });
    for (const b of bidders) expect(JSON.stringify(anon.body)).not.toContain(b.supplier.supplierRef);
  });

  test('the publishing entity\'s officer, the appointed committee and regulators see the bids; others do not', async () => {
    const { app } = makeApp();
    await publishAndBid(app);
    await request(app).post('/api/evaluation/committee').set(as(officer)).send({ reference: REF, memberIds: members.map((m) => m.user.id) });
    const regulator = await signedIn('REGULATOR');
    const outsider = await signedIn('COMMITTEE', { fabricIdentity: 'committee3' });
    const other = await db.procuringEntity.create({ data: { code: 'MOE', name: 'Ministry of Education' } });
    const otherOfficer = await signedIn('OFFICER', { entityId: other.id });
    for (const who of [officer, members[0], regulator]) expect((await view(app, who)).body.bids).toHaveLength(3);
    for (const who of [outsider, otherOfficer, await signedIn('INSPECTOR'), await signedIn('ADMIN')]) {
      expect((await view(app, who)).body.bids).toBeNull();
    }
  });

  test('an invalid session is refused rather than treated as the public', async () => {
    const { app } = makeApp();
    await publishAndBid(app);
    const res = await request(app).get('/api/tender').query({ id: REF }).set('authorization', 'Bearer not-a-token');
    expect(res.status).toBe(401);
  });
});

describe('Audit S2: officers act only on their own procuring entity\'s tenders', () => {
  let otherOfficer;
  beforeEach(async () => {
    const other = await db.procuringEntity.create({ data: { code: 'MOE', name: 'Ministry of Education' } });
    otherOfficer = await signedIn('OFFICER', { entityId: other.id });
  });

  test('another entity\'s officer cannot appoint the committee, view, open bids or read a bid file', async () => {
    const { app, ledger } = makeApp();
    await publishAndBid(app);
    const appoint = await request(app).post('/api/evaluation/committee').set(as(otherOfficer)).send({ reference: REF, memberIds: members.map((m) => m.user.id) });
    expect(appoint.status).toBe(403);
    expect(appoint.body.error).toMatch(/another procuring entity/);
    await request(app).post('/api/evaluation/committee').set(as(officer)).send({ reference: REF, memberIds: members.map((m) => m.user.id) });
    ledger.closeTender(REF);
    for (const m of members) await request(app).post('/api/evaluation/approve').set(as(m)).send({ reference: REF });
    expect((await request(app).post('/api/evaluation/open').set(as(otherOfficer)).send({ reference: REF })).status).toBe(403);
    expect((await request(app).get('/api/evaluation').query({ reference: REF }).set(as(otherOfficer))).status).toBe(403);
    const opened = await request(app).post('/api/evaluation/open').set(as(officer)).send({ reference: REF });
    const bidId = opened.body.results[0].bidId;
    expect((await request(app).get('/api/evaluation/bid-file').query({ bidId }).set(as(otherOfficer))).status).toBe(403);
    expect((await request(app).get('/api/evaluation/bid-file').query({ bidId }).set(as(officer))).status).toBe(200);
  });

  test('the list of tenders to evaluate shows only the officer\'s own entity', async () => {
    const { app } = makeApp();
    await publishAndBid(app);
    expect((await request(app).get('/api/evaluation/tenders').set(as(otherOfficer))).body).toEqual([]);
    expect((await request(app).get('/api/evaluation/tenders').set(as(officer))).body).toHaveLength(1);
  });

  test('an officer with no procuring entity cannot act on any tender', async () => {
    const { app } = makeApp();
    await publishAndBid(app);
    const loose = await signedIn('OFFICER', { entityId: null });
    expect((await request(app).get('/api/evaluation').query({ reference: REF }).set(as(loose))).status).toBe(403);
  });
});

describe('Audit C1: only real tampering fails a bid at opening', () => {
  async function approved(app, ledger) {
    const ids = await publishAndBid(app);
    await request(app).post('/api/evaluation/committee').set(as(officer)).send({ reference: REF, memberIds: members.map((m) => m.user.id) });
    ledger.closeTender(REF);
    for (const m of members) await request(app).post('/api/evaluation/approve').set(as(m)).send({ reference: REF });
    return ids;
  }
  const open = (app) => request(app).post('/api/evaluation/open').set(as(officer)).send({ reference: REF });

  test('a bid IPFS cannot return just now stays sealed, and opening again opens it', async () => {
    const { app, ledger, flaky } = makeApp();
    const ids = await approved(app, ledger);
    flaky.add((await db.bid.findUnique({ where: { bidId: ids[1] } })).cid);
    const first = await open(app);
    expect(first.status).toBe(200);
    expect(first.body.results.find((r) => r.bidId === ids[1])).toMatchObject({ integrity: null, unreadable: true,
      reason: expect.stringMatching(/try opening again/) });
    expect((await db.bid.findUnique({ where: { bidId: ids[1] } })).integrity).toBeNull();
    expect(await db.auditLog.count({ where: { action: 'bid.open_failed' } })).toBe(1);

    const second = await open(app);
    expect(second.body.results).toEqual([expect.objectContaining({ bidId: ids[1], integrity: 'MATCH' })]);
    expect((await db.bid.findMany()).every((b) => b.integrity === 'MATCH')).toBe(true);
  });

  test('a bid whose key cannot be loaded stays sealed instead of failing', async () => {
    const { app, ledger, bidKeys } = makeApp();
    const ids = await approved(app, ledger);
    const key = bidKeys.get(ids[0]);
    bidKeys.delete(ids[0]);
    const first = await open(app);
    expect(first.body.results.find((r) => r.bidId === ids[0])).toMatchObject({ integrity: null, unreadable: true });
    bidKeys.set(ids[0], key);
    expect((await open(app)).body.results).toEqual([expect.objectContaining({ bidId: ids[0], integrity: 'MATCH' })]);
  });

  test('a decryption tag that does not check out is tampering', async () => {
    const { app, ledger, bidKeys } = makeApp();
    const ids = await approved(app, ledger);
    bidKeys.set(ids[2], Buffer.alloc(32, 7)); // the wrong key: GCM authentication fails
    const res = await open(app);
    expect(res.body.results.find((r) => r.bidId === ids[2])).toMatchObject({ integrity: 'MISMATCH', reason: expect.stringMatching(/altered/) });
  });

  test('if the ledger already recorded an opening, retrying does not submit it again', async () => {
    const { app, ledger } = makeApp();
    const ids = await approved(app, ledger);
    await open(app);
    await db.bid.update({ where: { bidId: ids[0] }, data: { integrity: null, plainHash: null, openedAt: null } }); // the database write was lost
    const again = await open(app);
    expect(again.body.results).toEqual([expect.objectContaining({ bidId: ids[0], integrity: 'MATCH' })]);
    expect(ledger.calls.filter((c) => c.fn === 'BidContract:OpenBid' && c.args[1] === ids[0])).toHaveLength(1);
  });
});

describe('Audit C3: a bid that reached the ledger but not the database is rebuilt', () => {
  beforeAll(() => { process.env.BID_MASTER_KEY = 'ef'.repeat(32); }); // a test master key, never the one in data/

  test('the bidder\'s retry repairs it, and the rebuilt bid opens', async () => {
    let fail = true;
    const real = dbStore(db);
    const store = { ...real, async addBid(b) { if (fail) { fail = false; throw new Error('database connection lost'); } return real.addBid(b); } };
    const { app, ledger } = makeApp({ keys: bidKeyStore(db), store });
    await request(app).post('/api/tenders').set(as(officer)).field('reference', REF).field('title', 'Laptops')
      .field('estValueKwacha', '150000').field('closesInMinutes', '5').attach('document', Buffer.from('tender doc'), 't.txt');
    const first = await request(app).post('/api/bids').set(as(bidders[0])).field('tenderId', REF).attach('bid', Buffer.from('Bid: K130,000'), 'b.txt');
    expect(first.status).toBe(500);
    expect(await db.bid.count()).toBe(0); // on the ledger, missing here

    const retry = await request(app).post('/api/bids').set(as(bidders[0])).field('tenderId', REF).attach('bid', Buffer.from('Bid: K130,000'), 'b.txt');
    expect(retry.status).toBe(409);
    const [rebuilt] = await db.bid.findMany();
    expect(rebuilt).toMatchObject({ tenderRef: REF, supplierRef: bidders[0].supplier.supplierRef, fileName: 'b.txt' });
    expect(await db.bidKey.count()).toBe(1); // the retry's own key was removed; the first bid's key is kept

    await request(app).post('/api/evaluation/committee').set(as(officer)).send({ reference: REF, memberIds: members.map((m) => m.user.id) });
    ledger.closeTender(REF);
    for (const m of members) await request(app).post('/api/evaluation/approve').set(as(m)).send({ reference: REF });
    const opened = await request(app).post('/api/evaluation/open').set(as(officer)).send({ reference: REF });
    expect(opened.body.results).toEqual([expect.objectContaining({ bidId: rebuilt.bidId, integrity: 'MATCH' })]);
  });

  test('the administrator\'s reconcile route repairs openings, is safe to repeat, and is admin-only', async () => {
    const { app, ledger } = makeApp();
    const ids = await toOpened(app, ledger);
    await db.bid.update({ where: { bidId: ids[0] }, data: { integrity: null, plainHash: null, openedAt: null } });
    const admin = await signedIn('ADMIN');
    const run = () => request(app).post('/api/admin/reconcile').set(as(admin)).send({ reference: REF });
    const first = await run();
    expect(first.body).toMatchObject({ repaired: [`bid ${ids[0]} marked opened, as on the ledger`] });
    expect((await run()).body.repaired).toEqual([]);
    expect((await db.bid.findUnique({ where: { bidId: ids[0] } })).integrity).toBe('MATCH');
    expect((await request(app).post('/api/admin/reconcile').set(as(officer)).send({ reference: REF })).status).toBe(403);
  });

  test('publishing again with the same document finishes a half-done publication; a different one is refused', async () => {
    let fail = true;
    const real = dbStore(db);
    const store = { ...real, async addTender(t) { if (fail) { fail = false; throw new Error('database connection lost'); } return real.addTender(t); } };
    const { app, ledger } = makeApp({ store });
    const publish = (doc) => request(app).post('/api/tenders').set(as(officer)).field('reference', REF).field('title', 'Laptops')
      .field('estValueKwacha', '150000').field('closesInMinutes', '5').attach('document', Buffer.from(doc), 't.txt');
    expect((await publish('tender doc')).status).toBe(500);
    expect((await publish('a different doc')).status).toBe(409);
    const again = await publish('tender doc');
    expect(again.status).toBe(201);
    expect(again.body.closingTime).toBe(ledger.tenders.get(REF).closingTime);
    expect(ledger.calls.filter((c) => c.fn === 'TenderContract:PublishTender')).toHaveLength(3); // tried, but recorded once
    expect((await publish('tender doc')).status).toBe(409); // now a real duplicate
  });
});

describe('Audit C4: four eyes on prices, and the quorum on the recommendation', () => {
  const price = (app, who, bidId, priceKwacha) => request(app).post('/api/evaluation/price').set(as(who)).send({ bidId, priceKwacha });

  test('a price counts only once a second member confirms the same figure', async () => {
    const { app, ledger } = makeApp();
    const [id] = await toOpened(app, ledger);
    expect((await price(app, members[0], id, 130000)).body.status).toBe('AWAITING_CONFIRMATION');
    expect((await price(app, members[0], id, 131000)).status).toBe(409); // cannot confirm or overwrite your own
    let view = (await request(app).get('/api/evaluation').query({ reference: REF }).set(as(members[1]))).body;
    expect(view.bids.find((b) => b.bidId === id).price).toMatchObject({ status: 'AWAITING_CONFIRMATION', enteredByMe: false });
    expect(view.ranking.rows.find((r) => r.bidId === id).financial).toBeNull(); // not counted yet
    expect((await price(app, members[1], id, 130000)).body.status).toBe('CONFIRMED');
    view = (await request(app).get('/api/evaluation').query({ reference: REF }).set(as(members[1]))).body;
    expect(view.bids.find((b) => b.bidId === id).price).toMatchObject({ status: 'CONFIRMED', enteredBy: members[0].user.name, confirmedBy: members[1].user.name });
    expect((await price(app, members[1], id, 1)).status).toBe(409); // confirmed prices are final
  });

  test('a different figure is flagged, not overwritten, until two members agree', async () => {
    const { app, ledger } = makeApp();
    const [id] = await toOpened(app, ledger);
    await price(app, members[0], id, 130000);
    expect((await price(app, members[1], id, 103000)).body.status).toBe('MISMATCH');
    const bid = await db.bid.findUnique({ where: { bidId: id } });
    expect(Number(bid.priceNgwee)).toBe(13_000_000); // the first figure is kept
    expect(Number(bid.priceDisputedNgwee)).toBe(10_300_000);
    expect(await db.auditLog.count({ where: { action: 'bid.price_mismatch' } })).toBe(1);
    // The first member re-reads the document and agrees with the second figure
    expect((await price(app, members[0], id, 103000)).body.status).toBe('CONFIRMED');
    expect(Number((await db.bid.findUnique({ where: { bidId: id } })).priceNgwee)).toBe(10_300_000);
  });

  test('a recommendation is not made on unconfirmed prices', async () => {
    const { app, ledger } = makeApp();
    const ids = await toOpened(app, ledger);
    for (const id of ids) {
      await price(app, members[0], id, 130000);
      for (const m of members) await request(app).post('/api/evaluation/score').set(as(m)).send({ bidId: id, technicalScore: 80, comment: 'Meets the specification' });
    }
    const res = await request(app).post('/api/evaluation/recommend').set(as(members[0])).send({ reference: REF, bidId: ids[0] });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/confirmed by a second member/);
  });

  test('one member alone cannot make the recommendation; votes for different bids do not add up', async () => {
    const { app, ledger } = makeApp();
    const ids = await toOpened(app, ledger);
    await scoreAll(app, ids, [[80, 70], [90, 90], [70, 70]]);
    const why = 'x'.repeat(60);
    expect((await request(app).post('/api/evaluation/recommend').set(as(members[0])).send({ reference: REF, bidId: ids[1] })).body)
      .toMatchObject({ status: 'AWAITING_VOTES', votes: 1, needed: 2 });
    expect((await request(app).post('/api/evaluation/recommend').set(as(members[1])).send({ reference: REF, bidId: ids[0], justification: why })).status).toBe(202);
    expect(await db.recommendation.count()).toBe(0);
    const view = (await request(app).get('/api/evaluation').query({ reference: REF }).set(as(officer))).body;
    expect(view.votes.cast).toHaveLength(2);
    // The first member changes their vote to agree: now the quorum has voted for the same bid
    const done = await request(app).post('/api/evaluation/recommend').set(as(members[0])).send({ reference: REF, bidId: ids[0] });
    expect(done.status).toBe(201);
    expect(done.body.endorsedBy).toEqual([members[0].user.name, members[1].user.name].sort());
    const saved = await db.recommendation.findUnique({ where: { tenderRef: REF } });
    expect(saved.report.decision.endorsedBy).toHaveLength(2);
  });
});
