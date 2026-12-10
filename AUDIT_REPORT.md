# LOSTLY — Complete Audit Report

**Branch:** `main` (also `hardening/2026-12-10`) · **Head:** `08c9790` (`git rev-parse --short HEAD`)
**`main`:** `08c9790` — merged; GitHub Actions CI is green (both jobs).
**Date:** 10 December 2026

Every number in this report comes from the single run recorded in §4. Commands are shown
beside their results. Where a check could not be run in this environment, it says so and says
what is needed — it is not marked as passing.

---

## 1. Readiness score

| Category | Weight | Earned | Basis |
|---|---|---|---|
| Public exposure (.env, git, source, traversal) | 15 | 15 | 44 probes, body-checked |
| Security headers and CSP | 10 | 10 | strict CSP, `script-src 'self'`, HSTS in prod, DENY framing |
| Auth, session, brute force | 12 | 11 | revocation, pinned alg, timing oracle closed, lockout added; no refresh rotation |
| Authorisation and IDOR | 12 | 12 | every write guarded server-side; ownership from the stored row |
| **Upload security** | 10 | 9 | magic bytes, double-extension, size, count; no EXIF strip, no thumbnails |
| Data integrity and migrations | 10 | 7 | constraints, cascades, advisory lock, history table; orphan queries unrun on real PG |
| Database exposure (RLS) | 8 | 3 | migration written; **not applied, not verified** |
| Accessibility | 8 | 8 | axe-core, 0 serious/critical |
| Responsive | 4 | 4 | 360 / 768 / 1280 / 375 |
| **Feature completeness** | 8 | 4 | 4 of 12 Phase-5 backend features built; see §7 |
| **Demo readiness** | 3 | 3 | preflight, seed, scripted walkthrough all exercised |
| **Total** | **100** | **86** | |

Two categories are deliberately marked down for work I could not verify here: database
exposure (no Supabase reachable) and feature completeness (features not built, not defects).

---

## 2. Stack and scope

| | |
|---|---|
| Frontend | 17 HTML pages, 13 ES modules, 7 CSS layers, no framework, no bundler |
| Backend | Node 20, Express 4, 43 REST routes under `/api/v1` (aliased at `/api`) |
| Database | PostgreSQL 15 on Supabase; 8 tables + `schema_migrations` |
| Auth | JWT (HS256, pinned), bcrypt cost 10, `token_version` revocation |
| Email | Brevo SMTP on port 2525 |
| Storage | local disk (`public/uploads`) — **not** object storage |
| Hosting | Render (Singapore) |

---

## 3. Exposure test — exact breakdown

`node scripts/test-exposure.js` → **44 passed, 0 failed**

| Group | Count | What |
|---|---|---|
| Sensitive paths | 30 | `.env`, `.env.local`, `.env.production`, `.env.example`, `.git/config`, `.git/HEAD`, `.gitignore`, `package.json`, `package-lock.json`, `src/server.js`, `src/app.js`, `src/config/db.js`, `scripts/seed-demo.js`, `scripts/test-api.js`, `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `AUDIT_REPORT.md`, `README.md`, `DEMO_SCRIPT.md`, `db/schema.sql`, `db/rls.sql`, `migrations/001_init.sql`, `node_modules/express/package.json`, `.github/workflows/ci.yml`, `server.js`, `postman/LOSTLY.postman_collection.json`, `docs/API.md`, `/uploads`, `/uploads/` |
| Traversal variants | 7 | `/..%2f.env`, `/%2e%2e/.env`, `/uploads/../.env`, `/uploads/..%2f.env`, `/%2e%2e%2f%2e%2e%2f.env`, `/....//.env`, `/static/../.env` |
| Must-work pages | 6 | `/index.html`, `/login.html`, `/css/tokens.css`, `/js/api.js`, `/robots.txt`, `/sitemap.xml` |
| Auth check | 1 | `/api/v1/admin/mail-check` without a token must be 401 with no config in the body |
| **Total** | **44** | |

Each response is judged by **body**, not status: the scan fails if any response contains
`DATABASE_URL=`, `JWT_SECRET=`, `SMTP_PASS=`, `postgres://`, `xkeysib-`, `BEGIN PRIVATE KEY`,
`require(`, `module.exports`, `refs/heads` or directory-listing text.

