# LOSTLY — Audit, Test and Deployment Report

**Date:** 10 December 2026
**Commit audited:** `bab2f56` → fixes in this branch (`audit/2026-12-10`)
**Live instance:** https://lostly-3r3f.onrender.com

---

## a. Executive summary

| | |
|---|---|
| Stack | Node 20 + Express 4 · PostgreSQL 15 (Supabase) · vanilla HTML/CSS/ES modules · JWT auth · bcrypt · multer · nodemailer (Brevo SMTP) · Render |
| Files reviewed | 218 (109 source and config, 14 pages, 7 stylesheets, 12 modules, 15 scripts) |
| Endpoints | **42** distinct routes, each exercised in 7 modes (≈300 live requests) |
| Assertions before this audit | 285 |
| Assertions after | **298** |
| Failures before | 0 in the four suites, **but 2 critical front-end defects were invisible to them** |
| Failures after | 0 |
| Lint | 0 problems, 0 warnings (109 files) |
| Dependency audit | **0 vulnerabilities** (`npm audit --omit=dev`) |
| Build | 34 assets, 264 KB raw / **82 KB gzipped** |
| **Readiness score** | **86 / 100** |

**Why not higher:** three features that a production lost-and-found service would carry are
absent by design rather than by defect — email notifications beyond verification and reset,
a handover pickup code, and object storage for photographs. They are listed in §k.

**What was actually wrong.** The four automated suites were green while the site had a
transparent header on all 14 pages, a registration flow that threw an uncaught
`ReferenceError`, an error panel that could never be hidden, and a session that could not be
revoked. That is the headline finding of this audit: **a green suite proves what it tests and
nothing else.** Two of the three defects above were found only by reading the code against
the rendered page; the third was found by a sub-agent that traced the email path.

---

## b. Feature checklist

Legend: ✅ present and tested · ⚠️ partial · ❌ missing

### A. Accounts and identity

| Feature | Status | Evidence |
|---|---|---|
| Registration (email, password, name, department) | ✅ | `test-api` register suite; duplicate → 409; case-insensitive email via `lower($3)` |
| Student/staff ID field | ❌ | Not modelled; `department` stands in. Would need a column and a uniqueness rule |
| Campus email domain restriction | ❌ | Any domain accepted. A one-line validator if the college wants it |
| Email verification (token, expiry, resend, invalid token) | ✅ **added this audit** | `POST /auth/verify-email`, 24 h single-use token, hashed at rest; 5 API + 4 browser assertions |
| Login / logout | ✅ | Logout now bumps `token_version` — a copied token dies with the session |
| Token refresh / "remember me" | ❌ | One 7-day token. Rotation is the next step |
| Forgot + reset password (single-use, expiring) | ✅ | 30 min, SHA-256 at rest, atomic consume, sessions revoked |
| Change password, edit profile | ✅ | PATCH semantics fixed this audit (a name edit no longer blanks the phone) |
| Delete account | ⚠️ | Admin can suspend; a user-facing delete is absent (GDPR-style erasure path missing) |
| Roles: student, admin | ✅ | Server-side only; `role` is never read from a request body |
| Role: staff / security desk | ❌ | Two roles today |

### B. Lost and found items

| Feature | Status | Evidence |
|---|---|---|
| Report lost item | ✅ | title, category, description, date, location, photo, private detail, contact preference |
| Report found item | ✅ | same fields; "where it is kept" is the location field |
| Reward field | ❌ | Not modelled |
| Edit / delete / close own post | ✅ | ownership checked against the stored row |
| Status flow | ✅ | pending → active → claim_requested → resolved, plus rejected and expired |
| Image upload with type/size limits | ✅ | MIME allow-list, 2 MB, one image |
| Thumbnails | ❌ | The original is served at card size |
| Search, filter, sort, pagination | ✅ | keyword, category, location, type, status, date range, 5 sorts, paged |
| Auto-suggested matches | ✅ | scored on category, location and word overlap at creation |
| Duplicate-post prevention | ⚠️ | Match scoring warns; it does not block |

