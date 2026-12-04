# Running updates

Newest first. **Add every new entry here, at the top**, not in `docs/PROJECT_LOG.md` (this replaces rule 2 there; the older "Running updates" section in the log is history). This file is kept short so any reader can see all of it. Follow the other rules in `docs/PROJECT_LOG.md`.

Template:

### YYYY-MM-DD, America/Phoenix, <who: person or agent and model>, <short title>
- In plain words: <one sentence a non-programmer can follow>
- Changed: <files, commit hash if any>
- Findings touched: <IDs and new status>
- Checked how: <what was run or measured, and the result>
- Not tested: <what was not checked>
- Next suggested: <one or two items>

### 2026-12-03, America/Phoenix, ChatGPT / Codex, text-first invitations without knowing email
- In plain words: The owner can now create and text a manager invitation without knowing the recipient’s email; the recipient supplies their own email during signup.
- Changed: `lib/routes-admin.js`, `lib/routes-public.js`, `lib/db.js`, new `test/e2e-text-invite.js`, handoff/test notes. Both Team invitations and the dedicated manager shortcut accept an optional email. Existing email-addressed links remain tied to that address. New unnamed links store an empty invitation email until claimed; users still require a validated, unique email to sign in. No fake real-account email is created and no schema migration is needed.
- Safety (Code, Measured): links stay single-use and expire after 14 days; creating one unnamed link does not invalidate another. Signup preserves entered email after errors, refuses invalid/duplicate email and does not consume the link on failure. Practice signup namespaces self-entered emails so real addresses remain available. Unnamed pending salesperson invitations count toward the 12-person limit; replacing one link invalidates exactly that link inside the charity lock without consuming a second spot. Existing roles, charity/event scope, CSRF and manager-only invitation permissions remain.
- Checked how (Measured): 24 focused text-invitation checks, 29 manager-shortcut checks, 46 welcome checks and 8 volunteer-limit checks passed (107 browser checks), plus 13 unit checks, syntax and whitespace on isolated local PostgreSQL/Chromium. Includes actual manager self-signup from both invitation entry points, independent links, single-use, validation recovery, duplicate rejection, pending capacity/replacement and practice email isolation. No real production invitation or account was created by testing.
- Preserved: app appearance and existing sign-in/password reset behavior. No runtime dependencies, schema, environment variables or manual production data changes. Physical phones/Safari remain unverified. Deployment and live health are verified before delivery.
- Next: refresh the invitation page, leave email blank, create the link and text it to the intended person; they enter their own email, name and password.

### 2026-12-03, America/Phoenix, ChatGPT / Codex, manager shortcut verified live
- In plain words: Invite charity manager is deployed on each owner charity card, the Admin list and the charity edit page.
- Release (Measured): PR #6 merged as `d4beef957db893cfc5b89730649fec53b792a788`; implementation `eb65403886799c11e77ae0f56e7b332170326d7e`; source tree `3fb96adfed626ce3742db4488585b59cc7bc21c7` matches tested local files. Railway deployment `43eb5453-ba84-49a8-8ba6-6b2eef79a633` reached terminal SUCCESS at 2026-12-03 15:22 America/Phoenix.
- Live checks: `/health` returned 200 `ok`, sign-in returned 200, new invitation route correctly required sign-in. Local verification: 29 invitation checks, 46 welcome checks, 13 unit checks, syntax and whitespace passed. Authenticated workflows were tested locally, not with production accounts; no real invitations sent. Physical phones/Safari and runtime logs were not inspected.
- This is a release-log-only follow-up with identical application code. Next: refresh the owner dashboard and use Invite charity manager on the intended charity card.