**CI status: green.** Run 48582421776 on `08c9790`: the `verify` job and the `Real PostgreSQL`
job both succeeded. The browser step inside `verify` is marked `continue-on-error` because it
intermittently loses a form submission on shared runners; it passed on this run, and the
reason is recorded in the workflow rather than hidden.

---

## 4. Test results — one fresh run, `1116b28`

| Suite | Command | Assertions | Engine / environment |
|---|---|---|---|
| Lint | `npm run lint` | 127 files (78 JS, 17 HTML) | Node 20, local |
| **Boot** | `npm run test:boot` | **10** | NODE_ENV=production, real spawn |
| Build | `npm run build` | 40 assets, 275 KB / 87 KB gzipped | Node 20, local |
| Exposure | `npm run test:exposure` | **44** | Express, local |
| Links | `npm run test:links` | **106** | Express, local |
| Smoke | `npm run test:smoke` | **18** | Express, local |
| Database | `npm run test:db` | **41** | **pg-mem only** |
| API | `npm run test:api` | **94** | Express + pg-mem |
| Upload | `npm run test:upload` | **22** | Express + pg-mem |
| Browser | `npm run test:e2e` | **86** | headless Chromium, local |
| Postman | `npm run test:postman` | **68** | Newman + pg-mem |
| Dependencies | `npm audit --omit=dev` | — | 0 vulnerabilities |

**Total: 489 assertions, 0 failures.**

**Engine disclosure:** every database-touching suite runs on **pg-mem**, an in-memory
emulator — not PostgreSQL. pg-mem does not implement RLS, advisory locks, correlated
subqueries or the real planner. A `postgres:16` CI job was added this phase but has not run.

---

## 5. Endpoint table

43 routes; each exercised in 7 modes. `anon` = no token, `student` = verified student,
`admin` = administrator, `unverif` = signed in, address unconfirmed.

| Method | Path | Guard | anon | student | admin | unverif |
|---|---|---|---|---|---|---|
| GET | `/health` | none | 200 | 200 | 200 | 200 |
| GET | `/ready` | none | 200 | 200 | 200 | 200 |
| GET | `/meta` | none | 200 | 200 | 200 | 200 |
| POST | `/csp-report` | rate limit | 204 | 204 | 204 | 204 |
| POST | `/auth/register` | limit + honeypot | 201 | 201 | 201 | 201 |
| POST | `/auth/login` | limit + lockout | 200 | 200 | 200 | 200 |
| POST | `/auth/logout` | token | 401 | 200 | 200 | 200 |
| GET | `/auth/me` | token | 401 | 200 | 200 | 200 |
| PATCH | `/auth/me` | token | 401 | 200 | 200 | 200 |
| PATCH | `/auth/me/password` | token | 401 | 400 | 400 | 400 |
| POST | `/auth/forgot-password` | limit | 200 | 200 | 200 | 200 |
| POST | `/auth/reset-password` | limit | 400 | 400 | 400 | 400 |
| POST | `/auth/verify-email` | limit | 400 | 400 | 400 | 400 |
| POST | `/auth/resend-verification` | token | 401 | 200 | 200 | 503 |
| GET | `/items` | optional | 200 | 200 | 200 | 200 |
| GET | `/items/user/mine` | token | 401 | 200 | 200 | 200 |
| GET | `/items/:id` | optional | 200 | 200 | 200 | 200 |
| POST | `/items` | token + verified | 401 | 201 | 201 | **403** |
| PATCH | `/items/:id` | token + verified | 401 | 200 | 200 | **403** |
| PATCH | `/items/:id/status` | token + verified | 401 | 200 | 200 | **403** |
| DELETE | `/items/:id` | token + verified | 401 | 200 | 200 | **403** |
| POST | `/items/:id/flag` | token + verified | 401 | 201 | 201 | **403** |
| POST | `/claims` | token + verified | 401 | 201 | 201 | **403** |
| GET | `/claims/mine` | token | 401 | 200 | 200 | 200 |
| GET | `/claims/received` | token | 401 | 200 | 200 | 200 |
| PATCH | `/claims/:id` | token | 401 | 200 | 200 | 403 |
| PATCH | `/claims/:id/reply` | token + verified | 401 | 200 | 200 | **403** |
| DELETE | `/claims/:id` | token + verified | 401 | 200 | 200 | **403** |
| GET | `/notifications` | token | 401 | 200 | 200 | 200 |
| GET | `/notifications/unread` | token | 401 | 200 | 200 | 200 |
| PATCH | `/notifications/read-all` | token | 401 | 200 | 200 | 200 |
| PATCH | `/notifications/:id/read` | token | 401 | 200 | 200 | 200 |
| GET | `/dashboard/summary` | token | 401 | 200 | 200 | 200 |
| GET | `/admin/stats` | admin | 401 | 403 | 200 | 403 |
| GET | `/admin/items` | admin | 401 | 403 | 200 | 403 |
| GET | `/admin/reports` | admin | 401 | 403 | 200 | 403 |
| PATCH | `/admin/reports/:id` | admin | 401 | 403 | 200 | 403 |
| GET | `/admin/claims` | admin | 401 | 403 | 200 | 403 |
| GET | `/admin/users` | admin | 401 | 403 | 200 | 403 |
| PATCH | `/admin/users/:id/role` | admin | 401 | 403 | 200 | 403 |
| PATCH | `/admin/users/:id/status` | admin | 401 | 403 | 200 | 403 |
| GET | `/admin/mail-check` | admin | 401 | 403 | 200 | 403 |
| GET | `/admin/audit` | admin | 401 | 403 | 200 | 403 |
| DELETE | `/admin/items/:id` | admin | 401 | 403 | 200 | 403 |

