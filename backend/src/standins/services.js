// Stand-ins for the PACRA and ZRA systems that ZPPA's e-GP already integrates with (Chapter 3, 3.5.2).
// Each is a separate HTTP service; the back end reaches them only through their URLs (PACRA_API_URL, ZRA_API_URL),
// so pointing those settings at the real services replaces the stand-ins without code changes.
import fs from 'node:fs';
import crypto from 'node:crypto';
import express from 'express';
import { registryStore, RegistryError } from './registry-store.js';

export const STANDIN_HEADER = 'x-standin-key';

/**
 * The stand-ins answer only the back end's own clients, which send the shared secret STANDIN_KEY (audit S3): nobody
 * else on the network can read the SMS log or post a payment instruction. With no key (unit tests) nothing is checked.
 * `open` lets one request through without the key (the demonstration SMS inbox when DEMO_MODE=on).
 */
export function requireStandinKey(key, open = () => false) {
  const expected = key ? Buffer.from(key) : null;
  return (req, res, next) => {
    if (!expected || open(req)) return next();
    const given = Buffer.from(String(req.get(STANDIN_HEADER) ?? ''));
    if (given.length === expected.length && crypto.timingSafeEqual(given, expected)) return next();
    return res.status(401).json({ error: 'This service only answers the procurement back end.' });
  };
}

export function pacraStandIn({ key, store = registryStore() } = {}) {
  const r = express.Router();
  r.use(requireStandinKey(key));
  r.get('/api/companies/:registrationNumber', (req, res) => {
    const company = store.company(req.params.registrationNumber);
    if (!company) return res.status(404).json({ error: 'No company with that registration number.' });
    res.json(company);
  });
  return r;
}

export function zraStandIn({ key, store = registryStore() } = {}) {
  const r = express.Router();
  r.use(requireStandinKey(key));
  r.get('/api/taxpayers/:tpin', (req, res) => {
    const taxpayer = store.taxpayer(req.params.tpin);
    if (!taxpayer) return res.status(404).json({ error: 'No taxpayer with that TPIN.' });
    res.json(taxpayer);
  });
  return r;
}

/**
 * The PACRA and ZRA stand-in registers for the small demonstration site in the front end (/stand-ins). Anyone may
 * read them (fictional records only). A signed-in administrator can add a company in one step, in any state (to show
 * a refusal). With selfService, anyone can also go through the real steps, which only ever give an active company
 * with a valid clearance. server.js mounts this only while the stand-ins are in use.
 */
export function standInRegisters({ store = registryStore(), auth, selfService = false, limit = (_req, _res, next) => next() } = {}) {
  const r = express.Router();
  const matches = (q, ...fields) => !q || fields.some((f) => String(f ?? '').toLowerCase().includes(q));
  const named = (t) => ({ ...t, name: store.company(t.registrationNumber)?.name ?? null });
  r.get('/pacra/companies', (req, res) => {
    const q = String(req.query.q ?? '').trim().toLowerCase();
    res.json(store.companies().filter((c) => matches(q, c.registrationNumber, c.name)));
  });
  r.get('/zra/taxpayers', (req, res) => {
    const q = String(req.query.q ?? '').trim().toLowerCase();
    res.json(store.taxpayers().map(named).filter((t) => matches(q, t.tpin, t.name)));
  });
  if (auth) {
    r.post('/companies', express.json(), auth.requireAuth, auth.requireRole('ADMIN'), async (req, res, next) => {
      try {
        const { company, taxpayer } = store.add(req.body ?? {});
        await auth.audit(req.user.id, 'standin.company_added', { registrationNumber: company.registrationNumber, tpin: taxpayer.tpin,
          status: company.status, clearance: taxpayer.clearance?.status ?? 'NONE' }, req.ip);
        res.status(201).json({ company, taxpayer: named(taxpayer) });
      } catch (err) { next(err); }
    });
  }
  // Administrators remove a company added for a demonstration (the guided demo cleans up after itself this way)
  if (auth) {
    r.delete('/companies/:registrationNumber', auth.requireAuth, auth.requireRole('ADMIN'), async (req, res, next) => {
      try {
        const { company } = store.remove(req.params.registrationNumber);
        await auth.audit(req.user.id, 'standin.company_removed', { registrationNumber: company.registrationNumber }, req.ip);
        res.status(204).end();
      } catch (err) { next(err); }
    });
  }
  // Self-service, like the real services: anyone registers a company at PACRA, then a TPIN and a tax clearance at ZRA.
  // Limited per address; switched off with STANDIN_SELF_SERVICE=off.
  if (selfService) {
    const step = (fn, audit) => [limit, express.json(), async (req, res, next) => {
      try {
        const out = fn(req.body ?? {});
        if (auth) await auth.audit(null, audit, out, req.ip);
        res.status(201).json(out);
      } catch (err) { next(err); }
    }];
    r.post('/pacra/companies', ...step((b) => store.registerCompany(b), 'standin.pacra_registered'));
    r.post('/zra/taxpayers', ...step((b) => named(store.registerTaxpayer(b)), 'standin.zra_tpin'));
    r.post('/zra/clearances', ...step((b) => named(store.issueClearance(b)), 'standin.zra_clearance'));
  }
  // Errors answered here: this router is mounted after the app's own error handler
  r.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request was not valid JSON.' });
    if (err instanceof RegistryError || err.status) return res.status(err.status ?? 400).json({ error: err.message });
    console.error(err);
    return res.status(500).json({ error: 'Something went wrong.' });
  });
  return r;
}

