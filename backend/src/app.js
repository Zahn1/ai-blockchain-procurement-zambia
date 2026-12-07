// HTTP API: sign-in and administration (3.5.1), tender publication (3.5.3) and encrypted bid submission (3.5.4).
// Dependencies are passed in so tests can replace the ledger, IPFS and storage with fakes.
import express from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import { root, config, actors, committeeIdentities as defaultCommittee, inspectorIdentities as defaultInspectors,
  regulatorIdentities as defaultRegulators } from './config.js';
import { sha256, encrypt, newKey } from './sealed.js';
import { sign, verify } from './receipt.js';
import { wrapKey } from './shamir.js';
import { authRoutes } from './auth-routes.js';
import { supplierRoutes, bidBlocker } from './supplier-routes.js';
import { evaluationRoutes } from './evaluation-routes.js';
import { contractRoutes } from './contract-routes.js';
import { oversightRoutes } from './oversight-routes.js';
import { publicRoutes, publicCid } from './public-routes.js';
import { reportRoutes } from './reports.js';
import { dashboardRoutes } from './dashboard-routes.js';
import { demoRoutes } from './demo-routes.js';
import { securityHeaders, rateLimit, PROTOTYPE_CSP } from './protection.js';
import { upload, requestError } from './uploads.js';
import { createReconciler } from './reconcile.js';
import { wrap, paging, pageOf } from './http.js';
import { createLive } from './live.js';
import { METHODS, lusakaYear, nextReference } from './references.js';


const ID = /^[A-Za-z0-9._/-]{3,64}$/;

const silent = { tenderPublished() {}, bidReceived() {}, contractAwarded() {}, paymentMade() {}, flush: async () => {} };
const noRisk = { assess: async () => null, disabled: true }; // no AI service configured (tests): nothing to fail closed on

