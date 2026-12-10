# LOSTLY — Hardening Audit Report

**Branch:** `hardening/2026-12-10` (pushed; `main` untouched at `5ea8922`)
**Base:** `5ea8922` → head `936c819`
**Date:** 10 December 2026

Every number below comes from one fresh run in the final phase. The command that produced it
is shown beside it. Where something could not be run here, it says so and says what is needed.

---

## 0. Readiness score — rubric

| Category | Weight | Points | Why |
|---|---|---|---|
| Public exposure (.env, git, source, traversal) | 20 | 20 | 44 probes pass, body-checked, in CI |
| Security headers and CSP | 10 | 10 | strict CSP, no unsafe-inline scripts, HSTS in prod, X-Powered-By gone |
| Authentication and session handling | 15 | 14 | revocation, pinned algorithm, timing oracle closed; no refresh rotation (−1) |
| Authorisation and IDOR | 15 | 15 | every write guarded server-side, ownership from the stored row |
| Database exposure (RLS, grants) | 10 | 4 | migration written, **not applied** — no Supabase instance reachable here |
| Data integrity and migrations | 10 | 8 | constraints, cascades, idempotent schema; no advisory lock on concurrent boot (−2) |
| Accessibility | 8 | 8 | axe-core in CI, 0 serious/critical, contrast fixed |
| Responsive | 4 | 4 | 360 / 768 / 1280 / 375 all pass |
| Test coverage | 8 | 7 | 346 assertions; no real-Postgres suite (−1) |
| **Total** | **100** | **90** | |

Not scored because untested here: Lighthouse, ZAP, SPF/DKIM/DMARC, backup restore.

---

## 1. What was found and fixed in this phase