### C. Claims and handover

| Feature | Status | Evidence |
|---|---|---|
| Claim with proof | ✅ | message + private proof, 10–800 characters |
| Owner reviews / approves / rejects with reason | ✅ | one transaction; rivals rejected in the same commit |
| Prevent own-post, double, closed claims | ✅ | 400 / 409 / 400, all server-side |
| Handover confirmation + returned timestamp | ⚠️ | Approval sets `resolved_at`; no pickup code |
| Claim history + audit trail | ✅ | `audit_logs` records actor, action, entity, reason, time |

### D. Communication and notifications

| Feature | Status | Evidence |
|---|---|---|
| Email: verification, password reset | ✅ | Brevo, port 2525, verified at boot |
| Email: claim received / decided / match found | ❌ | In-app only |
| In-app notifications, read/unread | ✅ | 4 endpoints, unread count in the header |
| Contact without exposing email/phone | ✅ | `contactInfo` and `phone` are private; proof is owner-and-admin only |
| Report / flag a post | ✅ | one flag per student per listing, 409 on repeat |

### E. Admin panel

| Feature | Status |
|---|---|
| Dashboard stats, charts, recovery rate | ✅ |
| Manage users (suspend, role) | ✅ |
| Moderate posts with a mandatory reason | ✅ |
| Review claims, audit log, CSV export | ✅ |
| Category / location management | ❌ — fixed lists in code |
| Moderation queue includes flagged posts | ❌ — flags appear only as a count column |

### F. Platform basics

| Feature | Status |
|---|---|
| Landing, Help/FAQ, Privacy | ✅ |
| About, Contact, Terms pages | ❌ |
| 404 and error pages, loading / empty / error states | ✅ |
| Responsive (360 / 768 / 1280) | ✅ tested at 375 px in the browser suite |
| Accessibility basics | ✅ labels, focus, live regions — see §i for the two fixes |
| SEO meta, favicon, social preview | ✅ titles and descriptions unique per page |
| Health check | ✅ now checks the database and returns 503 when it is down |

---

## c. Endpoint table

42 routes, all executed against an in-memory Postgres. `anon` = no token, `student` = valid
student token, `admin` = admin token, `unverif` = signed in but unconfirmed.

