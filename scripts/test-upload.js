#!/usr/bin/env node
/**
 * Unit tests for upload signature checking, then end-to-end through the real route.
 * Runs on Express + pg-mem (in-memory Postgres), same as the other local suites.
 */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'upload_test_secret_value_1234567890';

const fs = require('fs');
const { newDb } = require('pg-mem');
const bcrypt = require('bcryptjs');
const { detect, hasDoubleExtension } = require('../src/utils/imageSignature');

let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  -> ${detail}` : ''}`);
  ok ? pass++ : fail++;
};

// minimal but valid headers for each format
const FILES = {
  png: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 0)]),
  jpeg: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 0)]),
  webp: Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4, 0), Buffer.from('WEBP'), Buffer.alloc(32, 0)]),
  gif: Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(32, 0)]),
  svg: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
  html: Buffer.from('<!DOCTYPE html><html><body>not an image</body></html>'),
  php: Buffer.from('<?php system($_GET["c"]); ?>'),
  empty: Buffer.alloc(0),
};

console.log('\nsignature detection');
check('a PNG is recognised', detect(FILES.png)?.type === 'image/png');
check('a JPEG is recognised', detect(FILES.jpeg)?.type === 'image/jpeg');
check('a WEBP is recognised', detect(FILES.webp)?.type === 'image/webp');
check('a GIF is recognised', detect(FILES.gif)?.type === 'image/gif');
check('an SVG is refused', detect(FILES.svg) === null);
check('HTML is refused', detect(FILES.html) === null);
check('PHP is refused', detect(FILES.php) === null);
check('an empty file is refused', detect(FILES.empty) === null);
check('a two-byte file is refused', detect(Buffer.from([0xff, 0xd8])) === null);

console.log('\ndouble extensions');
check('photo.jpg is allowed', hasDoubleExtension('photo.jpg') === false);
check('photo.jpg.php is refused', hasDoubleExtension('photo.jpg.php') === true);
check('a.png.svg is refused', hasDoubleExtension('a.png.svg') === true);
check('evil.php.jpg is refused', hasDoubleExtension('evil.php.jpg') === true);
check('x.PHP (upper case) is refused', hasDoubleExtension('x.PHP') === true);

(async () => {
  const db = newDb();
  db.public.none(fs.readFileSync(`${__dirname}/../db/schema.sql`, 'utf8'));
  require('../src/config/db')._setPool(new (db.adapters.createPg()).Pool());

  const users = require('../src/db/users');
  await users.createUser({
    name: 'Upload Tester', email: 'upload@saiuniversity.edu.in',
    password: await bcrypt.hash('Password@123', 10), emailVerified: true,
  });

  const app = require('../src/app');
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  const login = await fetch(`${base}/api/v1/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'upload@saiuniversity.edu.in', password: 'Password@123' }),
  }).then((r) => r.json());

  const post = async (buffer, filename, contentType) => {
    const form = new FormData();
    form.append('title', 'Upload test listing');
    form.append('description', 'A description long enough to pass validation for a listing.');
    form.append('category', 'Other');
    form.append('type', 'found');
    form.append('location', 'Main Library');
    form.append('dateLostOrFound', '2026-11-20');
    form.append('image', new Blob([buffer], { type: contentType }), filename);
    const res = await fetch(`${base}/api/v1/items`, {
      method: 'POST', headers: { Authorization: `Bearer ${login.token}` }, body: form,
    });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };

  console.log('\nthrough the real route (multipart)');
  const realPng = await post(FILES.png, 'photo.png', 'image/png');
  check('a real PNG is accepted', realPng.status === 201, `status ${realPng.status}`);
  check('the stored file keeps a generated name',
    /^\/uploads\/item-\d+-\d+\.png$/.test(realPng.body.item?.imageUrl || ''), realPng.body.item?.imageUrl);

  const spoofed = await post(FILES.php, 'photo.png', 'image/png');
  check('a PHP payload declared as image/png is refused', spoofed.status === 400, `status ${spoofed.status}`);

  const svg = await post(FILES.svg, 'logo.png', 'image/png');
  check('an SVG declared as image/png is refused', svg.status === 400, `status ${svg.status}`);

  const doubleExt = await post(FILES.png, 'photo.png.php', 'image/png');
  check('a double extension is refused', doubleExt.status === 400, `status ${doubleExt.status}`);

  const empty = await post(FILES.empty, 'empty.png', 'image/png');
  check('a zero-byte file is refused', empty.status === 400, `status ${empty.status}`);

  const big = await post(Buffer.concat([FILES.png, Buffer.alloc(3 * 1024 * 1024)]), 'big.png', 'image/png');
  check('an oversized file is refused', big.status === 413, `status ${big.status}`);

  const wrongType = await post(FILES.png, 'photo.png', 'text/plain');
  check('a wrong declared content type is refused', wrongType.status === 400, `status ${wrongType.status}`);

  server.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((err) => {
  console.error('upload test crashed:', err.message);
  process.exit(1);
});
