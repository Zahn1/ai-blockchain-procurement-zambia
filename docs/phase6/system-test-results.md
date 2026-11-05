# Phase 6 system test

Run `MW36BGLG` on 5 November 2026 at 08:37 · tender `ZPPA/MOH/2026/ST-MW36BGLG` · award `AWD-640AE9`

One full procurement through the running system: the API, the Fabric network (ZPPA and OAG peers, majority endorsement), IPFS,
PostgreSQL, the AI risk service and the stand-ins for PACRA, ZRA and IFMIS. Script: `backend/system-test/run.mjs`.

**Result: 76 passed, 0 failed** (76 checks)

| # | Req. | Check | Result | Detail | Time (ms) |
|---|---|---|---|---|---|
| 1 | 3.5.1 | Every role signs in | PASS | 9 users |  |
| 2 | 3.5.1 | Wrong password is refused | PASS | 401; Email or password is incorrect. | 438 |
| 3 | 3.5.1 | No session: dashboard refused | PASS | 401; Please sign in. | 3 |
| 4 | 3.5.1 | Bidder cannot publish a tender | PASS | 403; Your role does not allow this action. | 8 |
| 5 | 3.5.1 | Bidder cannot see risk alerts | PASS | 403; Your role does not allow this action. | 5 |
| 6 | 3.5.1 | Bidder cannot see the evaluation | PASS | 403; Your role does not allow this action. | 5 |
| 7 | 3.5.1 | Officer cannot see risk alerts | PASS | 403; Your role does not allow this action. | 8 |
| 8 | 3.5.1 | Officer cannot submit a bid | PASS | 403; Your role does not allow this action. | 6 |
| 9 | 3.5.1 | Officer cannot manage users | PASS | 403; Your role does not allow this action. | 8 |
| 10 | 3.5.1 | Committee member cannot publish a tender | PASS | 403; Your role does not allow this action. | 6 |
| 11 | 3.5.1 | Committee member cannot certify a milestone | PASS | 403; Your role does not allow this action. | 5 |
| 12 | 3.5.1 | Inspector cannot see the evaluation | PASS | 403; Your role does not allow this action. | 4 |
| 13 | 3.5.1 | Inspector cannot award | PASS | 403; Your role does not allow this action. | 4 |
| 14 | 3.5.1 | Regulator cannot publish a tender | PASS | 403; Your role does not allow this action. | 4 |
| 15 | 3.5.1 | Administrator cannot see risk alerts | PASS | 403; Your role does not allow this action. | 8 |
| 16 | 3.5.2 | Company with an expired ZRA tax clearance is refused | PASS | 422; The ZRA tax clearance expired on 30 June 2026. | 12 |
| 17 | 3.5.2 | Company deregistered at PACRA is refused | PASS | 422; PACRA lists Delta Construction Limited as deregistered. | 8 |
| 18 | 3.5.2 | A company that is already registered cannot register again | PASS | 409; Alpha Computers Limited is already registered. Ask your company's existing user to contact the system administrator for another account. | 4 |
| 19 | 3.5.2 | TPIN that does not belong to the company is refused | PASS | 422; Registration could not be verified. | 9 |
| 20 | 3.5.3 | Officer publishes a tender; hash and closing time go on the ledger | PASS | 201; block 2566 | 2882 |
| 21 | 3.5.3 | The ledger holds the document's SHA-256 hash | PASS | 5fbc9cceb2f8161f |  |
| 22 | 3.5.3 | The published document matches the ledger | PASS |  | 16 |
| 23 | 3.5.3 | An altered copy does not match | PASS | one figure changed |  |
| 24 | 3.5.3 | The same reference cannot be published twice | PASS | 409; tender ZPPA/MOH/2026/ST-MW36BGLG already exists | 42 |
| 25 | 3.5.4 | Alpha submits a sealed bid; signed receipt returned | PASS | 201; BID-9756E486, block 2567 | 2241 |
| 26 | 3.5.4 | Bravo submits a sealed bid; signed receipt returned | PASS | 201; BID-FA2EEC15, block 2568 | 2080 |
| 27 | 3.5.4 | Charlie submits a sealed bid; signed receipt returned | PASS | 201; BID-00A7154A, block 2569 | 2126 |
| 28 | 3.5.4 | Only the encrypted file's hash is on the ledger, not the bid | PASS | cipher hash ≠ plain hash |  |
| 29 | 3.5.4 | The receipt's signature checks out | PASS |  | 10 |
| 30 | 3.5.4 | A receipt with a changed time fails the check | PASS |  |  |
| 31 | 3.5.4 | The same company cannot bid twice | PASS | 409; supplier SUP-FS9373 has already bid on tender ZPPA/MOH/2026/ST-MW36BGLG | 52 |
| 32 | 3.5.4 | Bids stay sealed before closing | PASS | 3 sealed |  |
| 33 | 3.5.5 | Officer appoints a committee of two | PASS | 200; 2 candidates | 31 |
| 34 | 3.5.5 | Approval to open before closing is refused by the ledger | PASS | 409; bids for tender ZPPA/MOH/2026/ST-MW36BGLG cannot be approved for opening before closing at 2026-11-05T06:39:40Z | 13 |
| 35 | 3.5.5 | Opening without the committee's approvals is refused | PASS | 409; Opening needs 2 committee approvals on the ledger; it has 0. | 14 |
| 36 | 3.5.5 | Tamper test: Charlie's stored bid file swapped in the database | PASS | cid replaced with another file |  |
| 37 | 3.5.5 | A late bid after closing is refused by the ledger | PASS | 409; bidding for tender ZPPA/MOH/2026/ST-MW36BGLG closed at 2026-11-05T06:39:40Z | 99 |
| 38 | 3.5.5 | Committee member 1 approves opening (signed with own identity) | PASS | 200 | 2125 |
| 39 | 3.5.5 | The same member cannot approve twice | PASS | 409; You have already approved opening for this tender. | 19 |
| 40 | 3.5.5 | Committee member 2 approves; quorum reached | PASS | 200 | 2076 |
| 41 | 3.5.5 | Bids open; each checked against its ledger hash | PASS |  | 4146 |
| 42 | 3.5.5 | The swapped bid fails the integrity check and is not opened | PASS | The stored file does not match the hash recorded on the ledger. |  |
| 43 | 3.5.5 | A technical score outside 0–100 is refused | PASS | 400; The technical score is a whole number from 0 to 100. | 9 |
| 44 | 3.5.5 | Ranking: 70% technical, 30% financial | PASS | BID-9756E486 84.98, BID-FA2EEC15 80.4 |  |
| 45 | 3.5.5 | Departing from the ranking without a justification is refused | PASS | 400; This departs from the recommended bid (BID-9756E486). Write a justification of at least 50 characters. | 13 |
| 46 | 3.5.5 | The committee recommends the top-ranked bid; report hash recorded | PASS | 201; db629f093a1a7708 | 17 |
| 47 | 3.5.5 | After the recommendation, scores cannot change | PASS | 409; The committee has already made its recommendation; the evaluation is closed. | 12 |
| 48 | 3.5.6 | Officer awards to the recommended bid; evaluation hash on the ledger | PASS | 201; AWD-640AE9, 132000 K | 4286 |
| 49 | 3.5.7 | The award is scored by the AI service | PASS | score 100, alert ALT-8CA7E093 |  |
| 50 | 3.5.6 | Milestones that do not add up to the contract value are refused | PASS | 400; The milestones add up to K1, but the contract is for K132,000. | 12 |
| 51 | 3.5.6 | Officer signs the contract: hash and payment schedule on the ledger | PASS | 200; 2 milestones, inspector of 1 | 6179 |
| 52 | 3.5.6 | Payment before an inspector certifies is refused | PASS | 409; An inspector has not certified this milestone yet. | 14 |
| 53 | 3.5.6 | Inspector certifies MS-1 with a signed certificate | PASS | 200; payment HELD | 2126 |
| 54 | 3.5.7 | The contract is scored by the AI before payment | PASS | score 0 |  |
| 55 | 3.5.6 | The same milestone cannot be certified twice | PASS | 409; This milestone is already certified. | 13 |
| 56 | 3.5.6 | Flagged as high risk: the ledger holds the payment | PASS | tender ZPPA/MOH/2026/ST-MW36BGLG is flagged as high risk (alert ALT-8CA7E093, score 100, OPEN); payment is held until a regulator clears or decides to monitor it |  |
| 57 | 3.5.8 | Regulator decides "monitor" on ALT-8CA7E093 (score 100) | PASS | 201; record hash c32d0670c2fcc7e0 | 2057 |
| 58 | 3.5.8 | A decision the ledger does not allow next is refused | PASS | 409; an alert that is MONITOR cannot become "MONITOR" | 27 |
| 59 | 3.5.6 | After the decision the payment goes through | PASS | IFMIS-2026-000016 | 2088 |
| 60 | 3.5.6 | The IFMIS payment reference is recorded on the ledger | PASS | IFMIS-2026-000016 |  |
| 61 | 3.5.6 | The same milestone cannot be paid twice | PASS | 409; This milestone is already paid. | 14 |
| 62 | 3.5.8 | The regulator sees the whole history, from publication to payment | PASS | 16 events | 56 |
| 63 | 3.5.8 | The history is in time order | PASS |  |  |
| 64 | 3.5.9 | Anyone can find the tender, contract and payment without signing in | PASS |  | 26 |
| 65 | 3.5.9 | No personal data or bid contents in public results | PASS |  |  |
| 66 | 3.5.9 | The signed contract can be checked against the ledger | PASS |  |  |
| 67 | 3.5.9 | An altered completion certificate does not match | PASS |  |  |
| 68 | 3.5.9 | OCDS release includes the award, milestones and the payment | PASS | ocds-zmproc-ZPPA-MOH-2026-ST-MW36BGLG | 31 |
| 69 | 3.5.10 | procurement report as PDF | PASS | 4082 bytes | 152 |
| 70 | 3.5.10 | procurement report as XLSX | PASS | 8748 bytes | 142 |
| 71 | 3.5.10 | payments report as PDF | PASS | 5312 bytes | 47 |
| 72 | 3.5.10 | payments report as XLSX | PASS | 8663 bytes | 34 |
| 73 | 3.5.10 | alerts report as PDF | PASS | 4886 bytes | 25 |
| 74 | 3.5.10 | alerts report as XLSX | PASS | 8438 bytes | 26 |
| 75 | 3.5.10 | A bidder cannot download reports | PASS | 403; Your role does not allow this report. | 6 |
| 76 | 3.5.10 | E-mail notifications sent for the award and the payment | PASS | 2 new messages in Mailpit |  |

## Checks per requirement

| Requirement | Checks | Passed |
|---|---|---|
| 3.5.1 | 15 | 15 |
| 3.5.2 | 4 | 4 |
| 3.5.3 | 5 | 5 |
| 3.5.4 | 8 | 8 |
| 3.5.5 | 15 | 15 |
| 3.5.6 | 10 | 10 |
| 3.5.7 | 2 | 2 |
| 3.5.8 | 4 | 4 |
| 3.5.9 | 5 | 5 |
| 3.5.10 | 8 | 8 |

Median response time of the 58 timed calls: 17 ms.