| # | Method | Path | Auth / role | anon | student | admin | unverif | Result |
|---|---|---|---|---|---|---|---|---|
| 1 | GET | `/health` | none | 200 | 200 | 200 | 200 | ✅ |
| 2 | GET | `/meta` | none | 200 | 200 | 200 | 200 | ✅ |
| 3 | POST | `/auth/register` | rate limit | 201 | 201 | 201 | 201 | ✅ |
| 4 | POST | `/auth/login` | rate limit | 200 | 200 | 200 | 200 | ✅ |
| 5 | POST | `/auth/logout` | token | 401 | 200 | 200 | 200 | ✅ |
| 6 | GET | `/auth/me` | token | 401 | 200 | 200 | 200 | ✅ |
| 7 | PATCH | `/auth/me` | token | 401 | 200 | 200 | 200 | ✅ |
| 8 | PATCH | `/auth/me/password` | token | 401 | 400 | 400 | 400 | ✅ |
| 9 | POST | `/auth/forgot-password` | rate limit | 200 | 200 | 200 | 200 | ✅ |
| 10 | POST | `/auth/reset-password` | rate limit | 400 | 400 | 400 | 400 | ✅ |
| 11 | POST | `/auth/verify-email` | rate limit | 400 | 400 | 400 | 400 | ✅ |
| 12 | POST | `/auth/resend-verification` | token | 401 | 200 | 200 | 503 | ✅ |
| 13 | GET | `/items` | optional | 200 | 200 | 200 | 200 | ✅ |
| 14 | GET | `/items/user/mine` | token | 401 | 200 | 200 | 200 | ✅ |
| 15 | GET | `/items/:id` | optional | 200 | 200 | 200 | 200 | ✅ |
| 16 | POST | `/items` | token + verified | 401 | 201 | 201 | **403** | ✅ |
| 17 | PATCH | `/items/:id` | token + verified | 401 | 200 | 200 | **403** | ✅ |
| 18 | PATCH | `/items/:id/status` | token + verified | 401 | 200 | 200 | **403** | ✅ |
| 19 | DELETE | `/items/:id` | token + verified | 401 | 200 | 200 | **403** | ✅ |
| 20 | POST | `/items/:id/flag` | token + verified | 401 | 201 | 201 | **403** | ✅ |
| 21 | POST | `/claims` | token + verified | 401 | 201 | 201 | **403** | ✅ |
| 22 | GET | `/claims/mine` | token | 401 | 200 | 200 | 200 | ✅ |
| 23 | GET | `/claims/received` | token | 401 | 200 | 200 | 200 | ✅ |
| 24 | PATCH | `/claims/:id` | token | 401 | 200 | 200 | 403 | ✅ |
| 25 | PATCH | `/claims/:id/reply` | token + verified | 401 | 200 | 200 | **403** | ✅ |
| 26 | DELETE | `/claims/:id` | token + verified | 401 | 200 | 200 | **403** | ✅ |
| 27 | GET | `/notifications` | token | 401 | 200 | 200 | 200 | ✅ |
| 28 | GET | `/notifications/unread` | token | 401 | 200 | 200 | 200 | ✅ |
| 29 | PATCH | `/notifications/read-all` | token | 401 | 200 | 200 | 200 | ✅ |
| 30 | PATCH | `/notifications/:id/read` | token | 401 | 200 | 200 | 200 | ✅ |
| 31 | GET | `/dashboard/summary` | token | 401 | 200 | 200 | 200 | ✅ |
| 32–42 | — | `/admin/*` (11 routes) | token + admin | 401 | 403 | 200 | 403 | ✅ |

**No endpoint returned 500** on the happy path, without a token, with either token, with a
malformed id, or with an invalid body. Every malformed `:id` is a 404 from `validateParamId`
before SQL runs. Rate limiting verified: 36 logins from one IP → 30 × 401, then 6 × 429.

Error shape is uniform: `{success:false, error:{code,message,details?}, message, requestId}`.
No stack trace, SQL text or file path reaches a client; a 5xx is masked unless it is a
deliberate operational error.

---

## d. User journeys

Driven in headless Chromium by `scripts/test-e2e.js` — **82 assertions**, failing on any
console error or failed request.

| Journey | Result |
|---|---|
| 1. New student: signup → verification email → link → dashboard shows verified, no banner | ✅ |
| 2. Unverified user: blocked from posting, can browse, resend works, invalid token refused | ✅ |
| 3. Lost flow: report → appears in my items → edit → close | ✅ |
| 4. Found flow: second user reports → match returned to the reporter | ✅ |
| 5. Claim flow: submit with proof → owner approves → listing returned, rivals rejected | ✅ |
| 6. Rejected claim with a reason shown to the claimant | ✅ |
| 7. Forgot password → reset → old sessions invalidated | ✅ |
| 8. Admin: moderate, change a role, read the audit log, export CSV | ✅ |
| 9. Logout; the old token is refused afterwards | ✅ |
| 10. Mobile viewport (375 px): no horizontal overflow, menu opens, dark theme persists | ✅ |

---

## e. The "still says verify your email" bug

**Root cause.** The dashboard drew its banner from the profile cached in `localStorage` at
sign-in. Confirming the address updated the row in Postgres, so the server correctly allowed
posting and claiming — which is why a claim succeeded under a banner saying it could not — but
the page never re-read the profile, so the banner stayed.

