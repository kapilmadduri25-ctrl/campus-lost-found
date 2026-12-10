#!/usr/bin/env node
/**
 * Crawls every page and every asset the site references and fails on a broken one.
 *
 *   node scripts/test-links.js
 *   BASE_URL=https://host node scripts/test-links.js
 *
 * Checks internal links (href), assets (src), the favicon, the sitemap's own URLs, and that
 * no page links to a route that does not exist.
 */
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'link_test_secret_value_1234567890';

const fs = require('fs');
const path = require('path');

let pass = 0;
let fail = 0;
const broken = [];

function check(ok, message) {
  if (ok) pass++;
  else { fail++; broken.push(message); }
  if (!ok) console.log(`FAIL  ${message}`);
}

async function main() {
  let base = process.env.BASE_URL;
  let server = null;

  if (!base) {
    const app = require('../src/app');
    server = app.listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
  }

  const publicDir = path.join(__dirname, '..', 'public');
  const pages = fs.readdirSync(publicDir).filter((f) => f.endsWith('.html'));

  const seen = new Set();
  let linkCount = 0;

  for (const page of pages) {
    const html = fs.readFileSync(path.join(publicDir, page), 'utf8');
    const refs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]);

    for (const ref of refs) {
      if (ref.startsWith('data:') || ref.startsWith('mailto:') || ref.startsWith('#')
        || ref.startsWith('http://') || ref.startsWith('https://')) continue;

      const clean = ref.split('#')[0].split('?')[0];
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      linkCount++;

      const res = await fetch(base + clean, { redirect: 'follow' }).catch(() => null);
      check(Boolean(res && res.status === 200), `${page} -> ${clean} (${res ? res.status : 'no response'})`);
    }
  }

  // the sitemap must only advertise pages that exist
  const sitemap = fs.readFileSync(path.join(publicDir, 'sitemap.xml'), 'utf8');
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  for (const loc of locs) {
    const target = loc === '/' ? '/index.html' : loc;
    const res = await fetch(base + target).catch(() => null);
    check(Boolean(res && res.status === 200), `sitemap -> ${target} (${res ? res.status : 'no response'})`);
  }

  // A broken tag leaks its attributes as visible text. Strip everything inside <...> and
  // look for attribute-shaped words in what a reader would actually see.
  for (const page of pages) {
    const html = fs.readFileSync(path.join(publicDir, page), 'utf8');
    const visible = html.replace(/<[^>]*>/g, ' ');
    const stray = visible.match(/\b(novalidate|enctype|multipart\/form-data|aria-hidden|tabindex|autocomplete)\b/i);
    check(!stray, `${page} renders no stray attribute text${stray ? ` (found "${stray[0]}")` : ''}`);
  }

  // every page must carry a favicon and a title
  for (const page of pages) {
    const html = fs.readFileSync(path.join(publicDir, page), 'utf8');
    check(/rel="icon"/.test(html), `${page} has a favicon`);
    check(/<title>[^<]+<\/title>/.test(html), `${page} has a title`);
    check(/<meta name="description" content="[^"]+"/.test(html), `${page} has a meta description`);
  }

  if (server) server.close();
  console.log(`\n${linkCount} internal links/assets checked across ${pages.length} pages`);
  console.log(`${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main().catch((err) => {
  console.error('link crawl crashed:', err.message);
  process.exit(1);
});
