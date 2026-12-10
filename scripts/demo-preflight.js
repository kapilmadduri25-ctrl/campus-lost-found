#!/usr/bin/env node
/**
 * Run this ten minutes before presenting.
 *
 *   node scripts/demo-preflight.js
 *   BASE_URL=https://lostly-3r3f.onrender.com node scripts/demo-preflight.js
 *
 * Prints PASS / WARN / FAIL for everything that has broken a demo before. It never prints a
 * secret: the mail check reports booleans and the port, nothing else.
 */
require('dotenv').config();

const BASE = process.env.BASE_URL || process.env.APP_URL || `http://localhost:${process.env.PORT || 5000}`;
const STUDENT = { email: process.env.DEMO_STUDENT || 'arjun@saiuniversity.edu.in', password: process.env.DEMO_STUDENT_PASSWORD || 'Password@123' };
const ADMIN = { email: process.env.DEMO_ADMIN || 'admin@saiuniversity.edu.in', password: process.env.DEMO_ADMIN_PASSWORD || 'Admin@12345' };

let pass = 0;
let warn = 0;
let fail = 0;

const line = (kind, text, detail = '') => {
  if (kind === 'PASS') pass++;
  if (kind === 'WARN') warn++;
  if (kind === 'FAIL') fail++;
  const colour = kind === 'PASS' ? '\x1b[32m' : kind === 'WARN' ? '\x1b[33m' : '\x1b[31m';
  console.log(`${colour}${kind}\x1b[0m  ${text}${detail ? `  \x1b[90m${detail}\x1b[0m` : ''}`);
};

async function timed(url, options) {
  const started = Date.now();
  const res = await fetch(url, options);
  return { res, ms: Date.now() - started };
}

async function main() {
  console.log(`\nLOSTLY pre-demo check  ·  ${BASE}\n`);

  /* 1. the site answers, and how cold it is */
  try {
    const { res, ms } = await timed(`${BASE}/api/v1/health`);
    const body = await res.json();
    if (ms > 10000) line('WARN', `first request took ${ms} ms (cold start)`, 'load the site once before you present');
    else line('PASS', `site answers in ${ms} ms`);
    line(res.status === 200 ? 'PASS' : 'FAIL', `health -> ${res.status}`, `database: ${body.database}`);
  } catch (err) {
    line('FAIL', `site does not answer: ${err.message}`, 'check the URL, or the instance may be asleep');
  }

  /* 2. readiness: database and schema */
  try {
    const { res } = await timed(`${BASE}/api/v1/ready`);
    const body = await res.json();
    line(res.status === 200 ? 'PASS' : 'FAIL', `ready -> ${res.status}`,
      `db ${body.checks?.database}, schema ${body.checks?.schema}`);
  } catch {
    line('FAIL', 'ready endpoint did not answer');
  }

  /* 3. email configuration (admin only, no secrets printed) */
  let adminToken = null;
  try {
    const { res } = await timed(`${BASE}/api/v1/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ADMIN),
    });
    if (res.ok) {
      adminToken = (await res.json()).token;
      line('PASS', 'admin can sign in');
    } else {
      line('FAIL', `admin sign-in -> ${res.status}`, 'wrong password, or the demo data is missing');
    }
  } catch (err) {
    line('FAIL', `admin sign-in failed: ${err.message}`);
  }

  if (adminToken) {
    try {
      const { res } = await timed(`${BASE}/api/v1/admin/mail-check`, { headers: { Authorization: `Bearer ${adminToken}` } });
      const body = await res.json();
      if (body.verified) line('PASS', 'SMTP verified', `port ${body.port}, from ${body.from ? 'set' : 'missing'}`);
      else line('FAIL', 'SMTP is not verified - verification and reset emails will not arrive', body.hint || body.reason || '');
    } catch {
      line('FAIL', 'mail-check did not answer');
    }
  }

  /* 4. demo data and images */
  try {
    const { res } = await timed(`${BASE}/api/v1/items?limit=30`);
    const body = await res.json();
    const items = body.items || [];
    line(items.length >= 10 ? 'PASS' : 'FAIL', `${body.total ?? items.length} listings on the board`,
      items.length < 10 ? 'run: npm run seed:demo -- --reset' : '');

    const withImages = items.filter((i) => i.imageUrl);
    if (!withImages.length) {
      line('WARN', 'no listing has an image', 'cards will show the placeholder icon');
    } else {
      let broken = 0;
      for (const item of withImages.slice(0, 8)) {
        const imageRes = await fetch(BASE + item.imageUrl).catch(() => null);
        if (!imageRes || imageRes.status !== 200) broken++;
      }
      line(broken === 0 ? 'PASS' : 'FAIL', `${withImages.slice(0, 8).length - broken} of ${withImages.slice(0, 8).length} images load`,
        broken ? 'images do not survive a redeploy - re-seed before presenting' : '');
    }

    const pending = items.filter((i) => i.status === 'pending').length;
    line('PASS', `${pending} listing(s) awaiting moderation`, pending ? 'good for the moderation demo' : 'seed again for a moderation demo');
  } catch (err) {
    line('FAIL', `could not read the board: ${err.message}`);
  }

  /* 5. will a listing expire during the talk? */
  try {
    const { res } = await timed(`${BASE}/api/v1/items?limit=30&sort=oldest`);
    const body = await res.json();
    const oldest = (body.items || [])[0];
    if (oldest) {
      const ageDays = Math.round((Date.now() - new Date(oldest.createdAt || oldest.dateLostOrFound).getTime()) / 86400000);
      line(ageDays < 25 ? 'PASS' : 'WARN', `oldest listing is ${ageDays} days old`,
        ageDays >= 25 ? 'it may expire mid-demo; re-seed with fresh dates' : '');
    }
  } catch {
    line('WARN', 'could not check listing age');
  }

  /* 6. the student account works */
  try {
    const { res } = await timed(`${BASE}/api/v1/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(STUDENT),
    });
    if (res.ok) {
      const body = await res.json();
      line('PASS', 'student can sign in', `verified: ${body.user.emailVerified}`);
      if (!body.user.emailVerified) line('WARN', 'the demo student is not verified', 'posting and claiming will be refused');
    } else {
      line('FAIL', `student sign-in -> ${res.status}`, 'check DEMO_STUDENT / DEMO_STUDENT_PASSWORD');
    }
  } catch (err) {
    line('FAIL', `student sign-in failed: ${err.message}`);
  }

  /* 7. rate limits: read the counter instead of spending it */
  try {
    const res = await fetch(`${BASE}/api/v1/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody@example.com', password: 'wrong-password' }),
    });
    const remaining = res.headers.get('ratelimit-remaining') ?? res.headers.get('x-ratelimit-remaining');
    if (res.status === 429) {
      line('FAIL', 'the login rate limiter is already tripped on this IP',
        'wait 15 minutes, or restart the instance to clear the counters');
    } else if (remaining !== null) {
      const left = Number(remaining);
      line(left > 10 ? 'PASS' : 'WARN', `login attempts left on this IP: ${left}`,
        left > 10 ? '30 per 15 minutes' : 'a shared campus IP may run out mid-demo');
    } else {
      line('PASS', 'login rate limiter is not tripped', 'counter headers not exposed, so not measured');
    }
  } catch {
    line('WARN', 'could not probe the rate limiter');
  }

  /* 8. every demo page loads without a server error */
  const pages = ['/index.html', '/login.html', '/register.html', '/help.html', '/privacy.html', '/404.html'];
  let badPages = 0;
  for (const path of pages) {
    const res = await fetch(BASE + path).catch(() => null);
    if (!res || res.status >= 400) { badPages++; line('FAIL', `${path} -> ${res ? res.status : 'no response'}`); }
  }
  if (!badPages) line('PASS', `${pages.length} pages load`);

  console.log(`\n${pass} passed, ${warn} warning(s), ${fail} failed`);
  if (fail) {
    console.log('\nFix the FAIL lines before presenting. The troubleshooting table in DEMO_SCRIPT.md covers each one.');
  } else if (warn) {
    console.log('\nSafe to present. Read the warnings once so nothing surprises you on stage.');
  } else {
    console.log('\nEverything is green. Good luck.');
  }
  process.exit(fail ? 1 : 0);
}

main().catch((err) => {
  console.error('preflight crashed:', err.message);
  process.exit(1);
});