This was **not** a database problem: the flag was written, the token was consumed, `/auth/me`
returned `emailVerified: true`. It was a stale client cache.

**Fix** (`public/js/common.js`, `public/js/dashboard.js`, `public/js/verify-email.js`):

```js
export async function refreshSession() {
  if (!isLoggedIn()) return getUser();
  try {
    const data = await api('/api/v1/auth/me');
    if (data && data.user) { saveSession(getToken(), data.user); return data.user; }
  } catch { /* offline or expired: keep the cached copy */ }
  return getUser();
}
```

The dashboard now awaits `refreshSession()` before rendering, and the confirmation page
refreshes after success, so returning to the dashboard is correct without signing in again.

**Regression test:** *"the banner disappears once the address is confirmed"* — it registers a
user, confirms through the real endpoint, reloads the dashboard and asserts the resend button
is gone. It fails on the old code.

Also verified as part of this audit: the token is single-use and invalidated on use, the link
uses the public host (never `localhost`), and `/auth/me` reads the row rather than a claim.

---

## f. Issues found and fixed

| ID | Severity | Category | File:line | Description | Status |
|---|---|---|---|---|---|
| 1 | Critical | Front end | `public/css/depth.css:99` | Sticky header had no background; nav text overlapped content on all 14 pages | Fixed |
| 2 | Critical | Front end | `public/js/auth-page.js:4` | `toast` called but never imported — registration threw and never redirected | Fixed |
| 3 | Critical | Front end | `dashboard.js:11` | Banner read a stale cached profile (the reported bug) | Fixed |
| 4 | High | Security | `authController.js:236` | Logout was a no-op; no token revocation anywhere | Fixed — `token_version` |
| 5 | High | Security | `server.js` | A placeholder `JWT_SECRET` would boot; `verify` had no algorithm allow-list | Fixed |
| 6 | High | Security | `authController.js:132` | Reset token printed in production logs | Fixed |
| 7 | High | API | `errorHandler.js:37` | Every 5xx message replaced with "Something went wrong" | Fixed |
| 8 | High | API | `itemRoutes.js` | Verification guard on 2 of 8 write routes | Fixed |
| 9 | High | API | `items.js:61` | Admin tables read `reporter.email`, never selected | Fixed |
| 10 | High | Data | `claimController.js:31` | Claim inserted outside its transaction (pool vs client) | Fixed |
| 11 | High | Data | `authController.js:52` | `PATCH /auth/me` behaved like PUT; blanked phone and department | Fixed |
| 12 | High | Front end | `components.css:296` | `.alert{display:block}` beat `[hidden]`; errors could never be cleared | Fixed |
| 13 | High | Front end | `ui.js:202` | `closest('form')` returned null; `aria-invalid` and focus never ran | Fixed |
| 14 | Medium | API | `itemController.js:220` | Resolved item returned `reporter` as a bare uuid | Fixed |
| 15 | Medium | API | `itemController.js:42` | Invalid `?status=` silently ignored, returned every item | Fixed |
| 16 | Medium | API | `claimController.js:141` | Claim decide/reply returned uuids, not objects | Fixed |
| 17 | Medium | API | `validate.js:58` | `itemId` not validated as a UUID | Fixed |
| 18 | Medium | API | `itemController.js:160` | Empty `PATCH` answered 200 "updated" | Fixed |
| 19 | Medium | API | `app.js:51` | `/health` never touched the database | Fixed |
| 20 | Medium | Privacy | `mappers.js:50` | `contactInfo` public while the form promised privacy | Fixed |
| 21 | Medium | API | `authController.js:152` | Wrong current password returned 401 | Fixed |
| 22 | Medium | Front end | `admin.js:20` | Admin refresh button live for students | Fixed |
| 23 | Medium | Front end | `admin.js:241` | "Listing hided" | Fixed |
| 24 | Low | API | `itemController.js:87` | Owner's read double-counted a view | Fixed |
| 25 | Low | Front end | `home.js:253` | Dead `#recent` anchor | Fixed |
| 26 | Low | Front end | `password-pages.js:91` | `?reset=1` written but never read | Fixed |
| 27 | Low | Docs | `API.md` | Documented 401 for a status the code returns as 400 | Fixed |