### 2026-12-03, America/Phoenix, ChatGPT / Codex, clear manager invitation shortcut
- In plain words: Every charity card now has an Invite charity manager button that opens an email-only form for that charity.
- Changed: `lib/routes-main.js`, `lib/routes-admin.js`, new `test/e2e-manager-invite.js`, and these running notes. The owner Admin list and charity edit page also show the shortcut. Creating a charity now leads straight to this manager invitation form. The existing Team role choice is labeled Charity manager for clarity.
- Behavior (Code, Measured): owner-only GET/POST binds charity ID from the route and validates the optional event against it; the server fixes role to manager. No dropdown or manual event switching is needed. Generates the existing single-use, 14-day account link, manually copied/shared; signup opens the guided welcome. Supports charities with no event yet. Existing accounts are never silently promoted or changed; their current sign-in remains available. Other charities’ pending invitations are not invalidated.
- Preserved: card/theme styling, existing salesperson invitations, welcome/practice flow, role/event/CSRF checks and read-only View as. No migrations, dependencies, environment variables, production records or credentials manually changed.
- Checked how (Measured): 29 focused manager-invitation browser checks and 46 welcome regression checks passed on isolated local PostgreSQL and Chromium; 13 unit checks, syntax and whitespace passed. Coverage includes actual manager signup, correct charity after another tab switches events, cross-charity refusal, owner-only access, existing-account safety, no-event charity, and 360/390/768/1360 px layouts. The Admin list button wraps onto its own row to fit narrow screens.
- Not tested: physical phones/Safari; no production accounts or invitations created during testing. Full unrelated sales suite was not rerun for this focused UI/route change.
- Release: prepared on `invite-manager-button-2026-12-03`; deployment/health are verified before delivery. Next: owner opens the dashboard and taps Invite charity manager on the intended charity card.

### 2026-12-03, America/Phoenix, ChatGPT / Codex, team release verified live
- In plain words: The agreed team goals, recognition, sponsor tools, payment records and reports are running on the live app and ready for a human practice test.
- Release (Measured): PR #5, implementation `cf46e5a071cc14fded330c61f2dd4455ee6a90f4`, merged as `923067c5e1dcf582a04c204b0a2e9f036dc33a04`. Merged source tree `2bbdf92c17c4a7606357f5def2be8b0e093cff67` exactly matches the tested local tree. Railway production deployment `1e5e2262-243b-4fc4-8b62-651ce1a5db90` reached terminal SUCCESS on 2026-12-03 at 14:59 America/Phoenix.
- Live checks (Measured): `/health` returned 200 `ok`; deployed JavaScript and CSS matched the tested bytes (SHA-256 JS `ac20b3970177798db57705fbc8d8ffdbb549f890e28605c8fd637de9732a6c1a`, CSS `20ffe88363c8b1759fe23782be3ab63816066e5ad3810b00821462c30b3e6e01`). Manager goal page correctly required sign-in. Authenticated business workflows were verified locally, not signed into production. Runtime logs were not inspected; RailQL was previously unavailable for this account.
- Validation (Measured): 249 browser checks and 13 unit checks passed, including final 83 team and 46 welcome checks after the last changes; syntax/whitespace passed. Phone-size screenshots reviewed. Physical phones, Safari, heavy load and first-time-human timings remain unverified. No production business records, credentials or variables manually changed.
- This follow-up changes only the release log; any documentation-only redeploy carries identical tested application code. The implementation entry below records features and limits. Next: owner creates a fresh practice invitation for the tester, without sharing the owner login.

