# Improvements

Ideas for making the system better, roughly most useful first. Many can go in Chapter 5 as future work.

## Before the final evidence (quick)
- **Switch two-factor log-in back on.** It is off only to make the presentation easier.
- **Limit log-in attempts.** Lock or slow down an account after several wrong passwords.
- **Password reset** by email or SMS, with the reset recorded in the audit log.
- **Remove the unused Echo test account.**

## Security and trust
- **Turn on Shamir key splitting by default** so no single person can open bids alone (it already works behind `SHAMIR_OPENING=on`).
- **Hardware-backed keys (HSM)** for the bid-encryption and signing keys instead of files on the server.
- **Automatic session timeout** after a period of no activity.
- **Private data collections** in Fabric for anything that must be shared between some organisations only.

## Blockchain network
- **Add MoFNP and ACC** as the third and fourth organisations, each running its own peer, so no two bodies can agree a change alone.
- **Several ordering nodes (Raft)** on different machines, so the network keeps running if one fails.
- **Regular ledger snapshots and backups.**

## AI
- **Train on real labelled cases** (from ACC or OAG audit findings) – the biggest limitation now.
- **Learn from regulator decisions:** when a regulator marks an alert "no issue", feed that back to reduce false positives.
- **Check the threshold of 70** with ZPPA so the number of alerts is manageable.
- **Watch for drift:** re-check the model's accuracy every few months as buying patterns change.
- **Graph neural network** for cartels (stretch goal not done).

## Integration
- **Connect to the real PACRA, ZRA and IFMIS** in place of the stand-ins – only the URLs need to change.
- **Real SMS and email notifications** for closing dates, award results and alerts.
- **Single sign-on with e-GP** so officers do not need a second account.

## Users and access
- **Run the usability sessions** and fix what people struggle with.
- **Mobile-friendly bidder pages** and a light mode for slow connections – many suppliers use phones.
- **Local languages** (Bemba, Nyanja, Tonga, Lozi) for the public portal.
- **Help text and short videos** on each page.

## Operations
- **Run everything in Docker** (back end and front end too) so it starts the same on any machine.
- **Automatic tests on every push** (GitHub Actions).
- **Monitoring and alerts** for the peers, database, IPFS and AI service.
- **Database and IPFS backups**, with the bid files pinned on more than one IPFS node.

## Public portal
- **Open data API and bulk OCDS download** so journalists and researchers can analyse spending.
- **Charts** of spending by ministry, supplier and month.
- **Let the public report a concern** about a tender, which goes to the regulator.

Related: [[Status]] · [[Home]]
