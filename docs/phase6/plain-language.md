# Plain-language pass (5 November 2026)

**Why:** the screens spoke like a blockchain engineer ("ledger", "hash", "SHA-256", transaction and block numbers),
which suppliers, inspectors and the public do not need to understand to use the system.

**What changed (front end only; no change to how the system works or what it records):**

| Before | After |
|---|---|
| "ledger" | "permanent record" |
| "hash" / "SHA-256 hash" | "digital fingerprint" |
| "Matches the ledger" / "Does not match" | "✓ Genuine" / "✗ Not the original", in large type on the public check |
| Hashes, transaction IDs, block numbers and IPFS addresses shown in every record | Folded into a "Technical details (for auditors)" section, closed by default, on tenders, bids, contracts, certificates and the evaluation report |
| "The ledger refused this…" | "Refused: …" with the reason |
| Dashboard figures only | A "What to do next" box on every role's dashboard, with one action (e.g. "2 tenders are open for bids → Submit a bid") |
| Certificate column showing a fingerprint | "✓ Certified, by whom and when" / "Not yet" |
| "Standstill ends" | "Objections can be raised until" |

**Visible jargon in the screens' text (pages and components):**

| Word | Before | After |
|---|---|---|
| ledger | 63 | 7, all in the privacy notice or inside technical details, where "(blockchain ledger)" is explained |
| hash | 48 | 0 in visible text (remaining matches are field names in code) |

The blockchain evidence is unchanged: every fingerprint, transaction and block number is still one click away under
"Technical details", and the ledger records exactly what it did before.

**Evidence:** screenshots before the change are in `docs/phase5/screenshots-before-plain-language/`, after the change in
`docs/phase5/screenshots/` (same file names, so each pair can be compared). Front-end tests 75/75, including three new
ones in `plain-language.test.jsx` (next-step box; public check answers in plain words with the technical details closed).

**Next:** usability sessions on the new version (SUS); ideally 2–3 people on the "before" version too, for a comparison.
