// Tender references, given by the system in the style the ZPPA e-GP system uses: ENTITY/METHOD/NUMBER/YEAR, for
// example MOH/ONB/032/2026. Each procuring entity numbers its tenders from 001 each year, across all methods.

/** The procurement methods of the Public Procurement Act No. 8 of 2020, with the codes used in references. */
export const METHODS = {
  ONB: 'Open national bidding',
  OIB: 'Open international bidding',
  RB: 'Restricted bidding',
  RFQ: 'Request for quotations',
  DB: 'Direct bidding',
};

/** The year in Zambia (a reference made just after midnight on 1 January belongs to the new year). */
export const lusakaYear = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'Africa/Lusaka' }).slice(0, 4);

/** The next reference for this entity, method and year, after the ones already used (by any method). */
export function nextReference(used, { code, method, year }) {
  const pattern = new RegExp(`^${code}/[A-Z]+/(\\d+)/${year}$`);
  const highest = Math.max(0, ...used.map((r) => Number(pattern.exec(r)?.[1] ?? 0)));
  return `${code}/${method}/${String(highest + 1).padStart(3, '0')}/${year}`;
}
