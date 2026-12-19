# PawApp marketing attribution checkpoint — 19 Dec 2026
- MKT-01: VERIFIED against synthetic fixtures, not LIVE. Comparison candidate d81ee36a9f1bf7892109f2286433ebb11cc727c8, run 50496203096: calculations and Chromium 390 AR / 1024 AR / 1440 EN pass. LIVE main stays 16eea3d8d0360a0e4d4817981cf6063340ee34ca.
- MKT-02: Read-only database inventory: TEST 286 non-cancelled cases, 1 manual campaign tag, 0 link tags. LIVE 698 non-cancelled cases, 0 manual and 0 link tags. Existing tags record broad campaign type, not exact provider ID. Counts are point-in-time, not financial report totals.
- MKT-03: This QA branch adds exact campaign/account link parser, TEST-only link generator, transactional intake proposal and offline tests. No active intake or backend changed. Tags are self-reported link evidence, not verified paid attribution. Do not assume account identity from URL; resolve approved account registry before reporting.
- Next: verify new server transaction in isolated synthetic database with denied anon/authenticated calls, rollback/atomicity tests, authorized account mapping; then connect TEST booking form and report. No live changes without separate approval.
- CAC/ROAS remain unavailable pending verified paid source, complete customer first-payment history, campaign spend/time/currency reconciliation and attributable net revenue. Pet ID/subscription sales require separate authorized source.
- Deferred as requested: Apple history permissions, WhatsApp, Hawraa access.

- MKT-04: VERIFIED disposable PostgreSQL role and atomicity tests (6f7dffe, run 50497014325).
- MKT-05: Root TEST booking form exact payload wired (94ff269). Aggregate report proposal and offline browser/DB tests added in QA branch. Not deployed to managed TEST/LIVE; real account registry, real session tests and paid-attribution proof remain outstanding.
