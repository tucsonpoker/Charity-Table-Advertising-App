**Running updates:** add every new entry at the top of `docs/UPDATES.md` (a short file, newest first). `docs/PROJECT_LOG.md` is history plus the problem register; do not add running updates there.

# Agent handoff

## Ownership and deployment
Repository: tucsonpoker/Charity-Table-Advertising-App. Railway project: Charity Table Advertising App (auto-deploys from `main`). Node >=20 and PostgreSQL. `npm install`, `npm start`. Syntax check: `for f in server.js lib/*.js public/app.js; do node --check $f; done`.

The owner is a non-programmer. The owner forbids delegating coding to Railway cloud coding workers or assistants. Write code directly. Use Railway only for hosting, configuration, logs and deployment. Never change Railway variables, secrets or the production database by hand, and never ask the owner for passwords or tokens.

## Architecture (v3, 2026-11-21)
- `server.js`: one explicit HTTP server and router. Security headers (strict CSP, `script-src 'self'`, no inline scripts), same-origin check, CSRF token (HMAC of session id) on every signed-in POST, read-only enforcement while an admin is in "View as".
- `lib/db.js`: pool plus additive migrations only (CREATE/ALTER ... IF NOT EXISTS). Never drop or rewrite existing data.
- `lib/security.js`: scrypt password hashes (format unchanged from v1), tokens, CSRF, rate limiter, escaping.
- `lib/ui.js`: layout shell (desktop sidebar, phone bottom tabs), components, charity brand theming, poker-table SVG.
- `lib/routes-public.js` sign-in, branded `/c/:slug`, invites (`/join`), password reset, sponsor upload link `/art/:token`.
- `lib/routes-main.js` home, events, tables. `lib/routes-sales.js` selling, artwork, approvals, sponsors, notes, reminders, my list. `lib/production.js` submit → proof → approve → production. `lib/routes-admin.js` team, Cactus admin, View as.
- `lib/demo.js`: seeds the demo charity (slug `demo`) once; demo passwords are random and shown only on `/admin`.
- `lib/image.js`: artwork size check. `public/`: CSS, JS, manifest and icons.
- The previous v1/v2 code was removed on 2026-11-21; it is in git history before commit 223e105 if ever needed.
- `railway.json`: start command `node server.js` (starts without npm).

## Rules that must hold
- Roles: Cactus admin; charity lead (manager); volunteer (sales). Volunteers never see costs or profit.
- Private notes are visible only to their author, filtered in SQL. Nobody else, including admins and "View as", sees them.
- Reminders are owner-only. Google Calendar links carry only title and time.
- Team data is scoped by event membership (`event_members`).
- Invite links work once, collect full name, email and password; email is the sign-in name.
- "View as" is read-only; every POST is blocked except stopping View as.
- Escape all user content. Never log notes, passwords, invite or reset tokens.

## Rules added after the 2026-11-21 audit
- Never cache-bust by hand: `lib/ui.js` computes `ASSET_V` from the contents of `public/app.css` and `public/app.js`; only a matching `?v=` gets a long cache.
- Request code must never throw outside the `try` in `handle()`; there is also a last-resort handler. Keep `npm test` passing (it includes a malformed-cookie check).
- Sign-in lockout is per device+email (8), per device (40), per email (100). Only failures count; success clears the device+email counter. Visitor address = last X-Forwarded-For entry.
- Table charges (costs to the charity, lead/Cactus only): Standard $150, Center only $550, Platinum $600. Net = sold sponsorships minus table charges. Never mix charges into gross.
- Asking defaults: edge $299, full center $1,999. Split-center prices have no default; the lead must enter one. Splits apply to Platinum only.
- Artwork files must match their type by content (`image.looksLike`).
- The demo charity (slug `demo`) is kept on purpose for sales demos. Do not remove it.

## Tests
- `npm test`: fast unit checks, no database.
- `node test/e2e.js` then `node test/e2e-audit.js`: browser walkthroughs against a running app with a fresh database (see file headers).

## Configuration
DATABASE_URL, BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_PASSWORD; optional PORT and PGSSL. Never commit values.

## Not yet done
- No email delivery: reset and invite links are shared by the lead or admin.
- Not tested on real iPhone/Android devices.
- Volunteer limit is 12 active volunteers per charity (lead not counted; pending invitations count), set by `VOLUNTEER_LIMIT` in `lib/db.js`. Owner confirmed 2026-11-21. Table charges are the same for every charity (owner confirmed).