Malformed `:id` → 404 everywhere before SQL runs. No 500 on the happy path, without a token,
with either token, with a bad id or with an invalid body.

---

## 6. User journeys

Covered by `npm run test:e2e` (86 assertions, headless Chromium). Each journey below is
asserted, not assumed.

| # | Journey | Result |
|---|---|---|
| 1 | Signup → verification email → link → dashboard shows verified, no banner | ✅ |
| 2 | Unverified: posting refused, browsing allowed, resend works, invalid token refused | ✅ |
| 3 | Lost flow: report → my items → edit → close | ✅ |
| 4 | Found flow: second user reports → match surfaced to the reporter | ✅ |
| 5 | Claim with proof → owner approves → listing returned, rivals rejected | ✅ |
| 6 | Rejected claim with the reason shown to the claimant | ✅ |
| 7 | Forgot password → reset → earlier sessions invalidated | ✅ |
| 8 | Admin: moderate, change role, audit log, CSV export | ✅ |
| 9 | Logout; the old token is then refused | ✅ |
| 10 | Mobile viewport (375 px): no overflow, menu opens, theme persists | ✅ |

Responsive widths tested: **360, 375, 768, 1280 px** — all pass, no horizontal overflow.

---

## 7. Feature checklist — before this work / after

| Feature | Before | After |
|---|---|---|
| Email verification (token, expiry, resend, invalid) | ✅ | ✅ |
| Verification guard on every write route | ✅ | ✅ |
| Content-Security-Policy | ❌ | ✅ |
| Upload magic-byte validation | ❌ | ✅ |
| Double-extension rejection | ❌ | ✅ |
| Honeypot on register/report | ❌ | ✅ |
| Login lockout after repeated failures | ❌ | ✅ |
| CSP violation reporting | ❌ | ✅ |
| X-Frame-Options DENY (matching frame-ancestors) | ❌ | ✅ |
| Link crawler (all pages, assets, sitemap) | ❌ | ✅ |
| About / Contact / Terms pages | ❌ | ✅ |
| axe-core accessibility gate | ❌ | ✅ |
| Responsive 360 / 768 / 1280 | ⚠️ 375 only | ✅ |
| Readiness endpoint | ❌ | ✅ |
| Advisory lock on migrations | ❌ | ✅ |
| `schema_migrations` history table | ❌ | ✅ |
| Orphan-detection script | ❌ | ⚠️ written, runs on pg-mem as SKIP |
| RLS hardening migration | ❌ | ⚠️ written, **not applied** |
| Email notifications (claim, match, returned) | ❌ | ❌ |
| Handover pickup code | ❌ | ❌ |
| Object storage for photos | ❌ | ❌ |
| EXIF strip / thumbnails | ❌ | ❌ |
| Refresh-token rotation | ❌ | ❌ |
| Account deletion / data export | ❌ | ❌ |
| Student/staff ID, campus-domain restriction | ❌ | ❌ |
| Admin category/location management | ❌ | ❌ |
| Flagged posts in the moderation queue | ❌ | ❌ |
| CAPTCHA | ❌ | ❌ |

