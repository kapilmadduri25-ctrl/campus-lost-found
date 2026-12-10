#!/usr/bin/env node
/**
 * Production build gate.
 *
 * This project has no bundler: the browser loads the same files the server serves, so the
 * build does not compile anything. What it does instead is fail the build if the deployable
 * output would be broken - a missing asset, an unparsable module, a page that does not load
 * the shared stylesheets, or a file that is unexpectedly large.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const OUT = path.join(ROOT, 'build');

const errors = [];
const manifest = { builtAt: new Date().toISOString(), assets: [], totals: {} };

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const assets = walk(PUBLIC).filter((f) => !f.includes(`${path.sep}uploads${path.sep}`));
let raw = 0;
let gzipped = 0;

for (const file of assets) {
  const rel = path.relative(PUBLIC, file).split(path.sep).join('/');
  const buf = fs.readFileSync(file);
  const gz = zlib.gzipSync(buf).length;
  raw += buf.length;
  gzipped += gz;
  manifest.assets.push({ file: rel, bytes: buf.length, gzip: gz });

  if (rel.endsWith('.js')) {
    const tmp = `/tmp/build-${path.basename(file)}.mjs`;
    fs.copyFileSync(file, tmp);
    try {
      execFileSync('node', ['--check', tmp], { stdio: 'pipe' });
    } catch (err) {
      errors.push(`${rel}: does not parse - ${String(err.stderr).split('\n')[0]}`);
    }
    fs.unlinkSync(tmp);
  }

  if (buf.length > 300 * 1024) errors.push(`${rel}: ${Math.round(buf.length / 1024)} KB, larger than the 300 KB budget`);
}

// every page must reference the stylesheets it needs and a module that exists
const pages = assets.filter((f) => f.endsWith('.html'));
for (const page of pages) {
  const rel = path.relative(PUBLIC, page).split(path.sep).join('/');
  const html = fs.readFileSync(page, 'utf8');
  if (!html.includes('/css/tokens.css')) errors.push(`${rel}: does not load the design tokens`);
  const scripts = [...html.matchAll(/<script[^>]+src="(\/[^"]+)"/g)].map((m) => m[1]);
  for (const src of scripts) {
    if (!fs.existsSync(path.join(PUBLIC, src.replace(/^\//, '')))) errors.push(`${rel}: loads ${src}, which does not exist`);
  }
}

manifest.totals = {
  files: assets.length,
  bytes: raw,
  gzip: gzipped,
  kb: Math.round(raw / 1024),
  gzipKb: Math.round(gzipped / 1024),
};

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));

console.log(`build: ${manifest.totals.files} assets, ${manifest.totals.kb} KB (${manifest.totals.gzipKb} KB gzipped)`);
if (errors.length) {
  console.log(`build FAILED with ${errors.length} problem(s):`);
  errors.forEach((e) => console.log(`  ERROR ${e}`));
  process.exit(1);
}
console.log('build: no compilation step needed - the server serves these files directly');
console.log('build: manifest written to build/manifest.json');
