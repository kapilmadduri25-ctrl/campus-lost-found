# LOSTLY — Demonstration Script

A 8–9 minute walkthrough for a viva, a review, or a class presentation.
Every timing is a guide; the narration is written to be said out loud, not read verbatim.

**Before you start:** run the pre-demo checklist at the end of this file.

---

## 0:00 — Introduction (60 seconds)

**Do:** Open the home page. Do not scroll yet.

**Say:**
> "On a campus, lost property moves through WhatsApp groups and noticeboards. A message is
> buried in minutes, nothing is searchable a day later, and to be reachable you have to post
> your phone number to hundreds of strangers.
>
> LOSTLY is one searchable board for the whole campus, plus a private claim process. You report
> what you lost or found; the system looks for a match; and if someone claims your item, they
> have to prove it — with a detail only the owner would know.
>
> It is a Node and Express API over PostgreSQL, with a plain HTML and JavaScript front end.
> Everything you are about to see is deployed and live."

**Expected:** the board shows real listings, a search box, and filter chips.

---

## 1:00 — Signing in (45 seconds)

**Do:** Click **Log in**, sign in as `arjun@saiuniversity.edu.in` / `Password@123`.

**Say:**
> "Accounts are real accounts: passwords are stored as bcrypt hashes, sessions are signed
> tokens, and the page you are looking at prints no credentials. Notice the page has no
> 'demo accounts' box — that was removed deliberately."

**Expected:** you land on the dashboard.

**If it fails:** the site may be waking up (free hosting sleeps). Reload once; the first
request can take up to a minute.

---

## 1:45 — Email verification (45 seconds)

**Do:** Point at the dashboard. If the account is unverified, the banner is visible.

**Say:**
> "A new account can browse immediately, but posting and claiming need a confirmed address.
> The confirmation link is single-use, expires in 24 hours, and only its hash is stored —
> the database never holds the token itself.
>
> When I confirm, the banner disappears without signing out, because the page re-reads my
> profile from the server instead of trusting what it cached at sign-in. That was a real bug
> we found and fixed."

**Expected:** banner gone after confirming; posting is allowed.

---

## 2:30 — Reporting a lost item (75 seconds)

**Do:** **Report** → *lost* → fill: title "Grey Folding Umbrella", a sentence of description,
category *Other*, location *Auditorium*, today's date, and the private detail
"Wooden handle, small tear on the canopy". Tick the accuracy box. Submit.

**Say:**
> "The private detail is the important field. It is stored, and it is shown only to me and to
> an administrator — never to someone browsing the board. That is what makes the later claim
> checkable: if a claimant cannot describe the tear, the claim is not credible.
>
> Submitting returns a reference like LF-26-D639F7 and immediately searches for possible
> matches among open found listings."

**Expected:** a success message with a reference; the listing appears in the dashboard.

---

## 3:45 — Search and filters (45 seconds)

**Do:** Go **Home**. Type `laptop` in search. Then choose a category. Then clear.

**Say:**
> "Search covers the title and description. The filters are category, location, type, status
> and a date range, and the current filter state lives in the URL — so a filtered view can be
> bookmarked or sent to a friend."

**Expected:** results narrow as you type; the URL changes; clearing restores the full board.

---

## 4:30 — A claim with proof (60 seconds)

**Do:** Open a found item that belongs to someone else. Submit a claim with a message and proof.

**Say:**
> "This is the heart of it. The claim carries a message and a proof. The owner sees it; nobody
> else does. Three things are refused by the server, not by the page: claiming your own
> listing, claiming twice, and claiming something already resolved."

**Expected:** the claim appears under *Claims received* for the owner.

---

## 5:30 — Approval and handover (60 seconds)

**Do:** Sign in as the owner of that item (or use the seeded claim). Dashboard → **Received**.
Approve.

**Say:**
> "Approving is one transaction: the claim is approved, the listing becomes returned, and every
> rival claim on the same item is rejected in the same commit. If any part fails, the whole
> thing rolls back — you can never end up with an approved claim on an open listing.
>
> The claimant is notified, and the decision is written to the audit log with who, what, when
> and why."

**Expected:** the listing shows *Returned*; rival claims show *Rejected*.

---

## 6:30 — Notifications and email (30 seconds)

**Do:** Open the bell / notifications tab.

**Say:**
> "Match alerts and claim decisions are in-app notifications with a read and unread state.
> Email is used for the two things that must reach you outside the site: confirming an address
> and resetting a password. Both are single-use links; the SMTP connection is verified at
> startup, and there is an admin endpoint that tests it."

---

## 7:00 — Admin panel (60 seconds)

**Do:** Sign out. Sign in as `admin@saiuniversity.edu.in` / `Admin@12345`. Open **Admin**.

**Say:**
> "The administrator sees totals, listings by category and by status, and a recovery rate. The
> moderation queue requires a written reason for every hide or reject — and that reason is
> shown to the owner, not silently swallowed.
>
> Users can be suspended or have their role changed, and every one of those actions lands in
> the audit log. The listing table exports to CSV."