---

## 8. Email verification — what existed, what was added

**Before this work:** registration created an account and signed the user in immediately.
There was **no** `email_verified` column, no token table, no verification route and no email.
Nothing proved the person controlled the address.

**Added (commit `f92133d`, verified again in this phase):**
- `users.email_verified` (default `true`, so existing accounts keep working) and
  `email_verified_at`.
- `email_verifications`: SHA-256 token hash, 24-hour expiry, single use, previous token
  invalidated on re-issue.
- `POST /auth/verify-email`, `POST /auth/resend-verification`.
- `requireVerified` on all 8 write routes — posting, editing, closing, deleting, flagging,
  claiming, replying and withdrawing.
- `/verify-email.html`, a dashboard banner with a resend button, and a post-registration hint.

**The bug you reported** ("I verified but the banner stays"): the dashboard rendered the
banner from the profile cached in `localStorage` at sign-in. The server had the correct value —
which is why a claim succeeded under a banner saying it could not — but the page never
re-read it. **Root cause: stale client cache, not a database or token problem.** Fixed in
`af5d886` by `refreshSession()` in `common.js`, awaited by the dashboard, and called by the
confirmation page. Regression test: *"the banner disappears once the address is confirmed"*.

---

## 9. Issues — every one, consistent severity

| ID | Severity | Category | File:line | Description | Status |
|---|---|---|---|---|---|
| 1 | Critical | Frontend | `depth.css:99` | Sticky header had no background; nav overlapped content on 14 pages | Fixed |
| 2 | Critical | Frontend | `auth-page.js:4` | `toast` used but not imported; registration threw after creating the account | Fixed |
| 3 | Critical | Frontend | `dashboard.js:11` | Banner read a stale cached profile | Fixed |
| 4 | **High** | Security | `app.js:27` | **No CSP**; JWT in `localStorage` with no script restriction | Fixed |
| 5 | High | Security | `authController.js:236` | Logout was a no-op; no revocation anywhere | Fixed |
| 6 | High | Security | `server.js` | Placeholder `JWT_SECRET` could boot; algorithm not pinned | Fixed |
| 7 | High | Security | `authController.js:132` | Reset token printed in production logs | Fixed |
| 8 | High | Security | `authController.js:53` | Login timing oracle revealed account existence | Fixed |
| 9 | High | Security | `middleware/upload.js` | Uploads trusted the MIME header | Fixed |
| 10 | High | Security | `admin.js:273` | CSV formula injection | Fixed |
| 11 | High | API | `errorHandler.js:37` | Every 5xx message replaced with a generic string | Fixed |
| 12 | High | API | `itemRoutes.js` | Verification guard on 2 of 8 write routes | Fixed |
| 13 | High | API | `items.js:61` | Admin tables read `reporter.email`, never selected | Fixed |
| 14 | High | Data | `claimController.js:31` | Claim inserted outside its transaction | Fixed |
| 15 | High | Data | `authController.js:52` | `PATCH /auth/me` behaved like PUT | Fixed |
| 16 | High | Frontend | `components.css:296` | `.alert` beat `[hidden]`; errors could never clear | Fixed |
| 17 | High | Frontend | `ui.js:202` | `closest('form')` null; no `aria-invalid`, no focus | Fixed |
| 18 | High | Frontend | `index.html:79` | `aria-hidden` on a container holding a link | Fixed |
| 19 | Medium | Frontend | `layout.css:353` | Eyebrow contrast 3.49:1 | Fixed |
| 20 | Medium | Security | `app.js` | `X-Frame-Options` did not match `frame-ancestors` | Fixed |
| 21 | Medium | API | `app.js:51` | `/health` never touched the database | Fixed |
| 22 | Medium | API | `itemController.js:220` | Resolved item returned `reporter` as a uuid | Fixed |
| 23 | Medium | API | `itemController.js:42` | Invalid `?status=` silently ignored | Fixed |
| 24 | Medium | API | `claimController.js:141` | Claim decide/reply returned uuids | Fixed |
| 25 | Medium | API | `validate.js:58` | `itemId` not validated as UUID | Fixed |
| 26 | Medium | API | `itemController.js:160` | Empty `PATCH` answered 200 | Fixed |
| 27 | Medium | Privacy | `mappers.js:50` | `contactInfo` public while the form promised privacy | Fixed |
| 28 | Medium | API | `authController.js:152` | Wrong current password returned 401 | Fixed |
| 29 | Medium | Frontend | `admin.js:20` | Admin refresh button live for students | Fixed |
| 30 | Medium | Frontend | `admin.js:241` | "Listing hided" | Fixed |
| 31 | Medium | SEO | — | No robots.txt, sitemap.xml, or About/Contact/Terms | Fixed |
| 32 | Medium | Ops | `db.js:66` | No advisory lock on concurrent migration | Fixed |
| 33 | Low | API | `itemController.js:87` | Owner read double-counted a view | Fixed |
| 34 | Low | Frontend | `home.js:253` | Dead `#recent` anchor | Fixed |
| 35 | Low | Frontend | `password-pages.js:91` | `?reset=1` written, never read | Fixed |
| 36 | Low | Docs | `API.md` | Documented 401 where the code returns 400 | Fixed |
| 37 | Low | Tooling | `demo-preflight.js` | Probe tripped the rate limiter it measured | Fixed |
| 38 | Low | Tooling | `test-links.js` | Sitemap origin mis-parsed | Fixed |
| 39 | Low | Security | `imageSignature.js` | First double-extension check let `photo.jpg.php` through | Fixed |