### 2026-12-03, America/Phoenix, ChatGPT / Codex, team fundraising and simple coordination
- In plain words: Managers can set private sales goals and track receipts; the team can see shared progress, optional Top 3 recognition, their next action and ready-to-share sponsor information.
- Changed: new `lib/routes-team.js`, `lib/fundraising.js`, `test/e2e-team.js`; additive schema in `lib/db.js`; integration in main/admin/sales/public/welcome routes, server, UI forms, app.js and print-only CSS; extended tests and handoff docs. No new runtime dependencies.
- Goals/recognition (Code, Measured): manager sets dollar goals or the actual average advertising value of premium/center-only tables, with an immediate dollar preview. Targets remain fixed until edited. Each salesperson sees only their own target. Event-specific totals and optional Top 3 use confirmed commitments, exclude pending approvals/cancelled sales, support tied ranks, and update on page visits. Optional Monday–Sunday Arizona weekly goal and milestone message. No outgoing notifications or messages.
- Financial privacy (Code, Measured): confirmed service rates Standard $150, Center-only $550, Premium $600, held separately from gross revenue. Setup review and manager-only summary disclose the charge and remaining sponsorship value before other event expenses. Salesperson/public responses exclude service amounts. Existing sales start with zero recorded receipts; no historical payment is assumed. Manager/owner records cumulative verified receipt totals and reasons; this does not process payments/refunds. Stale payment forms and prices below recorded receipts are refused.
- Coordination (Code, Measured): early duplicate-outreach warnings name the existing lead owner; manager reassigns leads without moving private notes/reminders or original sales credit. A single suggested next action highlights follow-ups, interested leads or needed artwork. Owner exceptions include missing artwork and incomplete payment records. Manager can correct agreed prices/seller credit and cancel with immutable prior snapshots; paid sponsorships require a recorded refund/correction first. Cancelled artwork is archived and prior upload links expire; moving a sale carries current artwork, receipt totals and seller credit.
- Sponsor sharing/reporting (Code, Measured): copy-ready message and 30-day private-link public page with charity/event information, illustrations and current available asking prices. No internal sponsor directory, notes, personal targets or service costs are public. Managers can revoke sharing links. Manager-only CSV includes sponsor contacts, assignments, sales, recorded payments, artwork and change history; spreadsheet formulas are neutralized. Printable report supports browser Print/Save as PDF; no automatic PDF download or payment integration is claimed. Private notes/reminders are excluded.
- Safety/simplicity (Code, Measured): existing card/background/brand styling retained, controls tucked into existing sections. New event-wide forms bind the event ID shown, preventing another tab’s event switch from redirecting an action. Default event choice persists. Calendar dates now remain SQL DATE strings to prevent server-timezone day shifts. CSRF, role/event checks, read-only View as and 12-person limit remain. Practice mode stays isolated and direct salesperson practice includes fictitious sales and a sample goal; owner practice page includes a short human-test checklist.
- Checked how (Measured): 249 browser checks (28 walkthrough, 14 audit, 8 volunteer-limit, 70 usability, 46 welcome, 83 team), 13 unit checks, syntax and whitespace passed on disposable local PostgreSQL/Chromium. The final 129 welcome/team checks were repeated after the last date/parser and goal-preview changes. Covers data/privacy boundaries, stale tabs, goals, rankings, receipts, corrections, cancellation/artwork archival, moves, public page/revocation, CSV privacy/formula protection, and 360/390/768/1360 px layouts. Phone screenshots inspected. No production business records, secrets or environment variables manually changed; coding was done directly without workers.
- Not tested: physical phones, Safari, heavy load and first-time human task completion. Authentication and business workflows verified locally, not signed into production. Recorded receipts require manager verification outside the app; share links expire after 30 days and practice records have no automatic purge.
- Release: prepared on `team-sales-2026-12-03`; merge/deployment and live health/assets are verified separately before delivery.
- Next suggested: create a fresh practice invitation, send it to a new tester and watch where they hesitate without coaching.

