// The PACRA and ZRA stand-in registers: the fixed fictional records (registry-data.js) plus companies added for a
// demonstration (front end /stand-ins), either by an administrator in one step or by anyone through the same steps as
// the real services: register the company at PACRA, register for a TPIN at ZRA, then apply for tax clearance.
// Added records are kept in a file, so they are still there after a restart. Nothing is sent to the real PACRA or ZRA.
import fs from 'node:fs';
import { pacraCompanies, zraTaxpayers } from './registry-data.js';

export const MAX_ADDED = 200; // enough for any demonstration, and a ceiling if the self-service steps are misused
export const COMPANY_STATUSES = ['ACTIVE', 'DEREGISTERED'];
export const CLEARANCES = ['VALID', 'EXPIRED', 'NONE'];

export class RegistryError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const isoDate = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * 86_400_000);

export function registryStore({ file, now = () => new Date() } = {}) {
  let added = file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
  const save = () => {
    if (!file) return;
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(added, null, 2));
    fs.renameSync(`${file}.tmp`, file); // never a half-written file
  };
  const companies = () => [...pacraCompanies, ...added.map((a) => a.company)];
  const taxpayers = () => [...zraTaxpayers, ...added.map((a) => a.taxpayer).filter(Boolean)];
  const next = (numbers) => String(Math.max(...numbers.map(Number)) + 1);
  const validName = (name) => {
    const clean = String(name ?? '').trim().replace(/\s+/g, ' ');
    if (clean.length < 3 || clean.length > 120) throw new RegistryError(400, 'Give the company a name of 3 to 120 characters.');
    if (companies().some((c) => c.name.toLowerCase() === clean.toLowerCase())) throw new RegistryError(409, `${clean} is already on the register.`);
    if (added.length >= MAX_ADDED) throw new RegistryError(400, `No more than ${MAX_ADDED} test companies can be added.`);
    return clean;
  };
  const newCompany = (name, status, today) => ({ registrationNumber: next(companies().map((c) => c.registrationNumber)), name,
    type: 'Private Company Limited by Shares', status, incorporated: isoDate(today), addedForDemo: true });
  const validCertificate = (registrationNumber, today) => ({ number: `TCC-${today.getUTCFullYear()}-${registrationNumber.slice(-4)}`,
    status: 'VALID', expiry: isoDate(addDays(today, 365)) });
  // The fixed records each test one case at registration, so the self-service steps never change them
  const entryFor = (registrationNumber) => added.find((a) => a.company.registrationNumber === registrationNumber);

  return {
    companies,
    taxpayers,
    company: (registrationNumber) => companies().find((c) => c.registrationNumber === registrationNumber) ?? null,
    taxpayer: (tpin) => taxpayers().find((t) => t.tpin === tpin) ?? null,

    /** Adds a test company to PACRA and its taxpayer record to ZRA. Returns { company, taxpayer }. */
    add({ name, status = 'ACTIVE', clearance = 'VALID' } = {}) {
      if (!COMPANY_STATUSES.includes(status)) throw new RegistryError(400, 'The PACRA status must be active or deregistered.');
      if (!CLEARANCES.includes(clearance)) throw new RegistryError(400, 'The tax clearance must be valid, expired or none.');
      const clean = validName(name);
      const today = now();
      const company = newCompany(clean, status, today);
      const certificate = clearance === 'NONE' ? null : clearance === 'VALID' ? validCertificate(company.registrationNumber, today)
        : { number: `TCC-${today.getUTCFullYear()}-${company.registrationNumber.slice(-4)}`, status: 'EXPIRED', expiry: isoDate(addDays(today, -30)) };
      const taxpayer = { tpin: next(taxpayers().map((t) => t.tpin)), registrationNumber: company.registrationNumber, clearance: certificate };
      added.push({ company, taxpayer, addedAt: today.toISOString() });
      save();
      return { company, taxpayer };
    },

    /** Removes a company added for a demonstration (never one of the fixed test records). Returns the removed entry. */
    remove(registrationNumber) {
      const i = added.findIndex((a) => a.company.registrationNumber === String(registrationNumber ?? ''));
      if (i === -1) throw new RegistryError(404, 'Only a company added for a demonstration can be removed.');
      const [entry] = added.splice(i, 1);
      save();
      return entry;
    },

    /** PACRA step: registers a company (active, no TPIN yet). */
    registerCompany({ name } = {}) {
      const today = now();
      const company = newCompany(validName(name), 'ACTIVE', today);
      added.push({ company, taxpayer: null, addedAt: today.toISOString() });
      save();
      return company;
    },

    /** ZRA step 1: a TPIN for a company on the PACRA register (one per company). */
    registerTaxpayer({ registrationNumber } = {}) {
      const reg = String(registrationNumber ?? '').trim();
      const company = companies().find((c) => c.registrationNumber === reg);
      if (!company) throw new RegistryError(404, 'PACRA has no company with that registration number. Register the company at PACRA first.');
      if (company.status !== 'ACTIVE') throw new RegistryError(400, `PACRA lists ${company.name} as ${company.status.toLowerCase()}, so ZRA cannot register it.`);
      const existing = taxpayers().find((t) => t.registrationNumber === reg);
      if (existing) throw new RegistryError(409, `${company.name} already has TPIN ${existing.tpin}.`);
      const entry = entryFor(reg);
      entry.taxpayer = { tpin: next(taxpayers().map((t) => t.tpin)), registrationNumber: reg, clearance: null };
      save();
      return entry.taxpayer;
    },

    /** ZRA step 2: a tax clearance certificate, valid for a year, for a TPIN registered through step 1. */
    issueClearance({ tpin } = {}) {
      const t = String(tpin ?? '').trim();
      const taxpayer = taxpayers().find((x) => x.tpin === t);
      if (!taxpayer) throw new RegistryError(404, 'ZRA has no taxpayer with that TPIN. Register for a TPIN first.');
      const entry = entryFor(taxpayer.registrationNumber);
      if (!entry) throw new RegistryError(409, 'This is one of the fixed test records, which cannot be changed.');
      if (taxpayer.clearance?.status === 'VALID' && taxpayer.clearance.expiry >= isoDate(now())) {
        throw new RegistryError(409, `TPIN ${t} already has a valid tax clearance until ${taxpayer.clearance.expiry}.`);
      }
      entry.taxpayer = { ...taxpayer, clearance: validCertificate(taxpayer.registrationNumber, now()) };
      save();
      return entry.taxpayer;
    },
  };
}
