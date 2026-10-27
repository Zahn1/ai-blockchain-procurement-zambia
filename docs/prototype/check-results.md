# Simplified prototype: check run

Run on 27 October 2026 at 08:50 against the live system.
Every button on the page was clicked in order by `backend/system-test/prototype-check.mjs`; this is what each step showed.

| Step | Button | Result shown |
|---|---|---|
| 1 | Try a wrong password | REFUSED Wrong password: Refused (401): Email or password is incorrect. Repeated failures lock the account and are written to the audit log. |
| 1 | A bidder tries to open the user list | REFUSED Refused (403): Your role does not allow this action. Only the administrator can manage users. |
| 2 | Company with an expired tax clearance | REFUSED PACRA 120260000105, TPIN 1000000105: Refused (422): Registration could not be verified. The ZRA tax clearance expired on 30 June 2026. |
| 2 | Company removed from PACRA | REFUSED PACRA 120260000104, TPIN 1000000104: Refused (422): Registration could not be verified. PACRA lists Delta Construction Limited as deregistered. |
| 2 | Company already registered | REFUSED PACRA 120260000101, TPIN 1000000101: Refused (409): Alpha Computers Limited is already registered. Ask your company's existing user to contact the system administrator for another account. |
| 3 | Publish the tender | OK Tender ZPPA/MOH/2026/PBQO4B is on the ledger. Document hash (SHA-256) af93b2afcea79771535c5d4f… · IPFS bafkreifpsozk7tvhs5y… Transaction 47bb29539a843b80… in block 2425, endorsed by ZPPA and the Office of the Auditor General. Closes 27 Oct 2026, 08:50. |
| 3 | Check the genuine document | OK Genuine document: matches the ledger. Its hash is af93b2afcea79771535c5d4f…. |
| 3 | Check a copy with 30 days changed to 60 | NO MATCH Altered copy: does NOT match the ledger. Its hash is 5bd886820fc4e4f51f9ed267…. |
| 4 | Alpha Computers bids | OK Alpha Computers's bid BID-A99DF90A is sealed (bidder code SUP-FS9373). Only the encrypted file's hash is on the ledger: baa9a62ffa7543d91f825cdc… · block 2426. Signed receipt issued by gateway@zppa.example.com. |
| 4 | Bravo Tech bids | OK Bravo Tech's bid BID-B82ECC62 is sealed (bidder code SUP-R3NTAQ). Only the encrypted file's hash is on the ledger: 8762c5be1a635d247100934d… · block 2427. Signed receipt issued by gateway@zppa.example.com. |
| 4 | Check Alpha's receipt | OK Alpha's receipt: signature valid. |
| 4 | Check a forged receipt | OK Receipt with the submission time changed: signature NOT valid, so the forgery is detected. |
| 5 | Officer appoints the committee | OK Committee appointed: Chanda Mwape and Joseph Tembo. Opening needs both of their approvals on the ledger. |
| 5 | Try to open now | REFUSED Opening now: Refused (409): Opening needs 2 committee approvals on the ledger; it has 0. |
| 4 | After closing: Bravo tries another bid | REFUSED Late bid: Refused (409): bidding for tender ZPPA/MOH/2026/PBQO4B closed at 2026-10-27T06:50:23Z The chaincode refuses it using the transaction time, not the server's clock. |
| 5 | Member 1 approves opening | OK Member 1 approved opening, signed with their own ledger identity (block 2428). |
| 5 | Member 2 approves opening | OK Member 2 approved opening, signed with their own ledger identity (block 2429). |
| 5 | Open the bids | OK Bids opened. Each was checked against its hash on the ledger: BID-A99DF90A matches its ledger hash BID-B82ECC62 matches its ledger hash |
| 5 | Committee records prices and scores | OK Bid Technical Price score Combined BID-A99DF90A top-ranked 79 100 85.3 BID-B82ECC62 75 93.91 80.67 |
| 5 | Recommend the other bid without a reason | REFUSED Choosing the lower-ranked bid without a reason: Refused (400): This departs from the recommended bid (BID-A99DF90A). Write a justification of at least 50 characters. |
| 5 | Recommend the top-ranked bid | OK Recommended BID-A99DF90A. Evaluation report hash 47c4ca37a65f9bb078386991… (it goes on the ledger with the award). |
| 6 | Officer awards the contract | ALERT The AI scored this award 100: alert ALT-2E581219 raised, so payments on this contract are held until a regulator decides (see steps 7 and 8). |
| 6 | Officer signs the contract (2 milestones) | OK Contract signed: its hash 2e91fbcb99ab09de683e5a23… and the payment schedule are on the ledger. MS-1: Delivery of 40 laptops, K27,000.00 MS-2: Installation and training, K27,000.00 |
| 6 | Inspector certifies milestone 1 | ALERT Milestone 1 certified; the certificate's hash 684ce901fbc3e5ff1d9b31c9… is on the ledger. Payment: HELD tender ZPPA/MOH/2026/PBQO4B is flagged as high risk (alert ALT-2E581219, score 100, OPEN); payment is held until a regulator clears or decides to monitor it |
| 7 | Show the AI's score and reasons | ALERT Alert ALT-2E581219 on the tender: score 100 (model risk-1.0.0). Why: • This supplier has won 100% of this buyer's awards. • The supplier has won 10 government awards. • Awarded at 90% of the estimate. • Unusual combination of details compared with other ZPPA tenders (more unusual than 99.9% of |
| 8 | Regulator decides "monitor" | OK Decision "monitor" recorded; its hash 0514cc14cdcd80b134cdd540… is signed on the ledger with the regulator's own identity. |
| 8 | Officer retries the held payment | OK Paid through IFMIS: IFMIS-2026-000008, recorded on the ledger. |
| 8 | Show the full history | OK ZPPA/MOH/2026/PBQO4B: 15 recorded steps, read from the ledger 27 Oct 2026, 08:48 Tender published 47bb29539a84… 27 Oct 2026, 08:48 Sealed bid submitted e6ab932940b1… 27 Oct 2026, 08:48 Sealed bid submitted 9a8fc446c949… 27 Oct 2026, 08:50 Committee member approved opening 90c8fb55e6e9… 27 Oct 202 |
| 9 | Search as the public | OK Found without signing in: 1 tender, 1 contract, 1 payment. Contract AWD-070153 to Alpha Computers Limited for K54,000.00, 1 of 2 milestones paid Payment K27,000.00 · IFMIS IFMIS-2026-000008 No people's names and no bid contents are published. |
| 9 | Check the completion certificate | OK Genuine certificate: matches the ledger. |
| 9 | Check a certificate with 40 changed to 38 | NO MATCH Altered certificate: does NOT match the ledger. |
| 9 | Download OCDS | OK Downloaded ocds-zmproc-ZPPA-MOH-2026-PBQO4B.json (OCDS 1.1): tender, 1 award, 2 milestones, 1 payment(s). |
| 10 | Procurement report (PDF) | OK Downloaded the procurement report as PDF (3 KB), built from the ledger and the database just now. |
| 10 | Payment report (spreadsheet) | OK Downloaded the payments report as a spreadsheet (8 KB), built from the ledger and the database just now. |
| 10 | Show SMS messages sent | OK SMS messages sent (stand-in gateway): +260971000101: New tender ZPPA/MOH/2026/PATAR3: Supply of 40 laptop computers. Closes 27 Oct 2026, 08:24. +260971000101: Bid BID-B32A65BC for ZPPA/MOH/2026/PATAR3 received 27 Oct 2026, 08:22. Tx fe6fe69ecaef. +260971000101: Awarded: ZPPA/MOH/2026/PATAR3, cont |

Unexpected results: none.
