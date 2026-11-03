# Functional requirements

| | Requirement | Who |
|---|---|---|
| [[3.5.1 Log-in and roles]] | Secure log-in, each role sees only its own pages | Everyone |
| [[3.5.2 Supplier registration]] | Checked against PACRA and ZRA | Supplier |
| [[3.5.3 Publishing tenders]] | Tender and document hash on the ledger | Officer |
| [[3.5.4 Sealed bids]] | Encrypted, on IPFS, hash on the ledger, signed receipt | Supplier |
| [[3.5.5 Bid opening and evaluation]] | Opens only after closing and 2 committee approvals | Officer, committee |
| [[3.5.6 Smart contract and milestone payments]] | Certificate checked, paid via IFMIS unless high risk | Officer, inspector |
| [[3.5.7 AI risk scoring]] | Risk score, alert at 70+, reason in plain English | System |
| [[3.5.8 Regulator oversight]] | Alerts, signed decisions, full history | Regulator |
| [[3.5.9 Public portal]] | Search and check a document against its hash | Public |
| [[3.5.10 Reports]] | PDF reports from the ledger and database | Regulator, officer |

Evidence for all ten: [[Project docs/phase3/requirements-traceability|traceability]] · [[Project docs/prototype/check-results|prototype check 30/30]]
