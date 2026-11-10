// Audit C2: wrapped bid keys in PostgreSQL (one row per bid), saved before the ledger submission, and the one-off
// import of the old data/bid-keys.json file.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bidKeyStore, newKey, encrypt } from '../src/sealed.js';
import { db, resetDb } from './helpers.js';

process.env.BID_MASTER_KEY = 'cd'.repeat(32); // a test master key, never the one in data/

beforeEach(resetDb);
afterAll(() => db.$disconnect());

const keys = bidKeyStore(db);

test('a stored key comes back exactly, and is wrapped (not stored in the clear)', async () => {
  const key = newKey();
  await keys.storeBidKey('BID-1', key);
  expect(await keys.loadBidKey('BID-1')).toEqual(key);
  const row = await db.bidKey.findUnique({ where: { bidId: 'BID-1' } });
  expect(Buffer.from(row.wrappedKey, 'base64').includes(key)).toBe(false);
});

test('many bids at the same moment all keep their keys', async () => {
  const pairs = Array.from({ length: 20 }, (_, i) => [`BID-${i}`, newKey()]);
  await Promise.all(pairs.map(([id, key]) => keys.storeBidKey(id, key)));
  for (const [id, key] of pairs) expect(await keys.loadBidKey(id)).toEqual(key);
});

test('a deleted key is gone, and deleting twice is harmless', async () => {
  await keys.storeBidKey('BID-X', newKey());
  await keys.deleteBidKey('BID-X');
  await keys.deleteBidKey('BID-X');
  await expect(keys.loadBidKey('BID-X')).rejects.toThrow(/no key stored/);
});

test('the old JSON file is imported once, keeps existing rows and is renamed, not deleted', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bidkeys-'));
  const file = path.join(dir, 'bid-keys.json');
  const old = newKey();
  // Written exactly as the old sealed.js did: the key wrapped with the master key, as base64
  const wrapped = await keys.sealWithMaster(old);
  const present = newKey();
  await keys.storeBidKey('BID-PRESENT', present);
  fs.writeFileSync(file, JSON.stringify({ 'BID-OLD': wrapped, 'BID-PRESENT': encrypt(newKey(), newKey()).toString('base64') }));

  expect(await keys.importLegacyKeys(file)).toBe(1);
  expect(await keys.loadBidKey('BID-OLD')).toEqual(old); // an existing bid still opens
  expect(await keys.loadBidKey('BID-PRESENT')).toEqual(present); // not overwritten
  expect(fs.existsSync(file)).toBe(false);
  expect(fs.existsSync(path.join(dir, 'bid-keys.imported.json'))).toBe(true);
  expect(await keys.importLegacyKeys(file)).toBe(0); // nothing left to import
});
