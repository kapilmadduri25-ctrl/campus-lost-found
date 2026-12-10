#!/usr/bin/env node
/**
 * Boots the application the way the host does - NODE_ENV=production - and probes it.
 *
 * This exists because a missing import in a startup-only module (the banner) crashed every
 * production boot while every other suite passed: none of them exercised the production path.
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 5095;
const started = Date.now();
let output = '';

const child = spawn(process.execPath, ['-e', `
  process.env.NODE_ENV = 'production';
  process.env.JWT_SECRET = 'boot_test_secret_value_1234567890';
  process.env.PORT = '${PORT}';
  const { newDb } = require('pg-mem');
  require('./src/config/db')._setPool(new (newDb().adapters.createPg()).Pool());
  require('./server.js');
`], { cwd: path.join(__dirname, '..'), env: { ...process.env } });

child.stdout.on('data', (d) => { output += d.toString(); });
child.stderr.on('data', (d) => { output += d.toString(); });

let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  -> ${detail}` : ''}`);
  ok ? pass++ : fail++;
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // give the process time to connect, migrate and listen
  for (let i = 0; i < 40; i += 1) {
    if (/Listening|listening|LOSTLY — Campus/.test(output)) break;
    await wait(250);
  }
  await wait(1500);

  check('the process did not crash on boot', !/ReferenceError|TypeError|SyntaxError/.test(output),
    (output.match(/(ReferenceError|TypeError|SyntaxError)[^\n]*/) || [''])[0]);
  check('no unhandled rejection', !/UnhandledPromiseRejection/.test(output));

  try {
    const health = await fetch(`http://127.0.0.1:${PORT}/api/v1/health`);
    const body = await health.json();
    check('health answers', health.status === 200, String(health.status));
    check('the database is reachable', body.database === 'up', body.database);

    const ready = await fetch(`http://127.0.0.1:${PORT}/api/v1/ready`);
    check('ready answers', ready.status === 200, String(ready.status));

    const page = await fetch(`http://127.0.0.1:${PORT}/index.html`);
    check('a page is served', page.status === 200, String(page.status));
    check('HSTS is set in production', Boolean(page.headers.get('strict-transport-security')));
    check('X-Frame-Options is DENY', page.headers.get('x-frame-options') === 'DENY',
      page.headers.get('x-frame-options'));
    check('X-Powered-By is absent', page.headers.get('x-powered-by') === null);

    const env = await fetch(`http://127.0.0.1:${PORT}/.env`);
    check('.env is not served', env.status === 404, String(env.status));
  } catch (err) {
    check('the server answers on its port', false, err.message.slice(0, 80));
  }

  child.kill('SIGTERM');
  console.log(`\nboot took ${Date.now() - started} ms`);
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