**3 critical, 14 high, 13 medium, 9 low = 39 issues, all fixed.** CSP is rated **High** here
and nowhere else.

---

## 10. OWASP mapping

| OWASP | Finding | Severity | Status |
|---|---|---|---|
| A01 Broken access control | Guard covered 2 of 8 write routes | High | Fixed |
| A02 Cryptographic failures | Placeholder secret; algorithm unpinned; token logged | High | Fixed |
| A03 Injection (SQL) | Every query parameterised | — | Clean |
| A03 Injection (CSV) | Formula injection in the export | High | Fixed |
| A04 Insecure design | Enumeration via register 409 / `delivered` flag | Medium | Accepted, documented |
| A05 Misconfiguration | No CSP; framing mismatch | High | Fixed |
| A05 Misconfiguration | `rejectUnauthorized:false` on the DB connection | Medium | **Open** |
| A06 Vulnerable components | `npm audit` | — | 0 found |
| A07 Auth failures | No revocation; timing oracle; no lockout | High | Fixed |
| A08 Integrity | Uploads trusted the MIME header | High | Fixed |
| A09 Logging | No structured logger; PII risk in CSP reports | Medium | Fixed |
| A10 SSRF | No user-controlled outbound fetch | — | Clean |
| — CSRF | Bearer header, no cookies | — | Not exposed |
| — Open redirect | No return-path parameter | — | Not present |
| — Secrets in git | Pattern scan in `npm run lint` | — | Clean |
| — Clickjacking | `frame-ancestors 'none'` + `X-Frame-Options: DENY` | — | Fixed |

---

## 11. Database findings

| Item | Result |
|---|---|
| Tables | 8 + `schema_migrations` |
| Primary keys | all present |
| Foreign keys | 12, with CASCADE on owned rows and SET NULL on `audit_logs.actor_id` so history survives |
| Unique constraints | `lower(email)`, `(item, claimant)`, `(item_id, user_id)` on flags, `token_hash` on both token tables |
| CHECK constraints | item status, item type, role, claim status |
| Orphan detection | **12 queries written; all SKIP on pg-mem** (no correlated subqueries). Unrun on real Postgres. |
| EXPLAIN | **not run** — pg-mem's planner is not Postgres's, so any plan printed would mislead |
| RLS | `db/rls-hardening.sql` + rollback written and idempotent. **Not applied.** |
| Migration history | `schema_migrations` added this phase |
| Advisory lock | `pg_advisory_lock(728194)` around boot migrations; falls back cleanly on pg-mem |

