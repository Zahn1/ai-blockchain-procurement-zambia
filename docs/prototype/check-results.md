# Simplified prototype: check run

Run on 27 October 2026 at 09:19: tender `ZPPA/MOH/2026/DR8YF`, contract `AWD-6F116F`.
The prototype was used page by page as a presenter would (`backend/system-test/prototype-check.mjs`).

**Result: 30 of 30 checks passed**

| Req. | Check | Result | Shown |
|---|---|---|---|
| 3.5.1 | Wrong password is refused | PASS | REFUSEDEmail or password is incorrect. |
| 3.5.1 | Officer logs in with password and code, and sees only the officer's pages | PASS | Tenders, Evaluation, Contracts, Reports, Public records |
| 3.5.1 | A bidder sees only the bidder's pages | PASS | Tenders, My bids, Public records |
| 3.5.1 | A bidder opening the Users page address is sent back to their own page | PASS | #/tenders |
| 3.5.2 | Company with an expired tax clearance is refused | PASS | REFUSEDRegistration could not be verified. The ZRA tax clearance expired on 30 June 2026. |
| 3.5.3 | Officer publishes a tender: hash, IPFS address and block shown | PASS | OKZPPA/MOH/2026/DR8YF is on the ledger, endorsed by ZPPA and the Office of the Auditor General. Document hash (SHA-256): abdfdb42d8d7a4f7da5d221a742760aab30b167c6a81f00160ba921f5aefcbe4 IPFS: bafkreif |
| 3.5.4 | alpha submits a sealed bid and gets a signed receipt | PASS | OKBid BID-D5068452 is sealed and on the ledger (block 2471). Encrypted file hash: 5cf2e197f1a30c23471de9bf706ad680… · bidder code SUP-FS9373 Signed receipt from gateway@zppa.example.com. Check the rec |
| 3.5.4 | The receipt's signature checks out | PASS | OKThe receipt's signature is valid. |
| 3.5.4 | A forged copy fails the check | PASS | REFUSEDA copy with the time changed fails the signature check. |
| 3.5.4 | bravo submits a sealed bid and gets a signed receipt | PASS | OKBid BID-525DCDB7 is sealed and on the ledger (block 2472). Encrypted file hash: c15e89da8b506317bb834cb1b677fdc2… · bidder code SUP-R3NTAQ Signed receipt from gateway@zppa.example.com. Check the rec |
| 3.5.5 | Officer appoints the committee | PASS | two members, no approvals yet |
| 3.5.5 | Opening before the committee approves is refused | PASS | REFUSEDOpening needs 2 committee approvals on the ledger; it has 0. |
| 3.5.4 | After closing, the tender is no longer offered for bids | PASS | not in the list |
| 3.5.5 | Committee member 1 approves opening on the ledger | PASS | 1 of 2 approvals shown |
| 3.5.5 | Committee member 2 approves opening on the ledger | PASS | 2 of 2 approvals shown |
| 3.5.5 | The bids open and each matches its ledger hash | PASS | both bids |
| 3.5.5 | Prices and scores give a 70/30 ranking | PASS | ranking shown |
| 3.5.5 | Choosing the lower-ranked bid without a reason is refused | PASS | REFUSEDThis departs from the recommended bid (BID-D5068452). Write a justification of at least 50 characters. |
| 3.5.5 | The committee recommends the top-ranked bid | PASS | report hash shown |
| 3.5.7 | The award is scored by the AI | PASS | ALERTAwarded. The AI scored this award 100: a risk alert was raised, so payments are held until a regulator decides. |
| 3.5.6 | Officer signs the contract with two milestones | PASS | payment schedule shown |
| 3.5.6 | Inspector certifies milestone 1; the ledger pays or holds it | PASS | ALERTCertified, but the payment is HELD: tender ZPPA/MOH/2026/DR8YF is flagged as high risk (alert ALT-E8C451E3, score 100, OPEN); payment is held until a regulator clears or decides to monitor it |
| 3.5.7 | The alert shows the AI's reasons in plain English | PASS | This supplier has won 100% of this buyer's awards. |
| 3.5.8 | Regulator records a decision, signed on the ledger | PASS | OKDecision recorded. Its hash cc84e554c9b2b938ef8bc55c… is signed on the ledger with your own identity. |
| 3.5.6 | After the decision the payment goes through IFMIS | PASS | OKPaid through IFMIS: IFMIS-2026-000011, recorded on the ledger. |
| 3.5.8 | Regulator sees the full history from the ledger | PASS | Supply of 40 laptop computers · ZPPA/MOH/2026/DR8YF · 15 recorded steps, read from the ledger |
| 3.5.9 | Anyone finds the tender, contract and payment without logging in | PASS | contract and payment listed |
| 3.5.9 | Public check of certificate-milestone-1.txt | PASS | OKThis file matches the hash on the ledger. 6b7f078010b873d265a11ca30c3d7985ec1b1572df4940383441418a84072eed |
| 3.5.9 | Public check of certificate-milestone-1-altered.txt | PASS | NO MATCHThis file does NOT match the ledger: it has been altered. Its hash: 8b521f83598a305310e1fdc608ab1fd6ee6fbfc5c4ff51cb18189d31ace07e90 |
| 3.5.10 | Regulator downloads the procurement report | PASS | OKProcurement report downloaded (3 KB), built from the ledger and the database just now. |