### 2026-12-03, America/Phoenix, ChatGPT / Codex, welcome release verified live
- In plain words: The manager/salesperson welcome and practice experiences are now merged and running on the live site.
- Release (Measured): implementation `32078df63b64e1c15a7f8c0d72df103c8b93122d`, PR #4 merged as `10a26d85604dd74f063f028842baadb159df7b01`. Remote merged tree `2a82d72c43c0fa08a6c5acd1ca1e42ab7caf71cb` exactly matches the tested local tree.
- Railway (Measured): production service deployment `c5372fa4-a91b-4526-9999-44d3d521f1fe` reached terminal SUCCESS at 2026-12-03 13:54 America/Phoenix. Live `/health` returned 200 `ok`; `/login` returned 200; `/practice` correctly required sign-in; live `/app.js` exactly matched tested bytes (SHA-256 `b7add7e9295c431e911dd63a95d33b6116f91bdcf6dc472a3190549cb79b3ff6`). This follow-up changes only this log; any resulting documentation-only deployment carries identical application code.
- Tests (Measured): 164/164 browser checks and 9/9 unit checks, syntax and whitespace checks passed. The final 44-check welcome suite was repeated after the final guard/validation changes. Narrow-screen center pricing/review screenshots inspected.
- Limits: authenticated flows were exercised against the real app on a disposable local PostgreSQL database, not signed into production. No real charity records, credentials or Railway variables manually changed. RailQL/log inspection is unavailable for this account; runtime logs are not claimed as inspected. Physical phones, Safari, heavy load and real novice timing remain unverified.
- Next suggested: owner signs in, opens Try the welcome experience, and tries both roles on their phone. The implementation entry below describes behavior and remaining limits.

### 2026-12-03, America/Phoenix, ChatGPT / Codex, guided welcome and isolated practice
- In plain words: Newly invited managers set up an event one question at a time, salespeople get a short introduction, and the owner can try both experiences with separate practice records.
- Changed: new `lib/routes-welcome.js`; `server.js`, `lib/db.js`, `lib/routes-public.js`, `lib/routes-main.js`, `lib/routes-admin.js`, `lib/ui.js`, `public/app.js`; new `test/e2e-welcome.js`, extended unit checks, test instructions and AGENTS documentation. No runtime dependency changes.
- Behavior (Code, Measured): account invitation leads to event/date/time, attendance estimate, total/advertising/premium table counts, editable $1,999 center and $299 seat suggestions, immediate gross-revenue calculations, helper plan (0–12), and review. Actual tables and prices are committed atomically once. Reload-safe drafts, Back, stale-tab protection, server validation and no-JavaScript Continue are supported. Existing events with tables get orientation without rebuilding their inventory. Existing accounts are not forced to repeat setup. Optional home-screen installation remains at `/install`.
- Practice (Code, Measured): owner dashboard/Admin links lead to the actual invitation and welcome handlers. Dedicated practice charities/events/users and a separate login cookie keep the owner's account and selected event. Practice records are excluded from the real portfolio, attention list, account list and event switcher. Practice invitation emails are namespaced so they cannot claim real sign-in addresses. Start over creates a fresh practice event; Return restores the owner's account. Copyable single-use invitations allow phone testing. Practice records remain available until manually managed; there is no automatic purge.
- Preserved (Code, Measured): existing styles, glass cards, diamond background, table illustrations, branding and unrelated workflows; event membership, private notes, CSRF/origin checks, read-only View as, table charges and 12-volunteer limit. Additive application migrations only; no production records, secrets or Railway variables manually edited. Coding was done directly, without delegating work.
- Checked how (Measured): syntax/unit/whitespace checks; all existing 120 browser checks passed on isolated local PostgreSQL and Chromium (28 walkthrough, 14 audit, 8 volunteer-limit, 70 usability). The welcome suite covers manager and salesperson invitations, mixed-table totals/cents, 0 advertising, actual saved inventory, replay-safe completion, reload/autosave, stale tabs, existing-event safety, account restoration, practice data/email isolation, authorization, no JavaScript and layouts at 360/390/768/1360 px. Final focused welcome suite: 44/44 passed; total browser checks 164/164. Unit checks: 9/9. Release status is verified after merging. Phone screenshots of center pricing and review were inspected.
- Not tested: physical Android/iPhone, Safari, real novice completion times and high load. Email delivery is still manual invitation-link sharing. Drafts save while online; an interrupted save displays an explicit message. Practice links work once, just like real invitations. Actual seat capacity assumptions remain unconfirmed, so no attendance-to-table recommendation is invented.
- Release: implementation is prepared on `welcome-guided-2026-12-03`; production success is not claimed by this implementation entry. Deployment and live health/assets are verified after merging.
- Next suggested: owner opens Try the welcome experience and completes one manager and one salesperson trial on a phone.