## Deployment / rollback
Push to `main` triggers Railway deploy. Check logs for "Cactus Charity Tables v3 listening" and `/health`. Roll back via Railway to the last working deployment only with owner approval; additive tables can stay.

## Guided welcome and practice (2026-12-03)
- `lib/routes-welcome.js` owns `/welcome`, step saves, and `/practice`. Newly invited accounts get `welcome_drafts`; existing accounts keep their behavior. `/install` is the optional home-screen guide.
- Manager setup creates tables only at final confirmation in one transaction. Never rebuild existing inventory from onboarding. Gross advertising revenue counts one center per advertising table and 10 seats per premium table; expenses remain separate.
- `charities.is_practice` and `practice_owner_id` identify separate practice records. Do not mix them into the real portfolio, attention, account lists or owner event switcher. Practice accounts only access their own charity through normal role checks.
- Practice sessions use `practice_sid` and `practice_ev`; never replace or clear the owner's real `sid`/`ev` while practicing. Practice invitation email aliases must not claim real people's sign-in addresses. Invitation tokens are still single use.
- Drafts have revision checks to prevent stale tabs overwriting newer answers. Never persist welcome passwords or account details in browser storage.
- Run `node test/e2e-welcome.js` against a disposable local database with `BASE`, `TEST_DATABASE_URL`, and optionally `CHROMIUM_PATH`. It exercises the real routes and database; never run it against production.

## Team fundraising (2026-12-03)
- `lib/routes-team.js` owns personal targets, optional event rankings/weekly goals, verified receipt records, corrections/cancellations, reassignment, sponsor information sharing and manager event reports. `lib/fundraising.js` centralizes confirmed service rates, amount parsing, CSV escaping and sale revision signatures.
- Manager/Cactus only: service charges/remainder, receipt certification, correcting/cancelling sales, all targets, event CSV/print reports. Each salesperson may see only their own target. Sponsor public pages never expose team contacts, targets, costs or private notes.
- A sold sponsorship is a commitment. `paid_cents` is a cumulative verified receipt, initially zero for all legacy sales. Never infer historical payments, add a receipt twice on retry, silently erase paid amounts or conflate commitments with cash.
- `sponsorship_history` stores prior sale snapshots and reasons. Cancellation archives artwork and expires old upload links; active artwork reads filter `archived`. Moving a sale preserves payment and seller credit and moves active artwork/links only. Private notes/reminders remain author-owned during reassignment.
- New event-wide POST routes use hidden event IDs and scoped access, not just the event cookie. Default event selection is pinned, and SQL DATE values stay strings independent of host timezone.
- `sales_goals` records a fixed target snapshot. Repricing does not silently change existing goals. Rankings include confirmed commitments only, exclude pending approvals and cancellations, and respect `show_top_sellers`.
- `test/e2e-team.js` is local-only. Keep the original browser suites plus welcome/team tests passing. No runtime testing dependencies should be committed. Service-rate changes require the owner’s instruction.

## Text-first invitations (2026-12-03)
- Invitation email may be empty until the link is claimed; signup then requires the recipient’s own validated, unique email. Never insert an empty email into users. Addressed invitations and resets keep their fixed email.
- Unaddressed pending salesperson links reserve one of the 12 spots. Replacing one link must invalidate only that ID atomically and never invalidate all other empty-email invitations. Practice claims must continue using isolated aliases.
- `test/e2e-text-invite.js` covers this flow against a disposable local database. Do not create real invitations or accounts for tests.

## Owner activity and safer updates (2026-12-03)
- `lib/routes-activity.js` adds owner-only Team activity and timestamp heartbeats. Real charity manager/sales accounts and unexpired pending invitations are shown separately. Demo/practice records and disabled accounts are excluded. Never report View as activity as the target user. No form contents, browsing history, IP addresses or passwords are collected.
- Presence is approximate: visible pages with interaction in the last 5 minutes ping every 30 seconds; busy save/upload signals expire after 90 seconds. Do not claim that zero recent activity guarantees safe deployment.
- Browser guards keep unfinished work in page memory, warn before leaving and offer manual update refresh. Never persist contacts, notes, passwords or files into local/session storage. Artwork retries with identical active bytes are deduplicated inside the existing table/position lock.
- Railway healthcheck and a 30-second drain window support a 25-second SIGTERM shutdown grace period. This reduces interruption risk, not a guarantee for long uploads or network failures.
- `test/e2e-activity.js` and `test/e2e-drain.js` are local-only. Release fingerprint includes backend source, while ASSET_V remains the CSS/JS cache fingerprint.