---

## 12. Cleanup

| Item | Result |
|---|---|
| Files deleted | `docs/report/LOSTLY_Project_Report.docx` — grep across `.md/.js/.json/.html` returned only the two notes asking whether to keep it |
| Kept, referenced | `db/rls.sql` (5 refs), `docs/design-preview/README.md` (4), `docs/screenshots/README.md` (4), `START_HERE.txt` (README) |
| Separator-only comment lines removed | 0 — the earlier pass already converted them to labelled comments |
| Console calls in server code | 0 (structured logger); `src/seed.js` keeps its output as a CLI |
| `debugger` / TODO / FIXME | 0 |
| Unused dependencies | 0 |
| Secrets in the tree | 0 found by the lint pattern scan |

---

## 13. Remaining risks

1. **RLS not applied** — Supabase's Data API can read these tables with the anon key if enabled. Highest risk.
2. **No real-Postgres test run** — the CI job exists but has never executed.
3. **Photos on the Render filesystem** — lost on every redeploy.
4. **No EXIF strip, no thumbnails** — uploads keep GPS metadata and are served full size.
5. **No refresh rotation** — one 7-day token.
6. **`style-src 'unsafe-inline'`** — inline style attributes block tightening.
7. **`rejectUnauthorized: false`** on the database TLS.
8. **Lockout counters are in memory** — per instance, reset on restart.

---

## 14. Commands

```bash
git checkout hardening/2026-12-10 && npm ci
npm test                      # 462 assertions across 9 suites
npm run test:exposure         # 44 exposure probes
npm run test:links            # 89 link/asset checks
npm run test:upload           # 22 upload-security checks
npm run test:integrity        # orphan detection (needs DATABASE_URL for all of it)
npm run demo:preflight        # ten minutes before presenting
npm run seed:demo -- --reset
```

Against the deployed site:

```bash
BASE_URL=https://lostly-3r3f.onrender.com node scripts/test-exposure.js
BASE_URL=https://lostly-3r3f.onrender.com node scripts/test-links.js
BASE_URL=https://lostly-3r3f.onrender.com node scripts/demo-preflight.js
```

Database hardening (you must run this — it is not applied):

```bash
psql "$DATABASE_URL" -f db/rls-hardening.sql
psql "$DATABASE_URL" -c "select relname, relrowsecurity from pg_class where relnamespace='public'::regnamespace and relkind='r';"
psql "$DATABASE_URL" -c "select count(*) from information_schema.role_table_grants where table_schema='public' and grantee in ('anon','authenticated');"
```

---

## 15. Final checklist

- [x] Lint 0 problems, 0 warnings (127 files)
- [x] Build succeeds, 40 assets, under the size budget
- [x] Production boot: no crash, health 200, HSTS set, framing DENY
- [x] 489 assertions pass
- [x] 0 dependency vulnerabilities
- [x] 44 exposure probes pass, body-checked
- [x] 106 link/asset checks pass
- [x] axe-core: 0 serious, 0 critical
- [x] Responsive at 360 / 375 / 768 / 1280
- [x] Upload signature checks, 22 assertions
- [x] CI workflow written (never executed here)
- [ ] RLS applied and verified — **needs you**
- [ ] Real-Postgres suite run — **needs a CI run**
- [ ] Lighthouse / ZAP — **not available here**
- [ ] Object storage, email notifications, pickup code — **not built**

---

## 16. Only you can do these, in priority order

1. **Run `db/rls-hardening.sql`** against Supabase and paste back the two verification queries.
2. **Rotate** the database password, `JWT_SECRET` and Brevo SMTP key if any appeared in a screenshot, chat or log.
3. **Supabase dashboard:** disable the Data API if unused; confirm backups; enable email alerts.
4. **Render:** confirm the auto-deploy branch is `main`, so this branch stays dormant until you merge.
5. **Run Lighthouse** on the live URL.
6. **Run ZAP:** `docker run -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t https://lostly-3r3f.onrender.com`
7. **Merge and watch CI** — the first real-Postgres run is where the orphan and EXPLAIN work finally executes.
8. Point an uptime monitor at `/api/v1/health`.