---

## g. Security findings and OWASP mapping

| OWASP | Finding | Severity | Status |
|---|---|---|---|
| A01 Broken access control | Verification guard covered 2 of 8 write routes | High | Fixed |
| A02 Cryptographic failures | Placeholder JWT secret accepted; algorithm not pinned | High | Fixed |
| A02 | Password reset token logged in production | High | Fixed |
| A07 Auth failures | No revocation: a stolen 7-day token survived a password change | High | Fixed |
| A04 Insecure design | Account enumeration via register 409 and a `delivered` flag | Medium | Accepted — a campus tool needs the duplicate message; documented |
| A05 Misconfiguration | No CSP (JWT in `localStorage`); `X-Powered-By` removed, helmet elsewhere | Medium | **Open** — a CSP needs a nonce for the inline theme bootstrap |
| A05 | DB TLS uses `rejectUnauthorized: false` (Supabase pooler) | Medium | Accepted, documented |
| A06 Vulnerable components | `npm audit` | — | **0 vulnerabilities** |
| A07 | Login timing oracle (no dummy bcrypt when the user is absent) | Low | **Open** |
| A03 Injection | SQL | — | **Clean**: every query parameterised; only fixed maps interpolated |
| A03 XSS | Output encoding | — | **Clean**: `escapeHtml` at every render; one harmless sink in `password-pages.js` |
| A08 Integrity | Uploads | — | MIME allow-list, randomised names; magic-byte sniffing **open** |
| A09 Logging | Audit log, request ids, structured logger | — | Fixed this audit (structured logger added) |
| A10 SSRF | No outbound fetch from user input | — | Clean |
| — CSRF | Bearer header, no cookies | — | Not exposed |
| — Open redirect | No `?redirect=` handling | — | Not present |
| — Secrets in history | Pattern scan across the tree | — | Clean; `.env` ignored |

**Not tested, and why:** SPF/DKIM/DMARC for the sending domain (configured in Brevo, not in
the repository); a ZAP baseline scan (the deployed host is not reachable from this
environment — run `zap-baseline.py -t https://lostly-3r3f.onrender.com` yourself);
CAPTCHA (not implemented).

---

## h. Cleanup summary

| Change | Detail |
|---|---|
| Comments | 21 files: decorative `/* ---------- ---------- */` banners reduced to their label; no commented-out code was found |
| Console calls | 19 in server code replaced with a structured logger (`src/utils/logger.js`); `src/seed.js` keeps its console output because it is a CLI |
| Debug statements | none found |
| TODO / FIXME | none found |
| Unused dependencies | none — every dependency is imported |
| `.gitignore` | already correct; added `build/` |
| Uploaded images | 1 file tracked (`public/uploads/.gitkeep`); 13 demo PNGs are ignored |
| Uncertain, **not deleted** | `docs/report/LOSTLY_Project_Report.docx` (29 KB) — a stale copy of an older report that duplicates the delivered `LOSTLY_Report.docx`. Confirm before removing. |

New files this audit: `src/utils/logger.js`, `scripts/lint.js`, `scripts/build.js`,
`scripts/seed-demo.js`, `scripts/demo-e2e.js`, `Dockerfile`, `.dockerignore`,
`.github/workflows/ci.yml`, `DEMO_SCRIPT.md`, `AUDIT_REPORT.md`.

---

## i. Performance and accessibility

