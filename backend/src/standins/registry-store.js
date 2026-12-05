// The PACRA and ZRA stand-in registers: the fixed fictional records (registry-data.js) plus test companies an
// administrator adds for a demonstration (front end /stand-ins). Added companies are kept in a file, so they are
// still there after a restart. Fictional data only; nothing here is ever sent to the real PACRA or ZRA.
import fs from 'node:fs';
import { pacraCompanies, zraTaxpayers } from './registry-data.js';

export const MAX_ADDED = 50; // enough for any demonstration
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
  const taxpayers = () => [...zraTaxpayers, ...added.map((a) => a.taxpayer)];
  const next = (numbers) => String(Math.max(...numbers.map(Number)) + 1);

  return {
    companies,
    taxpayers,
    company: (registrationNumber) => companies().find((c) => c.registrationNumber === registrationNumber) ?? null,
    taxpayer: (tpin) => taxpayers().find((t) => t.tpin === tpin) ?? null,

    /** Adds a test company to PACRA and its taxpayer record to ZRA. Returns { company, taxpayer }. */
    add({ name, status = 'ACTIVE', clearance = 'VALID' } = {}) {
      const clean = String(name ?? '').trim().replace(/\s+/g, ' ');
      if (clean.length < 3 || clean.length > 120) throw new RegistryError(400, 'Give the company a name of 3 to 120 characters.');
      if (companies().some((c) => c.name.toLowerCase() === clean.toLowerCase())) throw new RegistryError(409, `${clean} is already on the register.`);
      if (!COMPANY_STATUSES.includes(status)) throw new RegistryError(400, 'The PACRA status must be active or deregistered.');
      if (!CLEARANCES.includes(clearance)) throw new RegistryError(400, 'The tax clearance must be valid, expired or none.');
      if (added.length >= MAX_ADDED) throw new RegistryError(400, `No more than ${MAX_ADDED} test companies can be added.`);
      const today = now();
      const registrationNumber = next(companies().map((c) => c.registrationNumber));
      const company = { registrationNumber, name: clean, type: 'Private Company Limited by Shares', status, incorporated: isoDate(today), addedForDemo: true };
      const certificate = (kind) => ({ number: `TCC-${today.getUTCFullYear()}-${registrationNumber.slice(-4)}`,
        ...(kind === 'VALID' ? { status: 'VALID', expiry: isoDate(addDays(today, 365)) } : { status: 'EXPIRED', expiry: isoDate(addDays(today, -30)) }) });
      const taxpayer = { tpin: next(taxpayers().map((t) => t.tpin)), registrationNumber, clearance: clearance === 'NONE' ? null : certificate(clearance) };
      added.push({ company, taxpayer, addedAt: today.toISOString() });
      save();
      return { company, taxpayer };
    },
  };
}
