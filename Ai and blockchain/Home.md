# AI and Blockchain Procurement System – Home

Final-year BSc IT project, ZCAS University · Zhaninge Chipeta (202204924)

A prototype that works alongside ZPPA's e-GP system. Every tender, bid, award, milestone and payment is recorded on a permissioned blockchain (Hyperledger Fabric), bids are sealed until opening, and an AI model gives each tender and contract a risk score with a plain-English reason.

## Start here
- [[Status]] – what is done and what is left
- [[Improvements]] – what could make the system better
- [[Running the demo]] – start, log in, stop
- [[Requirements/Index|Functional requirements 3.5.1–3.5.10]]

## Evidence (live from the project's docs folder)
- [[Project docs/chapter4-evidence-outline|Chapter 4 evidence outline]]
- [[Project docs/phase6/evaluation-summary|Evaluation summary]]
- [[Project docs/phase6/system-test-results|System test results (77/77)]]
- [[Project docs/prototype/check-results|Prototype check (30/30)]]
- [[Project docs/phase3/requirements-traceability|Requirements traceability]]
- [[Project docs/phase4/model-evaluation|AI model evaluation]]

## Parts of the system
| Part | Folder | Built with |
|---|---|---|
| Blockchain | `network/`, `chaincode/` | Hyperledger Fabric 2.5, Go (5 contracts) |
| Back end | `backend/` | Node.js 20, Express, PostgreSQL, IPFS |
| AI service | `ai/` | Python, FastAPI, scikit-learn, SHAP |
| Main front end | `frontend/` | React, Vite, Tailwind – http://localhost:5173 |
| Simple prototype | `backend/public/` | One page – http://localhost:3000 |
