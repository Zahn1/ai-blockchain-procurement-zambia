// Sealed bids: AES-256-GCM encryption, SHA-256 hashing and storage of the per-bid keys.
//
// Each bid gets its own random 256-bit key. The key is itself encrypted ("wrapped") with a master key and kept
// off-chain (in PostgreSQL) until opening. By default one master key is held by the back end; with SHAMIR_OPENING on, bid keys are
// wrapped for the committee instead and no single party can open a bid (shamir.js, FR-BID-07).
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';

const IV_BYTES = 12; // recommended nonce size for GCM
const TAG_BYTES = 16;

export const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

/** Encrypts with AES-256-GCM. Output layout: iv (12 bytes) | auth tag (16 bytes) | ciphertext. */
export function encrypt(plaintext, key) {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

/** Decrypts; throws if the data or key has been tampered with (GCM authentication). */
export function decrypt(sealed, key) {
  const iv = sealed.subarray(0, IV_BYTES);
  const tag = sealed.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(sealed.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]);
}

export const newKey = () => crypto.randomBytes(32);

async function masterKey() {
  if (process.env.BID_MASTER_KEY) return Buffer.from(process.env.BID_MASTER_KEY, 'hex');
  const file = path.join(config.dataDir, 'master.key');
  try {
    return Buffer.from((await fs.readFile(file, 'utf8')).trim(), 'hex');
  } catch {
    const key = newKey();
    await fs.mkdir(config.dataDir, { recursive: true });
    await fs.writeFile(file, key.toString('hex'), { mode: 0o600 });
    return key;
  }
}

const legacyKeysFile = () => path.join(config.dataDir, 'bid-keys.json');

/**
 * Where the wrapped bid keys are kept: one PostgreSQL row per bid (BidKey, unique on the bid ID), so two bids at the
 * same moment cannot overwrite each other's key (audit C2). Each key is wrapped with the master key.
 */
export function bidKeyStore(db) {
  return {
    /**
     * Stores a bid's key, wrapped with the master key. Called before the bid goes to the ledger, with the bid's
     * off-chain details (`bidInfo`) so its database row can be rebuilt if needed (reconcile.js).
     */
    async storeBidKey(bidId, key, bidInfo) {
      const wrappedKey = encrypt(key, await masterKey()).toString('base64');
      const info = bidInfo ? { bidInfo } : {};
      await db.bidKey.upsert({ where: { bidId }, create: { bidId, wrappedKey, ...info }, update: { wrappedKey, ...info } });
    },

    /** Returns a bid's key (needed only at opening). */
    async loadBidKey(bidId) {
      const row = await db.bidKey.findUnique({ where: { bidId } });
      if (!row) throw new Error(`no key stored for bid ${bidId}`);
      return decrypt(Buffer.from(row.wrappedKey, 'base64'), await masterKey());
    },

    /** Removes a bid's master-wrapped key: the ledger refused the bid, or it is wrapped for the committee instead (FR-BID-07). */
    async deleteBidKey(bidId) {
      await db.bidKey.deleteMany({ where: { bidId } });
    },

    sealWithMaster,
    unsealWithMaster,

    /**
     * One-off import of the keys kept in data/bid-keys.json before C2. Keys already in the database are left alone.
     * The file is then renamed (not deleted) to bid-keys.imported.json. Returns how many keys were imported.
     */
    async importLegacyKeys(file = legacyKeysFile()) {
      let keys;
      try {
        keys = JSON.parse(await fs.readFile(file, 'utf8'));
      } catch {
        return 0; // nothing to import
      }
      const rows = Object.keys(keys).sort().map((bidId) => ({ bidId, wrappedKey: keys[bidId] }));
      const { count } = rows.length ? await db.bidKey.createMany({ data: rows, skipDuplicates: true }) : { count: 0 };
      await fs.rename(file, file.replace(/\.json$/, '.imported.json'));
      return count;
    },
  };
}

/** Seals a small secret (e.g. a key share waiting to be collected) with the master key, as base64. */
export async function sealWithMaster(bytes) {
  return encrypt(Buffer.from(bytes), await masterKey()).toString('base64');
}

export async function unsealWithMaster(text) {
  return decrypt(Buffer.from(text, 'base64'), await masterKey());
}