export function createApp({ ledger, ipfs, store, keys, receiptSigner, db, auth, registries, ifmis, notifier = silent, risk = noRisk,
  committeeIdentities = defaultCommittee, inspectorIdentities = defaultInspectors, regulatorIdentities = defaultRegulators,
  shamirOpening = config.shamirOpening, demoMode = config.demoMode, limits = config.limits, trustProxy = config.trustProxy, live = createLive() }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy); // audit S6: the real client address for the per-address limits
  app.use(securityHeaders);
  app.use(express.json({ limit: '100kb' }));
  app.locals.live = live;
  app.use(live.announce); // after each successful change, open pages are told to reload (live.js)
  app.use(['/api/auth/login', '/api/auth/setup', '/api/auth/code', '/api/auth/password'], rateLimit({ max: limits.signIn, minutes: 15,
    message: 'Too many sign-in attempts from this connection. Wait 15 minutes and try again.' }));
  app.use('/api/register', rateLimit({ max: limits.register, minutes: 60,
    message: 'Too many registrations from this connection. Wait an hour and try again.' }));
  // The old single-page prototype (backend/public) is served only in presentation mode (audit U6). It keeps its script
  // inline, so only its own files get the looser policy.
  if (demoMode) {
    app.use(express.static(path.join(root, 'public'), { setHeaders: (res) => res.set('Content-Security-Policy', PROTOTYPE_CSP) }));
  }

  const bad = (res, message) => res.status(400).json({ error: message });
  const officer = [auth.requireAuth, auth.requireRole('OFFICER')];
  const bidder = [auth.requireAuth, auth.requireRole('SUPPLIER')];
  const reconciler = createReconciler({ db, ledger, keys, officerIdentity: actors.officer });

  // Live updates (live.js): signed in, or the public portal's stream
  app.get('/api/live', auth.requireAuth, live.signedIn);
  app.get('/api/public/live', live.anonymous);

  app.use('/api', authRoutes({ db, auth, committeeIdentities, inspectorIdentities, regulatorIdentities }));
  app.use('/api', supplierRoutes({ db, auth, registries }));
  app.use('/api', evaluationRoutes({ db, auth, ledger, ipfs, keys, officerIdentity: actors.officer, shamirOpening }));
  app.use('/api', contractRoutes({ db, auth, ledger, ipfs, ifmis, notifier, risk, officerIdentity: actors.officer }));
  app.use('/api', oversightRoutes({ db, auth, ledger, officerIdentity: actors.officer }));
  app.use('/api', publicRoutes({ db, ledger, officerIdentity: actors.officer }));
  app.use('/api', reportRoutes({ db, auth, ledger, officerIdentity: actors.officer }));
  app.use('/api', demoRoutes({ db, auth, demoMode }));
  app.use('/api', dashboardRoutes({ db, auth, ledger, officerIdentity: actors.officer }));

  const entityOf = (user) => (user.entityId ? db.procuringEntity.findUnique({ where: { id: user.entityId } }) : null);

  // The procurement methods, and the reference the officer's next tender would get (shown on the publish form; the
  // number is fixed only when the tender is published, in case another officer of the same entity publishes first)
  app.get('/api/tenders/next-reference', officer, wrap(async (req, res) => {
    const method = String(req.query.method ?? 'ONB').toUpperCase();
    if (!METHODS[method]) return bad(res, `Choose a procurement method: ${Object.keys(METHODS).join(', ')}.`);
    const entity = await entityOf(req.user);
    if (!entity) return res.status(403).json({ error: 'Your account is not linked to a procuring entity. Ask the administrator.', source: 'auth' });
    const year = lusakaYear();
    res.json({ reference: nextReference(await store.tenderReferences(`${entity.code}/`, `/${year}`), { code: entity.code, method, year }),
      entity: entity.name, methods: METHODS });
  }));

  // 3.5.3: publish a tender. The document goes to IPFS; its SHA-256 hash and the closing time go on the ledger.
  // The reference is given by the system (references.js), e.g. MOH/ONB/032/2026. Scripts and tests may still give
  // their own.
  app.post('/api/tenders', officer, upload.single('document'), wrap(async (req, res) => {
    const { title } = req.body;
    const given = String(req.body.reference ?? '').trim();
    const method = String(req.body.method ?? 'ONB').trim().toUpperCase();
    const estValue = Math.round(Number(req.body.estValueKwacha) * 100); // ngwee
    // The closing date and time (audit U3), or "closes in N minutes" (kept for presentation mode and scripts)
    const closingAt = req.body.closingTime ? new Date(String(req.body.closingTime))
      : new Date(Date.now() + Number(req.body.closesInMinutes) * 60_000);
    const ahead = closingAt.getTime() - Date.now();
    if (!req.file) return bad(res, 'Attach the tender document.');
    const cleanTitle = String(title ?? '').trim();
    if (cleanTitle.length < 5 || cleanTitle.length > 200) return bad(res, 'The title must be 5–200 characters.');
    if (given && !ID.test(given)) return bad(res, 'Reference must be 3–64 characters: letters, digits, . _ / -');
    if (!given && !METHODS[method]) return bad(res, `Choose a procurement method: ${Object.keys(METHODS).join(', ')}.`);
    if (!(estValue > 0)) return bad(res, 'Estimated value must be a positive amount in kwacha.');
    if (!(ahead >= 60_000 && ahead <= 90 * 86_400_000)) return bad(res, 'Closing time must be between 1 minute and 90 days from now.');

    const entity = given ? null : await entityOf(req.user);
    if (!given && !entity) return res.status(403).json({ error: 'Your account is not linked to a procuring entity, so the tender cannot be numbered. Ask the administrator.', source: 'auth' });
    const year = lusakaYear();
    const taken = []; // numbers found already on the ledger (another officer published at the same moment)
    const numbered = async () => nextReference([...await store.tenderReferences(`${entity.code}/`, `/${year}`), ...taken],
      { code: entity.code, method, year });
    let reference = given || await numbered();

    const docHash = sha256(req.file.buffer);
    const cid = await ipfs.add(req.file.buffer, req.file.originalname);
    let closingTime = closingAt.toISOString().replace(/\.\d{3}Z$/, 'Z');
    // Safe to repeat (audit C3): if an earlier attempt reached the ledger but not the database, the same document
    // and value finish it, with the closing time already on the ledger. Anything else is a real duplicate.
    async function finishEarlierAttempt(err) {
      const fromLedger = err.name === 'LedgerError' || err.constructor?.name === 'LedgerError';
      const onLedger = fromLedger && !(await store.getTender(reference))
        ? await ledger.evaluate(actors.officer, 'TenderContract:ReadTender', reference).catch(() => null) : null;
      if (!(onLedger?.docHashes?.[0] === docHash && onLedger.estValue === estValue && onLedger.version === 1)) throw err;
      const [first] = await ledger.evaluate(actors.officer, 'TenderContract:GetTenderHistory', reference);
      closingTime = onLedger.closingTime;
      return { txId: first.txId, block: 0 };
    }
    let tx;
    for (;;) {
      try {
        tx = await ledger.submit(actors.officer, 'TenderContract:PublishTender',
          reference, estValue, closingTime, JSON.stringify([docHash]), 2);
      } catch (err) {
        // A number the system gave was taken a moment ago by another officer of the same entity: take the next one
        if (!given && /already exists/.test(err.message) && taken.length < 5) {
          taken.push(reference);
          reference = await numbered();
          continue;
        }
        tx = await finishEarlierAttempt(err);
      }
      break;
    }

    // Title and file name stay off-chain (ledger rule: hashes, IDs, amounts and statuses only)
    const record = { reference, title: cleanTitle, fileName: req.file.originalname, docHash, cid,
      closingTime, txId: tx.txId, block: tx.block, publishedAt: new Date().toISOString() };
    await store.addTender({ ...record, publishedById: req.user.id });
    await auth.audit(req.user.id, 'tender.published', { reference, txId: tx.txId }, req.ip);
    notifier.tenderPublished(record);
    res.status(201).json(record);
  }));

  // The whole list, or one page of it with ?page= (audit C5)
  app.get('/api/tenders', wrap(async (req, res) => {
    const p = paging(req.query);
    if (!p) return res.json(await store.listTenders());
    const { items, total } = store.pageTenders ? await store.pageTenders(p)
      : await store.listTenders().then((all) => ({ items: all.slice(p.skip, p.skip + p.take), total: all.length }));
    res.json(pageOf(items, total, p));
  }));

  // Sign-in is optional here: a session, if sent, must be valid; without one the caller is the public.
  const optionalAuth = (req, res, next) => (req.headers.authorization ? auth.requireAuth(req, res, next) : next());

  /** Who sees the list of bids on a tender (audit S1): its own entity's officers, its committee and regulators. */
  function seesBids(user, row) {
    if (user?.role === 'REGULATOR') return true;
    if (user?.role === 'OFFICER') return !!row && !!user.entityId && row.publishedBy?.entityId === user.entityId;
    if (user?.role === 'COMMITTEE') return !!row?.committee.some((m) => m.userId === user.id);
    return false;
  }

  // Ledger view of one tender, with its full version history. IDs contain slashes, so they go in the query string.
  // Bids stay private: the public and bidders see no bid list (bidder codes would identify companies), only a count
  // once bidding has closed, and a bidder sees its own bid.
  app.get('/api/tender', optionalAuth, wrap(async (req, res) => {
    const id = req.query.id;
    if (!ID.test(id ?? '')) return bad(res, 'Give a valid tender reference.');
    const [tender, history, bids] = await Promise.all([
      ledger.evaluate(actors.officer, 'TenderContract:ReadTender', id),
      ledger.evaluate(actors.officer, 'TenderContract:GetTenderHistory', id),
      ledger.evaluate(actors.officer, 'BidContract:GetBidsForTender', id),
    ]);
    const row = req.user ? await db.tender.findUnique({ where: { reference: id }, include: { publishedBy: true, committee: true } }) : null;
    const full = seesBids(req.user, row);
    const closed = Date.now() >= new Date(tender.closingTime).getTime();
    const ref = req.user?.role === 'SUPPLIER' ? req.user.supplier?.supplierRef : null;
    res.json({ tender, history, bids: full ? bids : null, bidCount: full || closed ? bids.length : null,
      myBid: ref ? bids.find((b) => b.supplierRef === ref) ?? null : null, offChain: await store.getTender(id) });
  }));

  // 3.5.3: check a document against the hashes recorded on the ledger for a tender.
  app.post('/api/verify', upload.single('document'), wrap(async (req, res) => {
    const id = req.body.reference;
    if (!req.file) return bad(res, 'Attach the document to check.');
    if (!ID.test(id ?? '')) return bad(res, 'Give a valid tender reference.');
    const tender = await ledger.evaluate(actors.officer, 'TenderContract:ReadTender', id);
    const hash = sha256(req.file.buffer);
    res.json({ reference: id, hash, onLedger: tender.docHashes, matches: tender.docHashes.includes(hash) });
  }));

  // 3.5.4: submit a sealed bid. Encrypted with a fresh AES-256-GCM key, stored on IPFS, hash recorded on the
  // ledger. The chaincode rejects it if the tender has closed. The supplier gets a signed receipt.
  // The code name is the bidder's company's (one per PACRA number), never taken from the form.
  // The company must still be verified and its ZRA tax clearance in date (3.5.2).
  app.post('/api/bids', bidder, upload.single('bid'), wrap(async (req, res) => {
    const { tenderId } = req.body;
    const blocked = bidBlocker(req.user.supplier);
    if (blocked) return res.status(403).json({ error: blocked, source: 'auth' });
    const { supplierRef } = req.user.supplier;
    if (!req.file) return bad(res, 'Attach the bid document.');
    if (!ID.test(tenderId ?? '')) return bad(res, 'Choose a tender.');

    const key = newKey();
    const sealed = encrypt(req.file.buffer, key);
    const cipherHash = sha256(sealed);
    const bidId = `BID-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const cid = await ipfs.add(sealed, `${bidId}.enc`);
    // The key is saved before the ledger submission, so a crash after the ledger accepts the bid cannot leave a bid
    // nobody can open (audit C2); if the ledger refuses the bid, the key is removed again.
    await keys.storeBidKey(bidId, key, { tenderRef: tenderId, supplierId: req.user.supplier.pacraNumber, supplierRef, cid,
      cipherHash, fileName: req.file.originalname });
    let tx;
    try {
      tx = await ledger.submit(actors.gateway, 'BidContract:SubmitBid', tenderId, bidId, supplierRef, cipherHash);
    } catch (err) {
      await keys.deleteBidKey(bidId);
      // The company's earlier bid may be on the ledger but missing from the database (audit C3): repair it
      if (/already bid/.test(err.message)) await reconciler.tender(tenderId).catch(() => null);
      throw err;
    }

    const receipt = sign({ bidId, tenderId, supplierRef, cipherHash, cid,
      submittedAt: tx.result.submittedAt, txId: tx.txId, block: tx.block }, ...(await receiptSigner()));
    await store.addBid({ bidId, tenderId, supplierRef, supplierId: req.user.supplier.pacraNumber, cid, cipherHash,
      fileName: req.file.originalname, txId: tx.txId, submittedAt: tx.result.submittedAt });
    // With key splitting (FR-BID-07) the key is wrapped for the committee's shares and the back end's copy is removed
    const tender = await db.tender.findUnique({ where: { reference: tenderId }, select: { openingMode: true, openingPublicKey: true } });
    if (tender?.openingMode === 'SHAMIR') {
      await db.bid.update({ where: { bidId }, data: { wrappedKey: wrapKey(key, tender.openingPublicKey) } });
      await keys.deleteBidKey(bidId);
    }
    await auth.audit(req.user.id, 'bid.submitted', { bidId, tenderId, txId: tx.txId }, req.ip);
    notifier.bidReceived(req.user, receipt);
    res.status(201).json(receipt);
  }));

  // Administrator: rebuild what the database is missing for one tender from the ledger (audit C3). Safe to repeat.
  app.post('/api/admin/reconcile', auth.requireAuth, auth.requireRole('ADMIN'), wrap(async (req, res) => {
    const reference = String(req.body.reference ?? '');
    if (!ID.test(reference)) return bad(res, 'Give a valid tender reference.');
    const result = await reconciler.tender(reference);
    await auth.audit(req.user.id, 'reconcile.run', { reference, repaired: result.repaired }, req.ip);
    res.json(result);
  }));

  // Anyone can check a receipt's signature.
  app.post('/api/receipts/verify', (req, res) => {
    res.json({ valid: verify(req.body) });
  });

  // Raw IPFS content: tender documents, and bids only as their unreadable encrypted files (3.5.9: no bid contents
  // or personal data in public). Signed contracts and certificates are checked by hash, not served.
  app.get('/api/ipfs/:cid', wrap(async (req, res) => {
    if (!/^[a-z0-9]{20,100}$/i.test(req.params.cid)) return bad(res, 'Invalid CID.');
    if (!(await publicCid(db, req.params.cid))) return res.status(404).json({ error: 'Not a published file.' });
    res.type('application/octet-stream').send(await ipfs.cat(req.params.cid));
  }));

  // Ledger rejections become 409 with the chaincode's reason; sign-in and role errors keep their status.
  app.use((err, _req, res, _next) => {
    const rejected = requestError(err); // bad JSON, too large, or an upload outside the rules (audit S5)
    if (rejected) return res.status(rejected[0]).json({ error: rejected[1], source: 'request' });
    if (err.name === 'AuthError' || err.constructor?.name === 'AuthError') {
      return res.status(err.status).json({ error: err.message, source: 'auth' });
    }
    if (err.name === 'LedgerError' || err.constructor?.name === 'LedgerError') {
      return res.status(409).json({ error: err.message, source: 'ledger' });
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server. See the server log.' });
  });

  return app;
}
