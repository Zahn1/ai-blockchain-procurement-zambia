# Launch checklist (security, privacy and polish)

Checked on 5 November 2026 against a common 20-point "before launch" list. Items that do not apply to a government
procurement system are listed with the reason.

| # | Item | Status | Where |
|---|---|---|---|
| 1 | Privacy notice | Added: `/privacy`, written for the Data Protection Act, 2021; states no personal data on the ledger | `frontend/src/pages/Policies.jsx` |
| 2 | Terms of use | Added: `/terms`; bidders must tick a box accepting both to register | `Policies.jsx`, `Register.jsx` |
| 3 | Secrets off the front end | Already met: privacy scan found none | `privacy-scan.md` |
| 4 | HTTPS + security headers | Headers added (nosniff, frame DENY, no-referrer, permissions, COOP; HSTS over HTTPS); HTTPS itself comes with hosting | `backend/src/protection.js` |
| 5 | Cookie banner | Not needed: no cookies; the session is kept in the browser tab only | – |
| 6 | Page description | Added | `frontend/index.html` |
| 7 | Social preview image | Not needed (not a marketing site) | – |
| 8 | Favicon | Added | `frontend/public/favicon.svg` |
| 9 | Sitemap / robots.txt | Not needed | – |
| 10 | Alt text | Already met: axe-core, 0 violations | `accessibility.md` |
| 11 | Compress images | Not needed: no large images | – |
| 12 | Page speed | Already measured | `performance.md` |
| 13 | Colour contrast | Already met (WCAG 2.1 AA) | `accessibility.md` |
| 14 | Mobile friendly | Already met: phone screenshots | `phase5/screenshots/` |
| 15 | Page not found | Added: unknown or other-role addresses show a "page not found" screen instead of silently redirecting | `frontend/src/pages/NotFound.jsx` |
| 16 | Broken links | Already met: every route covered by front-end tests | – |
| 17 | Form validation | Already met | – |
| 18 | Spam protection | Added: per-address limits, 60 sign-in steps per 15 minutes and 20 registrations per hour (429 with Retry-After), on top of the existing account lock after 5 wrong passwords | `protection.js` |
| 19 | Analytics | Not added on purpose: tracking users conflicts with the privacy design; the audit log records actions | – |
| 20 | Call to action | Not needed | – |

Tests: back end 201/201 (5 new in `protection.test.js`), front end 72/72 (6 new in `policies.test.jsx`; privacy, terms
and page-not-found added to the accessibility check, 0 violations).

The demo start script raises the sign-in limit (`SIGN_IN_LIMIT=500`) because every demo run signs in from one machine.
