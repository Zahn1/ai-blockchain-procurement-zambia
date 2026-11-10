// Repairs the database from the ledger (audit C3). Steps that write to the ledger and then the database can stop
// half-way (a crash, a lost connection). The ledger is the record of truth, so anything it holds that the database
// is missing is rebuilt from it, together with the off-chain details saved before the ledger step.
// Safe to run any number of times: it only adds what is missing and never changes a value the database already has.
import crypto from 'node:crypto';
import { wrapKey } from './shamir.js';

/** The award ID for a tender. Derived from the reference, so a retried award finds the one already on the ledger. */
export const awardIdFor = (reference) => `AWD-${crypto.createHash('sha256').update(reference).digest('hex').slice(0, 8).toUpperCase()}`;

export function createReconciler({ db, ledger, keys, officerIdentity }) {
  const ev = (fn, ...args) => ledger.evaluate(officerIdentity, fn, ...args);

  /** Brings one tender's bids, openings and award in the database up to date with the ledger. Returns what changed. */
  async function tender(reference) {
    const repaired = [];
    const notes = [];
    const row = await db.tender.findUnique({ where: { reference }, include: { bids: true, contract: true, recommendation: true } });
    if (!row) {
      return { reference, repaired, notes: ['The tender is not in the database. Publish it again with the same document and value to repair it.'] };
    }

    // Bids on the ledger: missing rows are rebuilt from the details saved with the key; openings are copied across
    for (const b of await ev('BidContract:GetBidsForTender', reference)) {
      let local = row.bids.find((x) => x.bidId === b.id);
      if (!local) {
        const saved = await db.bidKey.findUnique({ where: { bidId: b.id } });
        const info = saved?.bidInfo;
        if (!info || info.tenderRef !== reference || info.cipherHash !== b.cipherHash) {
          notes.push(`Bid ${b.id} is on the ledger, but its stored details were not found; it cannot be rebuilt here.`);
          continue;
        }
        local = await db.bid.create({ data: { bidId: b.id, tenderRef: reference, supplierId: info.supplierId, supplierRef: b.supplierRef,
          fileName: info.fileName, cid: info.cid, cipherHash: b.cipherHash, txId: b.txId, submittedAt: new Date(b.submittedAt) } });
        repaired.push(`bid ${b.id} added from the ledger`);
        // With key splitting, the key is wrapped for the committee and the back end's copy removed, as at submission
        if (row.openingMode === 'SHAMIR' && row.openingPublicKey) {
          await db.bid.update({ where: { bidId: b.id }, data: { wrappedKey: wrapKey(await keys.loadBidKey(b.id), row.openingPublicKey) } });
          await keys.deleteBidKey(b.id);
        }
      }
      if (b.opened && local.integrity === null) {
        await db.bid.update({ where: { bidId: b.id }, data: { integrity: 'MATCH', plainHash: b.plainHash, openedAt: b.openedAt ? new Date(b.openedAt) : new Date() } });
        repaired.push(`bid ${b.id} marked opened, as on the ledger`);
      }
    }

    // The award: tenders awarded since this fix carry an award ID derived from their reference
    if (row.recommendation && !row.contract) {
      const awardId = awardIdFor(reference);
      const award = await ev('AwardContract:ReadAward', awardId).catch(() => null);
      if (award && award.tenderId === reference) {
        const history = await ev('TenderContract:GetTenderHistory', reference);
        const awardTx = history.find((h) => h.tender?.status === 'AWARDED')?.txId ?? 'unknown';
        await db.contract.create({ data: { awardId, tenderRef: reference, bidId: award.bidId, supplierRef: award.supplierRef,
          amountNgwee: BigInt(award.amount), evalHash: award.evalHash, awardTxId: awardTx, awardedAt: new Date(award.awardedAt),
          standstillEnds: new Date(award.standstillEnds), status: 'AWARDED' } });
        repaired.push(`contract ${awardId} added from the ledger`);
      }
    }
    if (row.contract?.status === 'AWARDED') {
      const award = await ev('AwardContract:ReadAward', row.contract.awardId).catch(() => null);
      if (award?.status === 'SIGNED') {
        notes.push(`Contract ${row.contract.awardId} is signed on the ledger but not in the database. Sign it again with the same contract file and schedule to finish.`);
      }
    }
    return { reference, repaired, notes };
  }

  return { tender };
}
