# Running the demo

Always use the `~/procurement` path – Fabric scripts break on folder names with spaces.

```bash
~/procurement/scripts/start-demo.sh
```
```bash
~/procurement/scripts/stop-demo.sh
```

- Main app: http://localhost:5173 · Simple prototype: http://localhost:3000
- Passwords: open `backend/data/live/demo-accounts.html` on the Mac (never copy them into notes – this vault may be shared)
- Log-in is password only for now (`TWO_FACTOR=off`)

## Accounts
| Email | Role |
|---|---|
| admin@zppa.test | Administrator |
| officer@moh.test | Procurement officer |
| grace@alpha.test | Supplier (Alpha) |
| peter@bravo.test | Supplier (Bravo) |
| chanda@charlie.test | Supplier (Charlie) |
| member1@moh.test, member2@moh.test | Evaluation committee |
| inspector@moh.test | Inspector |
| regulator@zppa.test | Regulator / auditor |

## Test companies for registration (3.5.2)
| Case | PACRA | TPIN |
|---|---|---|
| Valid – Golf Office Supplies | 120260000107 | 1000000107 |
| Valid – Hotel Engineering Services | 120260000108 | 1000000108 |
| Refused – tax clearance expired (Echo) | 120260000105 | 1000000105 |
| Refused – no tax clearance (Foxtrot) | 120260000106 | 1000000106 |
| Refused – deregistered (Delta) | 120260000104 | 1000000104 |

Each company can only register once.