**Expected:** charts render, the queue lists pending items, the audit log has entries.

---

## 8:00 — Security highlights (45 seconds)

**Say:**
> "Three things worth pointing at. First, authorisation is checked on the server against the
> stored row for every write — the front end is never trusted.
>
> Second, sessions can be revoked: signing out, changing a password, or resetting one bumps a
> token version, so an old token stops working immediately. Before that fix, a stolen token
> survived a password change.
>
> Third, contact details and private proofs never appear in a public response. And rate limits
> apply to sign-in, registration, claims and uploads."

---

## 8:45 — Mobile (20 seconds)

**Do:** Resize to a phone width, or open the deployed URL on your phone.

**Say:**
> "The same site at 390 pixels: one column, a working menu, no horizontal scroll."

---

## 9:05 — Closing (30 seconds)

**Say:**
> "LOSTLY replaces a scattered group chat with one searchable board and a verified handover.
> It is deployed, it is tested by 298 automated assertions including a browser suite that drives
> the real interface, and the code is on GitHub.
>
> Next, I would move photographs to object storage so they survive a redeploy, add email
> notifications for matches, and add a pickup code for the physical handover."

---

## Ten questions you will probably be asked

**1. Why Express and PostgreSQL instead of MERN?**
The core operation — approving a claim — updates a claim, a listing and rival claims together.
That is a transaction, and relational constraints express ownership better than application
code. The database enforces integrity instead of trusting the API to.

**2. Why no React?**
Thirteen pages with one small module each did not need a framework or a build step. The page
ships less JavaScript and the request lifecycle is explicit. A framework would be justified
once the interface has shared state across many screens.

**3. How do you stop someone claiming an item that is not theirs?**
They must supply a private detail the owner recorded, which is never public. The owner decides.
The system makes the claim checkable; it cannot judge honesty, and it does not pretend to.

**4. How are passwords stored?**
bcrypt, cost 10. Never logged, never returned in any response.

**5. What happens if a token is stolen?**
It is a 7-day token, so the exposure is real. Signing out, changing the password, or resetting
it bumps a version embedded in the token, which invalidates every issued token at once.

**6. How does the app scale?**
The API is stateless, so it scales horizontally behind a load balancer. The database is the
limit; the next step would be read replicas and moving search to a full-text index rather than
`ILIKE`.

**7. What about email deliverability?**
Brevo over SMTP on port 2525 — 587 is blocked on free hosting tiers, which is what broke it
originally. SPF and DKIM are configured in Brevo; DMARC is the next step.

**8. How is privacy handled?**
Contact details and private descriptions are excluded from every public response. There is no
PII in URLs. The privacy page states what is stored and for how long.

**9. What is not finished?**
Email notifications beyond verification and reset; a pickup code for handover; photographs in
object storage; category management from the admin panel; and CAPTCHA on registration.

**10. How do you know it works?**
298 automated assertions across five suites: static checks, database, API, a browser suite that
drives the real interface and fails on any console error, and a Postman collection run with
Newman. The numbers are in `AUDIT_REPORT.md`.

---

## Pre-demo checklist

1. `npm run seed:demo -- --reset` — a clean board with 30 listings, 6 claims and 2 pending items.
2. `npm start` — or open the deployed URL and load it once so the free instance wakes up.
3. Sign in once as a student and once as admin to confirm both work.
4. Have the credentials on a second screen, not on the projected page.
5. Confirm `SMTP_PORT=2525` on the host, and that `/api/v1/health` returns `database: "up"`.
6. Zoom the browser to 110% — the audience reads it better.
7. Close other tabs: notification pop-ups during a demo look like defects.

## Troubleshooting during the demo

| Symptom | Cause | What to do |
|---|---|---|
| Page takes ~50 seconds | Free hosting woke from sleep | Say so, keep talking, it loads |
| "Confirm your email" banner on a seeded account | Seeded accounts are pre-verified; a fresh signup is not | Use a seeded account, or confirm via the email |
| Posting refused with a 403 | The account is unverified | Sign in as `arjun@…`, or confirm the address |
| No email arrives | SMTP not configured, or the address is not a real inbox | Seeded addresses are fictional; use a real inbox to test |
| Login fails | Wrong account, or the password was changed in a previous run | Re-run `npm run seed:demo -- --reset` |
| Charts empty | Board has no listings | Re-run the seed |
| Upload fails | File over 2 MB or not an image | Use the sample image in `postman/` |

## Demo credentials (demo data only — never for production)

| Role | Email | Password |
|---|---|---|
| Admin | `admin@saiuniversity.edu.in` | `Admin@12345` |
| Student | `arjun@saiuniversity.edu.in` | `Password@123` |
| Student | `meera@saiuniversity.edu.in` | `Password@123` |