// Stand-in for IFMIS, the government payment system (Chapter 3, 3.5.6). It accepts payment instructions and returns
// a payment reference. The same payment ID always gets the same reference, so a retried instruction is not paid twice.
// Like the real system it keeps its records: given a file, references carry on after a restart instead of repeating.
export function ifmisStandIn({ file, key } = {}) {
  const r = express.Router();
  r.use(requireStandinKey(key));
  r.use(express.json());
  const saved = file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { next: 1, instructions: [] };
  const instructions = new Map(saved.instructions.map((i) => [i.paymentId, i]));
  let next = saved.next;
  const save = () => file && fs.writeFileSync(file, JSON.stringify({ next, instructions: [...instructions.values()] }, null, 2));
  r.post('/api/payment-instructions', (req, res) => {
    const { paymentId, contractRef, milestoneRef, amountNgwee, payeeRef } = req.body ?? {};
    if (!paymentId || !contractRef || !milestoneRef || !(Number(amountNgwee) > 0) || !payeeRef) {
      return res.status(400).json({ error: 'paymentId, contractRef, milestoneRef, amountNgwee and payeeRef are required.' });
    }
    const existing = instructions.get(paymentId);
    if (existing) {
      if (existing.amountNgwee !== Number(amountNgwee)) return res.status(409).json({ error: 'That payment ID was used for a different amount.' });
      return res.json(existing);
    }
    const instruction = { paymentId, contractRef, milestoneRef, amountNgwee: Number(amountNgwee), payeeRef,
      ifmisRef: `IFMIS-${new Date().getUTCFullYear()}-${String(next++).padStart(6, '0')}`, status: 'ACCEPTED',
      receivedAt: new Date().toISOString() };
    instructions.set(paymentId, instruction);
    save();
    res.status(201).json(instruction);
  });
  return r;
}

// Stand-in for an SMS gateway (Chapter 3, 3.5.10). It accepts messages and lists them, so a demonstration can show
// what each phone would have received. A real gateway replaces it through SMS_API_URL.
export function smsStandIn({ key, demoMode = false } = {}) {
  const r = express.Router();
  // The inbox (reading the list) is open only in presentation mode, for the old prototype page; sending always needs the key
  r.use(requireStandinKey(key, (req) => demoMode && req.method === 'GET' && req.path === '/api/messages'));
  r.use(express.json());
  const messages = [];
  r.post('/api/messages', (req, res) => {
    const { to, message } = req.body ?? {};
    if (!/^\+\d{9,15}$/.test(to ?? '')) return res.status(400).json({ error: 'The number must be in international format, e.g. +260971234567.' });
    if (!message) return res.status(400).json({ error: 'The message is empty.' });
    const sent = { messageId: `SMS-${String(messages.length + 1).padStart(6, '0')}`, to, message, at: new Date().toISOString() };
    messages.push(sent);
    res.status(201).json(sent);
  });
  r.get('/api/messages', (_req, res) => res.json([...messages].reverse()));
  return r;
}