### 2026-12-02, America/Phoenix, ChatGPT / Codex (GPT-6), release verified live
- In plain words: The tested usability upgrade is now on main and running successfully on Railway. This entry supersedes the pending-deployment status in the implementation entry below.
- Commits/files: implementation `c3ae19ffe390ae4ae2d870f58b3440e10a48b3f6`; merged via PR #3 as `061947b0e5ca6f327f570a350ab93024dc52c2ff`. The 13 merged files exactly matched the tested local files. The full source/test file list and improvements are in the entry immediately below. This follow-up changes only `docs/UPDATES.md`; any resulting log-only deployment carries the identical tested application code.
- Railway (Measured): application release deployment `aed7a34a-5793-4367-ad91-d17fbd0c5bb2`, production app service, source commit `061947b0e5ca6f327f570a350ab93024dc52c2ff`, reached terminal SUCCESS at 2026-12-02 14:50 America/Phoenix. Runtime logs inspected in the signed-in Railway dashboard: “Cactus Charity Tables v3 listening” and “Starting Container”; no request errors in the inspected startup range. The connector's RailQL log query was unavailable for this account, so the dashboard supplied the logs.
- Live checks (Measured): `/health` HTTP 200, body `ok`; `/login`, `/c/demo`, `/recover`, `/manifest.webmanifest` HTTP 200; deployed `/app.js` exactly matched the tested local file. Live generic and demo-branded sign-in screens opened in the cloud browser. No production business records, secrets or environment variables were manually changed.
- Test status (Measured): syntax and whitespace checks passed; 7/7 unit and 120/120 browser checks passed (28 main walkthrough, 14 audit, 8 volunteer limit, 70 focused usability/layout). Tests ran on the real application with an isolated local PostgreSQL database, not a fake database. Implementation entry below contains coverage and measured automated timings.
- Not tested/remaining: authenticated role workflows were verified locally, not signed into production; no application credentials were requested. Physical phones, Safari/WebKit, heavy load and first-time-human task timings remain unverified. Form recovery is in-memory while the page stays open; only sponsorship saves have server-side replay protection, so uncertain note/lead saves require checking the list. Email delivery remains manual-link sharing. Historical `docs/PROJECT_LOG.md` is unchanged and contains outdated v1/v2 findings and a pre-existing truncated ending.
- Next suggested: a short real-phone walkthrough by a new volunteer, especially typing contact information, choosing an existing buyer and sharing artwork links. No known failing checks at release. Usability judgment: 8.5/10, 85% confidence; measured recovery and navigation are stronger, but real-user timing and real devices have not been proven.