| # | Severity | Item | File | Fix |
|---|---|---|---|---|
| 1 | **Critical** | No Content-Security-Policy at all; JWT in `localStorage` with no script restriction | `src/app.js:27` | Strict CSP; inline theme script extracted to `/js/theme-boot.js` |
| 2 | **High** | No test that `.env`, `.git`, `src/`, `Dockerfile` are unreachable | — | `scripts/test-exposure.js`, 44 checks, in CI |
| 3 | **High** | Login leaked account existence through response time | `authController.js:53` | Dummy bcrypt compare when the user is absent |
| 4 | **High** | CSV export allowed formula injection (`=`, `+`, `-`, `@`) | `public/js/admin.js:273` | Cells prefixed with a quote |
| 5 | **High** | `aria-hidden` on a container holding a link (focusable inside a hidden subtree) | `public/index.html:79` | Removed; duplicate live region dropped instead |
| 6 | **Medium** | Eyebrow label at 3.49:1 contrast, 11px | `public/css/layout.css:353` | `--gold-700` (#7a5f31) clears 4.5:1 |
| 7 | **Medium** | No readiness probe distinct from liveness | `src/app.js` | `GET /ready` checks database + schema |
| 8 | **Medium** | No robots.txt or sitemap.xml | — | Added, and asserted reachable |
| 9 | **Medium** | `X-Powered-By` and no Permissions-Policy | `src/app.js` | Disabled header; policy set |
| 10 | **Low** | Preflight would trip the rate limiter it measures | `scripts/demo-preflight.js` | Reads `ratelimit-remaining` instead |

---

## 2. Exposure test

`node scripts/test-exposure.js` — **44 passed, 0 failed** (fresh run).

Probes 36 paths — `.env`, `.env.local`, `.env.production`, `.env.example`, `.git/config`,
`.git/HEAD`, `.gitignore`, `package.json`, `package-lock.json`, `src/*`, `scripts/*`,
`Dockerfile`, `.dockerignore`, `AUDIT_REPORT.md`, `README.md`, `DEMO_SCRIPT.md`,
`db/schema.sql`, `db/rls.sql`, `migrations/*`, `node_modules/*`, `.github/workflows/ci.yml`,
`server.js`, `postman/*`, `docs/*`, `/uploads`, `/uploads/` — plus six traversal variants
(`/..%2f.env`, `/%2e%2e/.env`, `/uploads/../.env`, `/uploads/..%2f.env`,
`/%2e%2e%2f%2e%2e%2f.env`, `/....//.env`, `/static/../.env`).

**It judges the body, not the status.** Each response is scanned for `DATABASE_URL=`,
`JWT_SECRET=`, `SMTP_PASS=`, `postgres://`, `xkeysib-`, `BEGIN PRIVATE KEY`, `require(`,
`module.exports`, `refs/heads` and directory-listing text, so an SPA fallback returning 200
with the wrong body cannot pass.

It also asserts the pages that *must* work still do (`/index.html`, `/login.html`,
`/css/tokens.css`, `/js/api.js`, `/robots.txt`, `/sitemap.xml`) and that
`/api/v1/admin/mail-check` returns 401 without a token.

**Why this matters:** the static root is `public/` only (`app.js:44`), and the HTML 404
fallback sends `public/404.html`. Confirmed by reading the code, then proven by the probes.

---

## 3. Security headers — observed output

```
content-security-policy: default-src 'self';script-src 'self';style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob:;font-src 'self';connect-src 'self';object-src 'none';
  base-uri 'self';form-action 'self';frame-ancestors 'none'
x-powered-by: (absent)
x-content-type-options: nosniff
x-frame-options: SAMEORIGIN
referrer-policy: strict-origin-when-cross-origin
permissions-policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
strict-transport-security: (absent in test; set only when NODE_ENV=production)
```

`style-src` keeps `'unsafe-inline'` because the markup uses `style="…"` attributes in about
40 places. Tightening it means moving those to classes — a cosmetic refactor, not a security
blocker, since script injection is already blocked.

---

## 4. Test results — one fresh run

| Suite | Command | Assertions | Result | Engine / environment |
|---|---|---|---|---|
| Lint | `npm run lint` | 118 files | 0 problems, 0 warnings | Node 20, local |
| Build | `npm run build` | 34 assets | pass, 264 KB raw / 82 KB gzipped | Node 20, local |
| Exposure | `npm run test:exposure` | 44 | **44 passed** | Express + pg-mem, local |
| Smoke | `npm run test:smoke` | 18 | **18 passed** | Express, local |
| Database | `npm run test:db` | 41 | **41 passed** | **pg-mem only** — not real Postgres |
| API | `npm run test:api` | 89 | **89 passed** | Express + pg-mem, local |
| Browser | `npm run test:e2e` | 86 | **86 passed** | headless Chromium, local |
| Postman | `npm run test:postman` | 68 | **68 passed** | Newman + pg-mem, local |
| Dependencies | `npm audit --omit=dev` | — | **0 vulnerabilities** | local |

**Total: 346 assertions, 0 failures.**

**Engine disclosure.** Every automated suite runs against **pg-mem**, an in-memory Postgres
emulator — not a real server. That is a real limitation: pg-mem does not implement RLS,
advisory locks, or the exact planner, so `db/rls-hardening.sql` and the index review below
cannot be validated here. A CI job with a `postgres:16` service is the fix and is **not yet
in place**.

---

## 5. Accessibility and responsive — tested, with the tool named

`axe-core 4.14.1` runs inside `npm run test:e2e` against five public pages with the
`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` rule sets, failing on any serious or critical
violation.

- **Result: 0 serious, 0 critical** (`PASS no serious or critical axe violations on the public pages`).
- Two violations were found and fixed before that pass: `aria-hidden-focus` on the hero
  preview and `color-contrast` on the eyebrow label (3.49:1 → passes at 4.5:1).
- Horizontal overflow tested at **360, 768, 1280 and 375 px** — all pass.
- Not tested: keyboard-only traversal as an automated assertion, screen-reader output,
  touch-target size (44 px) — no automated check was written for these.

---

## 6. Database — what was reviewed and what was not

**Reviewed by reading `db/schema.sql` and querying pg-mem:**

- Primary keys on all 7 tables; `created_at` / `updated_at` present.
- Foreign keys with deliberate behaviour: `items.reporter → users` ON DELETE CASCADE;
  `claims.item → items` CASCADE; `claims.claimant → users` CASCADE;
  `notifications.user → users` CASCADE; `audit_logs.actor → users` **SET NULL** with the
  actor's name kept as text, so moderation history survives account deletion.
- Unique constraints: `lower(email)` on users, `(item, claimant)` on claims, `(item_id, user_id)`
  on flags, `token_hash` on both token tables.
- CHECK constraints on `status`, `type`, `role`, claim status.
- Indexes exist for `items(status, type)`, `claims(item)`, `claims(claimant)`,
  `notifications(user, read)`, `audit_logs(created_at)`.

**Not done, and why:**

- **RLS and grants were not applied.** `db/rls-hardening.sql` and its rollback are written and
  idempotent, but there is no Supabase instance reachable from this environment, and pg-mem
  does not implement RLS. **You must run it and the verification queries inside the file.**
- **`EXPLAIN` analysis was not run** — pg-mem's planner is not Postgres's, so any plan it
  printed would be misleading.
- **No advisory lock on concurrent boot.** Two instances starting together both run
  `db/schema.sql`; every statement is `IF NOT EXISTS`, so the worst case is a harmless retry,
  not corruption. Worth adding `pg_advisory_lock` before a paid multi-instance deploy.
- **No `schema_migrations` table.** The schema is declarative and idempotent rather than
  versioned. Fine at this size, but it means there is no record of what ran when.

---

## 7. Feature checklist — status after this phase

✅ tested · ⚠️ partial · ❌ missing · 🔒 pending manual

| Feature | Before | After |
|---|---|---|
| Email verification (token, expiry, resend, invalid) | ✅ | ✅ |
| Verification guard on every write route | ✅ | ✅ |
| Content-Security-Policy | ❌ | ✅ |
| Public-exposure regression test | ❌ | ✅ |
| Readiness endpoint | ❌ | ✅ |
| Login timing oracle | ❌ | ✅ |
| CSV formula injection | ❌ | ✅ |
| axe-core accessibility gate | ❌ | ✅ |
| Responsive 360 / 768 / 1280 | ⚠️ 375 only | ✅ |
| robots.txt, sitemap.xml | ❌ | ✅ |
| Pre-demo preflight | ❌ | ✅ |
| RLS hardening migration | ❌ | 🔒 written, not applied |
| Backup script | ❌ | ⚠️ dump path works, restore untested |
| Email notifications (claim, match, returned) | ❌ | ❌ |
| Pickup code for handover | ❌ | ❌ |
| Object storage for photos | ❌ | ❌ |
| Magic-byte upload validation | ❌ | ❌ |
| Refresh-token rotation | ❌ | ❌ |
| Account deletion / data export | ❌ | ❌ |
| Admin category management | ❌ | ❌ |
| About / Contact / Terms pages | ❌ | ❌ |
| CAPTCHA / honeypot | ❌ | ❌ |

**Not attempted in this phase:** the twelve backend features and ten frontend features in
Phase 5 that require new schema, new UI or a third-party service. Each is a feature build, not
a fix. Doing them properly — schema, validation, tests, UI — is several days of work, and
shipping them half-built would be worse than leaving them listed. They remain the honest gap
between this build and a production service.

---

## 8. Cleanup

| Item | Result |
|---|---|
| Comments | decorative banners reduced to their label in 21 files (previous phase); no commented-out code found |
| Console calls in server code | 0 (structured logger); browser code logs nothing about users |
| `debugger` / TODO / FIXME | 0 |
| Unused dependencies | 0 (`axe-core` added as a dev dependency and used) |
| Committed secrets | none found by the pattern scan in `npm run lint` |
| `.gitignore` / `.dockerignore` | correct; `build/`, `uploads/`, `.env*` excluded |
| Uncertain, **not deleted** | `docs/report/LOSTLY_Project_Report.docx` (29 KB, stale duplicate of the delivered report) |

---

## 9. Secrets and environment

`.env.example` lists every variable the code reads. Nothing was printed from a real `.env` in
this work. The app refuses to boot in production without a 32+ character `JWT_SECRET`.

Required: `DATABASE_URL`, `JWT_SECRET`, `NODE_ENV`, `APP_URL`, `CLIENT_ORIGIN`.
Optional: `SMTP_HOST`, `SMTP_PORT` (**2525**), `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`,
`REQUIRE_MODERATION`, `LISTING_TTL_DAYS`, `PG_POOL_MAX`, `PGSSL`, `AUTO_MIGRATE`, `PORT`.

---

## 10. Remaining risks

1. **RLS not applied** — until you run `db/rls-hardening.sql`, Supabase's Data API can read
   these tables with the anon key if it is enabled. Highest-value manual action.
2. **Tests run on an emulator** — no real-Postgres CI job.
3. **Photos are on the Render filesystem** and vanish on redeploy.
4. **No CSP report-uri** — violations are silent.
5. **`style-src 'unsafe-inline'`** — inline style attributes prevent tightening.
6. **No refresh-token rotation** — one 7-day token.
7. **No lockout after repeated failures** — rate limiting only.
8. **Uploads trust the MIME header** — magic-byte check not implemented.

---

## 11. Commands

```bash
git checkout hardening/2026-12-10
npm ci

npm test                     # lint, build, exposure, smoke, db, api, postman, e2e (346 assertions)
npm run test:exposure        # 44 exposure probes only
npm run demo:preflight       # run ten minutes before presenting
npm run seed:demo -- --reset # restore demo data (refuses NODE_ENV=production)
```

Against the deployed site:

```bash
BASE_URL=https://lostly-3r3f.onrender.com node scripts/test-exposure.js
BASE_URL=https://lostly-3r3f.onrender.com node scripts/demo-preflight.js
```

Apply the database hardening:

```bash
psql "$DATABASE_URL" -f db/rls-hardening.sql
psql "$DATABASE_URL" -c "select relname, relrowsecurity from pg_class where relnamespace='public'::regnamespace and relkind='r';"
psql "$DATABASE_URL" -c "select count(*) from information_schema.role_table_grants where table_schema='public' and grantee in ('anon','authenticated');"
# rollback if needed: psql "$DATABASE_URL" -f db/rls-hardening-rollback.sql
```

---

## 12. Only you can do these — in priority order

1. **Run `db/rls-hardening.sql`** against Supabase and paste the two verification queries back.
   This is the largest unclosed exposure.
2. **Rotate the DB password, the JWT secret and the Brevo SMTP key** if any of them has ever
   been pasted into chat, a screenshot or a log.
3. **Disable the Supabase Data API** in Project Settings → API if it is on and unused.
4. **Run Lighthouse** on the live URL (not run here) and record the four scores.
5. **Run ZAP**: `docker run -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t https://lostly-3r3f.onrender.com`
6. **Confirm Render deploys from `main`**, so this branch does not go live until you merge it.
7. **Add a real-Postgres CI job** so the database suite stops relying on pg-mem.
8. **Set up a `pg_dump` cron** and test one restore into a scratch database.
9. **Point an uptime monitor** at `/api/v1/health`.
10. **Decide on `docs/report/LOSTLY_Project_Report.docx`** — stale duplicate, left in place.