| Measure | Result |
|---|---|
| Deployable output | 34 assets, 264 KB raw, **82 KB gzipped** |
| Largest asset | under the 300 KB budget enforced by `npm run build` |
| Requests on first load | 1 HTML, 6 CSS, 3 modules, 3 API calls |
| Lighthouse | **not run** — no Chrome-in-Lighthouse in this environment; run it yourself against the live URL |
| Accessibility fixes | `[hidden]` now wins over `.alert`; error focus and `aria-invalid` restored on all 8 forms; claim errors are a live region; the hero preview is `aria-hidden` (it duplicated the result grid) |
| axe-core | **not run** — `axe-core` is not installed; `npm i -D axe-core` and inject it in `test-e2e.js` for a scored report |

---

## j. Required environment variables

`DATABASE_URL` · `JWT_SECRET` (32+ chars) · `NODE_ENV` · `APP_URL` · `CLIENT_ORIGIN` — required.
`SMTP_HOST` · `SMTP_PORT` (**2525** on hosted platforms) · `SMTP_USER` · `SMTP_PASS` · `MAIL_FROM`
— optional; without them the app runs and says email is unavailable.
`REQUIRE_MODERATION` · `LISTING_TTL_DAYS` · `PG_POOL_MAX` · `PGSSL` · `AUTO_MIGRATE` · `PORT` — tuning.
`ADMIN_EMAIL` / `ADMIN_PASSWORD` — seeding only; the seed refuses a default password in production.

---

## k. Remaining risks and what to do next

1. **No CSP** (medium) — the inline theme bootstrap in every page needs a nonce first.
2. **Email notifications missing** for claims and matches (medium) — the largest feature gap.
3. **Uploads are on the filesystem** (medium) — they vanish on redeploy; move to object storage.
4. **Magic-byte validation** on uploads (medium) — the MIME header is trusted today.
5. **No pickup code** for the physical handover (medium) — approval is the current proof.
6. **Login timing oracle** (low) — compare against a dummy hash when the user is absent.
7. **Account enumeration** via register (low) — inherent to a friendly duplicate message.
8. **No refresh-token rotation** (low) — one 7-day token today.
9. **Postman covers 18 of 42 endpoints** — the API suite covers the rest; extending the
   collection would make the hand-in artefact match the surface.
10. **Category/location management** is in code, not in the admin panel (low).

---

## l. Pre-deployment checklist

- [x] Production start script runs; the app fails fast without `DATABASE_URL` or a real `JWT_SECRET`
- [x] `.env.example` complete, no real values
- [x] Dockerfile with a non-root user and a health check
- [x] `/api/v1/health` checks the database
- [x] `trust proxy` set; CORS pinned to one origin
- [x] Migrations apply on boot and are safe to re-run
- [x] Seed refuses to run in production; admin password comes from the environment
- [x] CI workflow: lint, build, audit, four suites
- [x] README with setup, env table, test and deploy steps
- [x] Lint 0 problems · 0 vulnerabilities · 298 assertions passing
- [ ] CSP header (needs a nonce)
- [ ] Automated database backup — Supabase daily backups are on the paid plan; a free project needs a `pg_dump` cron
- [ ] Uptime monitor pointed at `/api/v1/health`
- [ ] Error tracking (Sentry) — suggested, not installed

---

## Ten things to do by hand

1. Set `SMTP_PORT=2525` on the host and confirm the log says `[mail] SMTP verified`.
2. Run `npm run seed:demo -- --reset` before the demo, never on production.
3. Open `/api/v1/admin/mail-check` once and keep the JSON — it is your email evidence.
4. Run Lighthouse on the live URL and paste the scores into §i.
5. Install `axe-core` and add an accessibility assertion, or run axe DevTools once.
6. Decide on the stale `docs/report/LOSTLY_Project_Report.docx`.
7. Add a CSP with a nonce for the inline theme script.
8. Point an uptime monitor at `/api/v1/health`.
9. Extend the Postman collection to the remaining 24 endpoints.
10. Rotate the Brevo SMTP key and the JWT secret before the final submission, and keep them out of chat and screenshots.