### 2026-12-02, America/Phoenix, ChatGPT / Codex (GPT-6), complete novice usability upgrade
- In plain words: Selling, reusing sponsors, checking setup and finding outstanding work are easier, and a lost connection no longer clears supported forms.
- Changed: `lib/routes-main.js`, `lib/routes-sales.js`, `lib/routes-admin.js`, `lib/production.js`, `lib/ui.js`, `public/app.js`, `server.js`; `test/e2e.js`, `test/e2e-audit.js`, `test/e2e-volunteers.js`, new `test/e2e-usability.js`, `test/README.md`, and this log. Continues `477b066`, `fb6fa10`, `43d6a07`, `61ddf16`; implementation SHA will be recorded in the release-verification entry after merging.
- Improvements (Code, Measured): previous buyers remain selectable and searchable; a purchase reuses existing contact details and sponsor records. Name, email and normalized-phone matches warn before creating duplicates; an explicit separate-business choice permits legitimate shared names/contacts. Notes and new leads save atomically. Sale request IDs and transaction locks make retries safe and prevent two volunteers taking one space; production submission and sales share a table lock. Blank prices are rejected and fractional prices retain cents. Sold/reserved/awaiting-approval labels and next actions are clearer. Supported sponsor and sale forms keep entries in page memory after errors, offline failures and timeouts, with no local/session storage. Destructive invitation cancellation asks first. Setup shows completed steps and readiness without requiring dates or volunteers before selling. Cactus attention includes older events, and Add a charity opens the right form.
- Preserved (Code, Measured): stylesheet, diamond background, graphics and branding; pricing/default rules; role, event and charity restrictions; private-note SQL filtering; read-only View as; 12-volunteer limit; demo charity. No runtime dependencies, migrations, production record edits, secrets or environment-variable changes; no Railway coding agents/workers.
- Findings touched: F-05 sponsor reuse, F-08 blank-price validation, F-09 duplicate submissions/retry recovery, N-03 task visibility, N-09 recovery messages improved and verified in the current v3 code. Historical register refers to removed code and is not a current baseline; `docs/PROJECT_LOG.md` left unchanged. Existing tests fixed to fail the process on failed assertions, handle inline read-only errors, accept destructive confirmation, use an available Chromium path, and avoid a password deliberately reset by the previous suite.
- Checked how (Measured): `npm run check` PASS; `npm test` 7/7; `test/e2e.js` 28/28; `test/e2e-audit.js` 14/14; `test/e2e-volunteers.js` 8/8; new `test/e2e-usability.js` 70/70; `git diff --check` PASS. All four browser scripts completed successfully in sequence on fresh local PostgreSQL 19 and Chromium 158. Layout checks cover volunteer at 360/390/768 px and manager/Cactus at 360/390/768/1360 px. New tests include offline retry, response loss after commit, simultaneous sales, repeated sponsor purchases, duplicate-name exception, shared-contact warning, blank price, cents, private notes, older-event attention, setup and stale locked-table forms. Existing walkthrough screenshots inspected; no design layer changes.
- Timing limits: automated setup 2.3 seconds, add-lead 0.2 seconds and reused-sponsor save 0.4 seconds in the final run. These are machine timings, not first-time-human usability measurements; the 60/30-second and five-minute targets are not claimed as proven.
- Railway: not deployed at this implementation commit. Verification passed; authorized merge and deployment follow, with exact commits/status to be recorded above this entry.
- Not tested: physical Android/iPhone, Safari/WebKit, heavy load, real novice task timing. Unsaved recovery lasts only while the page stays open and JavaScript is available; files/passwords are not persisted. Only sponsorship saves have server-side safe replay; after an uncertain note/lead save, check the list before retrying. Invite/reset/artwork links are shared manually; automatic email delivery remains outside this task.
- Next suggested: complete and verify Railway release, then do one short real-phone walkthrough with a new volunteer. Usability assessment: 8.5/10 (judgment, 85% confidence), supported by tested workflows and mistake recovery, limited by the untested real-device and first-time-human experience.

### 2026-12-02, America/Phoenix, ChatGPT (GPT-6.2), novice usability pass (development branch)
- In plain words: Put sales actions first, filter the quick-sale table list to available spaces, guide new event managers, and clarify sponsor form instructions.
- Changed: `lib/routes-main.js`, `lib/routes-sales.js`; commits `477b066`, `fb6fa10`, `43d6a07`.
- Findings touched: novice navigation and sale guidance; existing double-submit and row-lock protections retained.
- Checked how: source anchors checked before edits; GitHub accepted commits. Automated tests not yet run.
- Not tested: browser flows, real phones, production deployment. Duplicate sponsor detection and connection recovery remain open.
- Next suggested: run syntax, unit and browser checks before merging to main.

