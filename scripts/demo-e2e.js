#!/usr/bin/env node
/**
 * Walks the main journey in a visible browser so it can be presented live.
 *
 *   npm run demo                 (against http://localhost:5000)
 *   BASE_URL=https://lostly-3r3f.onrender.com npm run demo
 *
 * Each step prints what it is doing before it does it, so the narration in DEMO_SCRIPT.md
 * lines up with what the audience sees. Set SLOWMO=800 for a slower, more readable pace.
 */
require('dotenv').config();
const path = require('path');
const puppeteer = require('puppeteer-core');

const BASE = process.env.BASE_URL || process.env.APP_URL || `http://localhost:${process.env.PORT || 5000}`;
const SLOWMO = Number(process.env.SLOWMO || 450);
const HEADLESS = process.env.HEADLESS === 'true';
const { browserPathOrExit } = require('./browserPath');
const CHROME = browserPathOrExit();

const STUDENT = { email: 'arjun@saiuniversity.edu.in', password: 'Password@123' };
const OTHER = { email: 'meera@saiuniversity.edu.in', password: 'Password@123' };
const ADMIN = { email: 'admin@saiuniversity.edu.in', password: 'Admin@12345' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function say(step, text) {
  console.log(`\n\x1b[36m[${step}]\x1b[0m ${text}`);
  console.log('\x1b[90m       (pause - this is where you talk)\x1b[0m');
}

async function type(page, selector, value) {
  await page.click(selector, { clickCount: 3 });
  await page.type(selector, value, { delay: 25 });
}

/** Runs one step; a failure is reported and the demo continues to the next step. */
async function step(label, description, fn, problems) {
  say(label, description);
  try {
    await fn();
  } catch (err) {
    problems.push(`${label}: ${err.message}`);
    console.log(`\x1b[33m       step ${label} did not complete: ${err.message}\x1b[0m`);
    console.log('\x1b[33m       keep talking, move to the next step\x1b[0m');
  }
}

async function login(page, account) {
  await page.goto(`${BASE}/login.html`, { waitUntil: 'networkidle2' });
  await type(page, '#email', account.email);
  await type(page, '#password', account.password);
  await page.click('#submit-btn');
  await page.waitForNavigation({ waitUntil: 'networkidle2' }).catch(() => {});
  await sleep(900);
}

async function main() {
  console.log(`\n\x1b[1mLOSTLY demo\x1b[0m  base: ${BASE}  slow-motion: ${SLOWMO}ms  headless: ${HEADLESS}`);
  console.log('Tip: run "npm run seed:demo -- --reset" first so the board has data.\n');

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: HEADLESS,
    slowMo: SLOWMO,
    args: ['--no-sandbox', '--start-maximized', '--window-size=1440,900'],
    defaultViewport: { width: 1440, height: 900 },
  });

  const page = await browser.newPage();
  const problems = [];
  page.on('pageerror', (err) => problems.push(`page error: ${err.message}`));
  page.on('response', (res) => {
    if (res.status() >= 500) problems.push(`${res.status()} ${res.url()}`);
  });

  /* 1 ------------------------------------------------------------- landing */
  say('1/9', 'Home page: the problem, the search box, and the newest real listings.');
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle2' });
  await sleep(1500);

  /* 2 --------------------------------------------------------- search + filters */
  say('2/9', 'Search the board, then narrow it with a category filter.');
  await type(page, '#search', 'laptop');
  await sleep(1600);
  await page.select('#filter-category', 'Electronics').catch(() => {});
  await sleep(1400);

  /* 3 --------------------------------------------------------------- sign in */
  say('3/9', 'Sign in as a student. No credentials are printed on the page.');
  await login(page, STUDENT);

  /* 4 --------------------------------------------------------- report a listing */
  say('4/9', 'Report a lost item. The private detail stays hidden from everyone else.');
  await page.goto(`${BASE}/report.html?type=lost`, { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => document.querySelectorAll('#location option').length > 1, { timeout: 15000 });
  await type(page, '#title', 'Grey Folding Umbrella');
  await type(page, '#description', 'Lost a grey folding umbrella near the auditorium steps after the seminar on Friday evening.');
  await page.select('#category', 'Other');
  await page.select('#location', 'Auditorium');
  await page.$eval('#dateLostOrFound', (el) => { el.value = new Date().toISOString().slice(0, 10); });
  await type(page, '#descriptionPrivate', 'Wooden handle, small tear on the canopy.');
  await page.click('#accuracy').catch(() => {});
  await sleep(700);
  await page.click('#submit-btn');
  await page.waitForNavigation({ waitUntil: 'networkidle2' }).catch(() => {});
  await sleep(1600);

  /* 5 ------------------------------------------------------- open an item, claim */
  say('5/9', 'Open a found item and submit a claim with private proof.');
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle2' });
  await sleep(1200);
  const firstCard = await page.$('a[href*="/item.html?id="]');
  if (firstCard) {
    await firstCard.click();
    await page.waitForNavigation({ waitUntil: 'networkidle2' }).catch(() => {});
    await sleep(1400);
    const claimBox = await page.$('#claim-message');
    if (claimBox) {
      await page.type('#claim-message', 'This is mine. I can describe the private marking and show the receipt.');
      await page.type('#claim-proof', 'Receipt from the campus store, dated last month.').catch(() => {});
      await sleep(700);
      const submit = await page.$('#claim-form button[type="submit"]');
      if (submit) { await submit.click(); await sleep(1600); }
    } else {
      console.log('       (this listing already has a claim - that is fine, move on)');
    }
  }

  /* 6 --------------------------------------------------------- dashboard + claims */
  say('6/9', 'The dashboard: my listings, my claims, claims received, notifications.');
  await page.goto(`${BASE}/dashboard.html`, { waitUntil: 'networkidle2' });
  await sleep(1800);
  await page.click('[data-tab="received"]').catch(() => {});
  await sleep(1500);

  /* 7 ------------------------------------------------------------ owner approves */
  say('7/9', 'As the owner, approve a claim: the listing closes and the rival claims are rejected.');
  const decide = await page.$('[data-decide="approve"]');
  if (decide) { await decide.click(); await sleep(1800); }
  else console.log('       (no pending claim on this account - run seed:demo --reset for a clean board)');

  /* 8 --------------------------------------------------------------- admin panel */
  say('8/9', 'Admin: statistics, the moderation queue, users, and the audit log.');
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle2' });
  await page.evaluate(() => localStorage.clear());
  await login(page, ADMIN);
  await page.goto(`${BASE}/admin.html`, { waitUntil: 'networkidle2' });
  await sleep(2200);
  await page.evaluate(() => window.scrollTo(0, 700));
  await sleep(1600);

  /* 9 ----------------------------------------------------------------- mobile */
  say('9/9', 'The same site on a phone viewport.');
  try {
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await sleep(1800);
    await page.click('.nav-toggle').catch(() => {});
    await sleep(1500);
  } catch (err) {
    problems.push(`9/9: ${err.message}`);
    console.log(`\x1b[33m       mobile step skipped: ${err.message}\x1b[0m`);
  }

  await browser.close();

  if (problems.length) {
    console.log(`\n\x1b[33mproblems seen during the demo:\x1b[0m`);
    [...new Set(problems)].forEach((p) => console.log(`  ${p}`));
    process.exit(1);
  }
  console.log('\n\x1b[32mdemo finished with no page errors and no 5xx responses\x1b[0m\n');
}

main().catch((err) => {
  console.error('\ndemo failed:', err.message);
  console.error('is the server running?  npm start   (and is BASE_URL right?)');
  process.exit(1);
});
