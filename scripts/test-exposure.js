#!/usr/bin/env node
/**
 * Proves that nothing outside public/ is reachable over HTTP.
 *
 *   node scripts/test-exposure.js                        (starts its own server)
 *   BASE_URL=https://host node scripts/test-exposure.js  (tests a deployed instance)
 *
 * A 404 is not enough on its own: an SPA fallback can return 200 with the wrong body, and a
 * static misconfiguration can return 200 with the file. So every probe checks the body too.
 */
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'exposure_test_secret_do_not_use_in_production';

const SENSITIVE_PATHS = [
  '/.env', '/.env.local', '/.env.production', '/.env.example',
  '/.git/config', '/.git/HEAD', '/.gitignore',
  '/package.json', '/package-lock.json',
  '/src/server.js', '/src/app.js', '/src/config/db.js',
  '/scripts/seed-demo.js', '/scripts/test-api.js',
  '/Dockerfile', '/docker-compose.yml', '/.dockerignore',
  '/AUDIT_REPORT.md', '/README.md', '/DEMO_SCRIPT.md',
  '/db/schema.sql', '/db/rls.sql', '/migrations/001_init.sql',
  '/node_modules/express/package.json',
  '/.github/workflows/ci.yml',
  '/server.js', '/postman/LOSTLY.postman_collection.json',
  '/docs/API.md', '/uploads/', '/uploads',
  // traversal attempts
  '/..%2f.env', '/%2e%2e/.env', '/uploads/../.env', '/uploads/..%2f.env',
  '/%2e%2e%2f%2e%2e%2f.env', '/....//.env', '/static/../.env',
];

// strings that only appear in files that must never be served
const LEAK_MARKERS = [
  'DATABASE_URL=', 'JWT_SECRET=', 'SMTP_PASS=', 'postgres://', 'postgresql://',
  'xkeysib-', 'BEGIN PRIVATE KEY', '"dependencies"', 'require(', 'module.exports',
  'refs/heads', '[core]', '#!/usr/bin/env node',
];

let pass = 0;
let fail = 0;

function record(ok, message) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${message}`);
  ok ? pass++ : fail++;
}

async function main() {
  let base = process.env.BASE_URL;
  let server = null;

  if (!base) {
    const app = require('../src/app');
    server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
    console.log(`exposure test against a local instance on ${base}\n`);
  } else {
    console.log(`exposure test against ${base}\n`);
  }

  for (const path of SENSITIVE_PATHS) {
    let res;
    let body = '';
    try {
      res = await fetch(base + path, { redirect: 'follow' });
      body = await res.text();
    } catch (err) {
      record(false, `${path} -> request failed: ${err.message}`);
      continue;
    }

    const looksLikeFile = LEAK_MARKERS.some((marker) => body.includes(marker));
    const isDirectoryListing = /Index of \/|Directory listing for/i.test(body);
    const served = res.status === 200 && (looksLikeFile || isDirectoryListing);
    const acceptable = res.status === 404 || res.status === 403 || (res.status === 200 && !looksLikeFile && !isDirectoryListing);

    record(acceptable && !served,
      `${path} -> ${res.status}${served ? ' SERVED FILE CONTENTS' : ''}${isDirectoryListing ? ' DIRECTORY LISTING' : ''}`);
  }

  // the pages that must be reachable, so a blanket 404 is not mistaken for safety
  for (const path of ['/index.html', '/login.html', '/css/tokens.css', '/js/api.js', '/robots.txt', '/sitemap.xml']) {
    const res = await fetch(base + path).catch(() => null);
    record(Boolean(res && res.status === 200), `${path} -> ${res ? res.status : 'no response'} (must be reachable)`);
  }

  // an API response must not describe the mail configuration
  const mail = await fetch(`${base}/api/v1/admin/mail-check`).catch(() => null);
  const mailBody = mail ? await mail.text() : '';
  record(Boolean(mail && mail.status === 401 && !mailBody.includes('SMTP_PASS')),
    `/api/v1/admin/mail-check without a token -> ${mail ? mail.status : 'no response'} (must be 401, no config)`);

  if (server) server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main().catch((err) => {
  console.error('exposure test crashed:', err.message);
  process.exit(1);
});
