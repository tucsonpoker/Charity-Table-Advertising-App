# Local verification

Run against a disposable local PostgreSQL database. Never point browser tests at production: they create sales, users, invitations, and production proofs.

Use Node 20 or later, PostgreSQL 15 or later, ImageMagick (`convert`), and Playwright Chromium. Install test tooling with `npm install --no-save --package-lock=false playwright`; this does not add application runtime dependencies. Then run `npx playwright install chromium` (or set `CHROMIUM_PATH` to an installed Chromium executable).

1. Create a fresh local database and start the application with `DATABASE_URL`, `PORT=4000`, `BOOTSTRAP_ADMIN_EMAIL=admin@test.local`, and `BOOTSTRAP_ADMIN_PASSWORD=AdminPass12345`. These credentials are test fixtures only.
2. Run `npm run check` and `npm test`.
3. Set `BASE=http://localhost:4000` and `PSQL="psql <local connection arguments>"`.
4. In order, run `node test/e2e.js`, `node test/e2e-audit.js`, and `node test/e2e-volunteers.js`. They share demo fixtures; use a fresh database when repeating the sequence.
5. Set `TEST_DATABASE_URL` to that same local database and run `node test/e2e-usability.js`. This test rejects non-local app/database URLs and creates separate charity fixtures on every run.

The usability test exercises sponsor reuse, duplicate warnings and the separate-business exception, safe sale retries, offline recovery, response loss after commit, simultaneous purchases, setup, privacy, and simulated narrow screens. Automated elapsed times are machine timings, not evidence that a first-time human achieves the usability targets. Real Android/iPhone and Safari testing remain separate.