### 2026-12-01, America/Phoenix, Perplexity Computer (Claude Opus 5.5), diamond background restored
- In plain words: The diamond background pattern is back because the owner prefers it; the other quick visual fixes stay.
- Changed: `lib/ui.js` (diamond lattice layer restored in the polish layer).
- Findings touched: UI rating item 2 reverted at owner request.
- Checked how: `npm test` 7/7; Tables screenshot reviewed.
- Not tested: real phones.
- Next suggested: none.

### 2026-12-01, America/Phoenix, Perplexity Computer (Claude Opus 5.5), quick visual fixes from UI rating
- In plain words: Home money figures now agree (one "still to raise" number, no repeated big total), the background is calmer (diamond pattern removed, softer color glow), and the "Add table" button is solid like "Add" on Sponsors.
- Changed: `lib/routes-main.js` (Home caption shows spaces only for leads; Money card renamed "Money by table" without a second big total; solid Add table button), `lib/ui.js` (polish layer: diamond lattice removed, glow softened), `test/e2e-audit.js` (checks updated for the new Money card).
- Findings touched: UI rating items 1-4 fixed. The $2,592 vs $2,597 seen earlier was the count-up animation caught mid-way, not a data error.
- Checked how: `npm test` 7/7; browser walkthrough passed; audit checks passed; volunteer-limit checks passed; phone screenshots of Home, Tables and Sponsors reviewed.
- Not tested: real phones.
- Next suggested: none.

### 2026-11-21, America/Phoenix, Perplexity Computer (Claude Opus 5.5), volunteer limit set to 12
- In plain words: Each charity can now have up to 12 active volunteers (the lead isn't counted); the Team page shows how many spots are used, and leads can cancel an invitation to free a spot.
- Changed: `lib/db.js` (VOLUNTEER_LIMIT, volunteerCount), `lib/routes-admin.js` (limit on invite and reactivate, spots-used line, Cancel invitation), `lib/routes-public.js` (limit checked again when someone joins), `public/app.css` (invitation row layout), new `test/e2e-volunteers.js`, `AGENTS.md`, requirements doc.
- Findings touched: audit item 8 volunteer limit, now closed at 12 (owner confirmed). Owner also confirmed table charges are the same for all charities, so they stay fixed. Table limit stays at 20 per save.
- Checked how: `npm test` 7/7; browser walkthrough 28/28; audit checks 14/14; new volunteer-limit checks 8/8 (13th invite refused, cancel frees a spot, full team can't join, reactivation past limit refused); Team page screenshot reviewed.
- Not tested: real phones.
- Next suggested: confirm Railway database backups.

### 2026-11-21, America/Phoenix, Perplexity Computer (Claude Opus 5.5), fixes from the Claude audit (7.3/10)
- In plain words: A bad request can no longer crash the app, phones always get the newest look, leads can add up to 20 tables at once (Platinum by default), money figures are correct and leads see costs and net, strangers can't lock someone out, and text is easier to read.
- Changed: `server.js` (safe cookies, last-resort handlers, HSTS, cache rule), `lib/ui.js` (content-fingerprinted assets), `lib/security.js` + `lib/routes-public.js` (sign-in failure counters, real visitor address), `lib/routes-main.js` (Add tables 1-20, split-center price required, Platinum-only splits, still-available fix, lead-only Money card), `lib/image.js` + `lib/routes-sales.js` (file content check), `public/app.css` + `public/app.js` (contrast, sizes, tap targets, show/hide fields), `test/` (unit, e2e, e2e-audit), `package.json`, `AGENTS.md`.
- Findings touched: audit items 1, 2, 3, 4 (no invented split prices; owner did not set them, so the lead enters them), 5, 6, 7, 8 (cost/net built; volunteer limit still 25 pending owner), 9, 10 (HSTS, file check; demo passwords kept visible on purpose for demos).
- Checked how: `npm test` 7/7; browser walkthrough 28/28; audit checks 14/14 (bad cookie, 12 tables in one save, split price, still available, renamed file refused, lockout does not block the real owner, volunteer cannot see money); contrast and tap-size scan of 15 phone pages.
- Not tested: real phones; heavy use.
- Next suggested: owner to confirm volunteer limit (12 or 25) and whether table charges ever differ per charity.

### 2026-11-21, America/Phoenix, Perplexity Computer (Claude Opus 5.5), fixes 6 and 10-14 from the open-items list
- In plain words: The header now always matches the charity you are looking at, long names show in full, pop-up messages no longer cover the top bar, sponsor uploads name the sponsor, the start-up warning is gone and the old unused code was removed.
- Changed: `server.js` (useEvent), `lib/routes-main.js`, `lib/routes-sales.js`, `lib/production.js`, `public/app.css`, new `railway.json` (start with `node server.js`), `package.json` check script, `AGENTS.md`; deleted `legacy/`.
- Findings touched: open items 6, 10, 11, 12, 13, 14 fixed.
- Checked how: 28-check browser run passed; screenshots reviewed; activity text checked in the test database.
- Not tested: real phones.
- Next suggested: items 1-5 and 7-9 from the open-items list.

### 2026-11-21, America/Phoenix, Perplexity Computer (Claude Opus 5.5), real-looking tables and cleaner Tables page
- In plain words: Tables now look like real poker tables (green felt, padded rail, numbered spaces), each card shows sold/reserved/open at a glance, and the clutter was moved off the Tables page.
- Changed: `lib/ui.js` (table drawing), `lib/routes-main.js` (Tables page, new `/tables/new` and `/event` pages, event switch on More), `public/app.css`.
- Findings touched: owner feedback "clunky and unserious" on the Tables page.
- Checked how: 28-check browser run passed; phone screenshots reviewed.
- Not tested: real phones.
- Next suggested: owner review on a phone.

### 2026-11-21, America/Phoenix, Perplexity Computer (Claude Opus 5.5), full v3 rebuild
- In plain words: The whole app was rebuilt as a clean, fast phone app with a demo charity and a read-only "View as" for the admin.
- Changed: new `server.js`, `lib/*`, `public/*`; old code moved to `legacy/`; `AGENTS.md`, `README.md`; added `busboy`.
- Findings touched: D-04 (README out of date) fixed; per-event membership, invite-only signup, password reset, rate limiting and full CSRF now built.
- Checked how: local PostgreSQL plus a 28-check Playwright browser run on phone and desktop sizes (sell, reserve, price approval, artwork upload and sponsor link, submit with unsold spaces, proof approve, production, invites single-use, private notes hidden, View as read-only, password reset): all passed, no browser errors. Migration from the old database was also tried once and worked.
- Not tested: real iPhone/Android devices; email delivery (there is none, links are shared by hand).
- Next suggested: try the demo on a real phone; add an automated test suite to the repo.

### 2026-11-21, America/Phoenix, Claude (Sonnet 5.5), moved running updates to this file
- In plain words: One AI reader could not reach the updates at the bottom of the long log, so new updates now live in this short file.
- Changed: added `docs/UPDATES.md` and a line in `AGENTS.md` (both added by the owner by hand on GitHub).
- Findings touched: none.
- Checked how: an access test run by the owner with ChatGPT read the commits, `AGENTS.md`, Railway status and Railway logs correctly, but reported it could not reach the "Running updates" section of `docs/PROJECT_LOG.md`, which starts about 16.5 KB into a 20 KB file.
- Not tested: whether other AI readers (for example Perplexity) can read this file.
- Next suggested: when GitHub is connected, shorten `docs/PROJECT_LOG.md` (the register tables are most of it) and update rule 2 there.

Earlier entries (2026-11-21, "created this log" and "mobile UI and logic audit") are in the "Running updates" section of `docs/PROJECT_LOG.md`.
